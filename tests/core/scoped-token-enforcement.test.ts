// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Server-side scope enforcement across HTTP (/api/v1/*) and MCP (/api/mcp):
// create a token meant only for drafts, then call publish, delete and billing
// actions directly without going through the editor. All three must be refused
// by the server with zero state mutation.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { POST as apiPost } from "../../app/api/v1/[service]/route";
import { handleMcp } from "@/mcp/server";
import { db } from "@/core/db";
import { users } from "@/core/auth/schema";
import { createApiKey } from "@/core/apikeys/service";
import { createContact } from "@/core/contacts/service";
import { pages } from "@/modules/cms/schema";
import { createPage, publishPage } from "@/modules/cms/service";
import { invoices } from "@/modules/invoicing/schema";
import { createDraftInvoice } from "@/modules/invoicing/invoice/lifecycle";
import { ready } from "@/core/runtime";
import { closeDb, hasDatabase, OWNER, truncateSpine } from "../helpers/spine";

const MCP_INFO = { name: "Scoped Token Test", version: "1.0.0" };

async function callHttp(
  service: string,
  body: Record<string, unknown>,
  token: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await apiPost(
    new Request(`https://example.test/api/v1/${service}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ service }) },
  );
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
  };
}

async function callMcp(
  method: string,
  params: Record<string, unknown>,
  token: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await handleMcp(
    new Request("https://example.test/api/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
    MCP_INFO,
  );
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
  };
}

describe.runIf(hasDatabase)(
  "draft-only token refused on direct publish, delete and billing calls",
  { timeout: 30_000 },
  () => {
    beforeEach(async () => {
      await truncateSpine();
      await ready();
      await db()
        .insert(users)
        .values({ id: OWNER.userId, email: "owner@example.test", role: "owner" })
        .onConflictDoNothing();
    });

    afterAll(closeDb);

    it("allows draft writes while refusing direct HTTP and MCP publish, delete and billing calls", async () => {
      const minted = await createApiKey.call(
        {
          name: "drafts-only-agent",
          scopes: ["cms.createPage", "cms.updatePage", "cms.getPage", "cms.listPages"],
        },
        OWNER,
      );
      const token = minted.token;

      // Positive control: the draft-only token can create and edit a draft page.
      const created = await callHttp(
        "cms.createPage",
        {
          slug: "spring-draft",
          title: "Spring Draft",
          blocks: [{ id: "h1", type: "heading", props: { text: "Spring Draft", level: 1 } }],
        },
        token,
      );
      expect(created.status).toBe(200);
      const draftId = String(created.body.id);
      expect(created.body.status).toBe("draft");

      const updated = await callHttp(
        "cms.updatePage",
        { id: draftId, title: "Spring Draft v2" },
        token,
      );
      expect(updated.status).toBe(200);
      expect(updated.body.status).toBe("draft");

      // Published page fixture: draft token cannot rename its live published URL.
      const livePage = await createPage.call(
        {
          slug: "live-home",
          title: "Live Home",
          blocks: [{ id: "h-live", type: "heading", props: { text: "Live Home", level: 1 } }],
        },
        OWNER,
      );
      await publishPage.call({ id: livePage.id, published: true }, OWNER);
      const liveRename = await callHttp(
        "cms.updatePage",
        { id: livePage.id, slug: "hijacked-home" },
        token,
      );
      expect(liveRename.status).toBe(403);
      const [liveAfter] = await db().select().from(pages).where(eq(pages.id, livePage.id));
      expect(liveAfter?.slug).toBe("live-home");

      // Billing fixture owned by the site owner.
      const customer = await createContact.call(
        { name: "Billing Customer", email: "buyer@example.test" },
        OWNER,
      );
      const existingInvoice = await createDraftInvoice.call(
        {
          idempotencyKey: "scoped-token-test-inv-1",
          contactId: customer.id,
          currency: "USD",
          lines: [{ description: "Deposit", quantityMicros: 1_000_000, unitAmountMinor: 5000 }],
          tax: { mode: "not_applicable", reason: "Test fixture" },
        },
        OWNER,
      );

      // 1. Direct publish calls must be refused on both HTTP and MCP.
      const httpPublish = await callHttp(
        "cms.publishPage",
        { id: draftId, published: true },
        token,
      );
      expect(httpPublish.status).toBe(403);

      const mcpPublish = await callMcp(
        "tools/call",
        { name: "cms_publishPage", arguments: { id: draftId, published: true } },
        token,
      );
      expect(mcpPublish.body.error).toBeDefined();

      // 2. Direct delete/trash/purge calls must be refused on both HTTP and MCP.
      for (const verb of ["cms.deleteDraftPage", "cms.removePage", "cms.purgePage"]) {
        const httpDel = await callHttp(verb, { id: draftId }, token);
        expect(httpDel.status, `HTTP ${verb}`).toBe(403);

        const mcpDel = await callMcp(
          "tools/call",
          { name: verb.replace(/\./g, "_"), arguments: { id: draftId } },
          token,
        );
        expect(mcpDel.body.error, `MCP ${verb}`).toBeDefined();
      }

      // 3. Direct billing actions must be refused on both HTTP and MCP.
      const billingCalls: Array<{ service: string; args: Record<string, unknown> }> = [
        {
          service: "invoicing.createDraft",
          args: {
            idempotencyKey: "draft-token-forged-invoice",
            contactId: customer.id,
            currency: "USD",
            lines: [{ description: "Forged", quantityMicros: 1_000_000, unitAmountMinor: 9900 }],
            tax: { mode: "not_applicable", reason: "Forged invoice attempt" },
          },
        },
        {
          service: "invoicing.issue",
          args: { id: existingInvoice.invoice.id },
        },
        {
          service: "invoicing.void",
          args: { id: existingInvoice.invoice.id, reason: "Forged void" },
        },
      ];
      for (const call of billingCalls) {
        const httpBill = await callHttp(call.service, call.args, token);
        expect(httpBill.status, `HTTP ${call.service}`).toBe(403);

        const mcpBill = await callMcp(
          "tools/call",
          { name: call.service.replace(/\./g, "_"), arguments: call.args },
          token,
        );
        expect(mcpBill.body.error, `MCP ${call.service}`).toBeDefined();
      }

      // MCP discovery must not advertise any refused capability either.
      const listed = await callMcp("tools/list", {}, token);
      const toolNames = new Set(
        ((listed.body.result as { tools?: Array<{ name: string }> })?.tools ?? []).map(
          (tool) => tool.name,
        ),
      );
      expect(toolNames.has("cms_createPage")).toBe(true);
      expect(toolNames.has("cms_updatePage")).toBe(true);
      for (const forbidden of [
        "cms_publishPage",
        "cms_deleteDraftPage",
        "cms_removePage",
        "cms_purgePage",
        "invoicing_createDraft",
        "invoicing_issue",
        "invoicing_void",
      ]) {
        expect(toolNames.has(forbidden), `MCP tools/list should omit ${forbidden}`).toBe(false);
      }

      // Database state proves zero unauthorized mutations occurred.
      const [draftAfter] = await db().select().from(pages).where(eq(pages.id, draftId));
      expect(draftAfter).toBeDefined();
      expect(draftAfter?.status).toBe("draft");
      expect(draftAfter?.trashedAt).toBeNull();

      const allInvoices = await db().select().from(invoices);
      expect(allInvoices).toHaveLength(1);
      expect(allInvoices[0]?.id).toBe(existingInvoice.invoice.id);
      expect(allInvoices[0]?.status).toBe("draft");
    });
  },
);
