// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
// Actual admission/GET barrier/FIN and fresh real-TX journal reads.
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as paymentAdapters from "@/adapters/payments";
import { db } from "@/core/db";
import { ready } from "@/core/runtime";
import { stopJobs } from "@/core/jobs";
import {
  controlledProviderJournal,
  assertControlledCallersQuiesced,
  originalControlledCall,
} from "@/modules/subscriptions/controlled/controlled-provider-proof";
import {
  prepareControlledProviderCalendar,
  executeControlledOperation,
} from "@/modules/subscriptions/controlled/controlled-provider-execution";
import { retainControlledProviderResource } from "@/modules/subscriptions/controlled/controlled-provider-source";
import { planControlledProviderOperation } from "@/modules/subscriptions/controlled/controlled-provider-plan";
import { seedActualProviderSubscription80 } from "../helpers/merchant-subscription80";
import { controlledPeriodEdge84 } from "../helpers/merchant-controlled-period84";
import { OWNER, closeDb, hasDatabase, truncateSpine } from "../helpers/spine";
it("keeps current-row validation local and synchronous", () => {
  const compact = (text: string) => text.replace(/\s+/g, "").replace(/,(?=[)\]}])/g, "");
  const source = readFileSync("src/modules/subscriptions/controlled/controlled-provider-proof.ts", "utf8");
  const start = source.indexOf("const validatedCalls =");
  const end = source.indexOf("for (const origin of chargeOrigins)");
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  const pass = source.slice(start, end);
  expect(pass).not.toMatch(/\bawait\b|\basync\b|\.then\(/);
  expect(compact(pass)).toContain(
    compact(
      "validated.operation !== operation || validated.call !== call || validated.finish !== finish || !validated.finished",
    ),
  );
  expect(compact(source)).toContain(
    compact(
      "return finishedWithOriginal(operation, call, finish, original === undefined ? originalControlledCall(operation, call) : original)",
    ),
  );
  expect(compact(source)).toContain(
    compact(
      "return stoppedWithOriginal(operation, call, stop, original === undefined ? originalControlledCall(operation, call) : original)",
    ),
  );
  expect(start).toBeGreaterThan(source.indexOf("function validateJournalBase"));
});
describe.skipIf(!hasDatabase)("genuine current journal revalidation", () => {
  let original: Awaited<ReturnType<typeof seedActualProviderSubscription80>> | undefined;
  beforeAll(ready, 60000);
  beforeEach(truncateSpine);
  afterEach(() => {
    original?.fixture.cleanup();
    original = undefined;
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await stopJobs();
    await closeDb();
  });
  it("retains a real unfinished GET, then fresh FIN, and never reuses mutated prior fetched objects", async () => {
    original = await seedActualProviderSubscription80();
    let hold = false,
      actualEdgeRequests = 0;
    const entered = Promise.withResolvers<void>(),
      release = Promise.withResolvers<void>(),
      edge = controlledPeriodEdge84({
        extra: async (url, init) => {
          actualEdgeRequests++;
          if (hold && init.method === "GET" && url.pathname.startsWith("/v1/subscriptions/sub_")) {
            entered.resolve();
            await release.promise;
          }
          return null;
        },
      });
    vi.spyOn(paymentAdapters, "paymentAdapter").mockReturnValue(edge.provider);
    const resource = await prepareControlledProviderCalendar.call(
      { subscriptionId: original.accepted.subscription.id },
      OWNER,
    );
    await stopJobs();
    const read = () => db().transaction((tx) => controlledProviderJournal(tx, resource.resourceId)),
      first = await read(),
      requestCount = actualEdgeRequests,
      again = await read();
    expect(actualEdgeRequests).toBe(requestCount);
    expect(again).toEqual(first);
    expect(first.unfinished).toEqual([]);
    const planned = await planControlledProviderOperation.call(
      { resourceId: resource.resourceId, kind: "read_bootstrap" },
      { kind: "system" },
    );
    hold = true;
    const running = executeControlledOperation(planned.operationId, OWNER);
    try {
      await Promise.race([
        entered.promise,
        running.then(() => {
          throw Error("The actual original GET must reach the held edge before completion.");
        }),
      ]);
      const during = await read(),
        operation = during.operations.find((row) => row.id === planned.operationId),
        call = during.calls.find((row) => row.operationId === planned.operationId);
      if (!operation || !call)
        throw Error("Require actual committed admission before the provider read.");
      expect(during.unfinished).toEqual([call.id]);
      expect(during.finishes.some((row) => row.callId === call.id)).toBe(false);
      expect(originalControlledCall(operation, call)).not.toBeNull();
      await expect(
        db().transaction((tx) => assertControlledCallersQuiesced(tx, resource.resourceId)),
      ).rejects.toMatchObject({ code: "conflict" });
    } finally {
      release.resolve();
      await running;
    }
    hold = false;
    const finished = await read(),
      call = finished.calls.find((row) => row.operationId === planned.operationId),
      operation = finished.operations.find((row) => row.id === planned.operationId);
    if (!operation || !call) throw Error("Keep exact actual returned caller ancestry.");
    expect(finished.unfinished).toEqual([]);
    expect(finished.finishes.filter((row) => row.callId === call.id)).toHaveLength(1);
    expect(finished.verifications.filter((row) => row.operationId === operation.id)).toHaveLength(
      1,
    );
    expect(finished.revision).not.toBe(first.revision);
    operation.originalRequest = {
      ...operation.originalRequest,
      payload: { mutatedOnlyThisFetchedObject: true },
    };
    expect(originalControlledCall(operation, call)).toBeNull();
    const current = await read();
    expect(current.revision).toBe(finished.revision);
    expect(current.operations.find((row) => row.id === operation.id)?.originalRequest).not.toEqual(
      operation.originalRequest,
    );
    await expect(
      db().transaction((tx) => assertControlledCallersQuiesced(tx, resource.resourceId)),
    ).resolves.toMatchObject({ unfinished: [] });
  }, 180000);
  it("reads a genuinely empty retained resource, then actual children without stale empty/current reuse", async () => {
    original = await seedActualProviderSubscription80();
    let actualEdgeRequests = 0;
    const edge = controlledPeriodEdge84({
      extra: async () => {
        actualEdgeRequests++;
        return null;
      },
    });
    vi.spyOn(paymentAdapters, "paymentAdapter").mockReturnValue(edge.provider);
    const resource = await retainControlledProviderResource.call(
      { subscriptionId: original.accepted.subscription.id },
      { kind: "system" },
    );
    const empty = await db().transaction((tx) =>
      controlledProviderJournal(tx, resource.resourceId),
    );
    expect(empty).toMatchObject({
      operations: [],
      calls: [],
      facts: [],
      finishes: [],
      stops: [],
      verifications: [],
      chargeOrigins: [],
      closures: [],
      unfinished: [],
      count: 1,
    });
    expect(actualEdgeRequests).toBe(0);
    const prepared = await prepareControlledProviderCalendar.call(
      { subscriptionId: original.accepted.subscription.id },
      OWNER,
    );
    expect(prepared.resourceId).toBe(resource.resourceId);
    const populated = await db().transaction((tx) =>
      controlledProviderJournal(tx, resource.resourceId),
    );
    expect(populated.operations.length).toBeGreaterThan(0);
    expect(populated.calls.length).toBeGreaterThan(0);
    expect(populated.finishes).toHaveLength(populated.calls.length);
    expect(populated.unfinished).toEqual([]);
    expect(populated.revision).not.toBe(empty.revision);
  }, 180000);
});
