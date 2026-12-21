// Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { readMigrationFiles } from "drizzle-orm/migrator";
import {
  migrationPrefixFingerprint,
  readMigrationPlan,
  SAFE_RESPONSE_BOUNDARY,
} from "@/core/migrate-runner.mjs";

const folders: string[] = [];
const sha = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const guard = readFileSync("tests/fixtures/controlled-safe-response-first-guard86.sql", "utf8");
function folder() {
  const value = mkdtempSync(join(tmpdir(), "freeholder-boundary-unit-"));
  folders.push(value);
  return value;
}
function fixture(count = 87) {
  const root = folder();
  mkdirSync(join(root, "meta"));
  const entries = Array.from({ length: count }, (_, idx) => ({
    idx,
    version: "7",
    when: SAFE_RESPONSE_BOUNDARY.when - 86 + idx,
    tag: idx === 86 ? SAFE_RESPONSE_BOUNDARY.tag : `${String(idx).padStart(4, "0")}_unit_only`,
    breakpoints: true,
  }));
  for (const row of entries)
    writeFileSync(
      join(root, `${row.tag}.sql`),
      row.idx === 86 ? `${guard}--> statement-breakpoint\nselect 86;\n` : `select ${row.idx};\n`,
    );
  const journal = { version: "7", dialect: "postgresql", entries };
  writeFileSync(join(root, "meta", "_journal.json"), JSON.stringify(journal));
  const migrations = readMigrationFiles({ migrationsFolder: root });
  const metadata = {
    protocol: "controlled_safe_response_migration_boundary.v1",
    index: 86,
    tag: SAFE_RESPONSE_BOUNDARY.tag,
    when: SAFE_RESPONSE_BOUNDARY.when,
    breakpoints: true,
    firstStatementSha256: SAFE_RESPONSE_BOUNDARY.firstStatementSha256,
    predecessor85Sha256: migrations[85]?.hash,
    whole86Sha256: migrations[86]?.hash,
    prefix0To85Sha256: migrationPrefixFingerprint(entries, migrations),
  };
  writeFileSync(
    join(root, "meta", "controlled-safe-response-boundary.json"),
    JSON.stringify(metadata),
  );
  return { root, journal, metadata };
}
afterEach(() => {
  for (const root of folders.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("reviewed migration boundary source identity (unit fixtures only)", () => {
  it("keeps the whole first statement, including comments and newlines", () => {
    expect(Buffer.byteLength(guard)).toBe(2599);
    expect(sha(guard)).toBe(SAFE_RESPONSE_BOUNDARY.firstStatementSha256);
    const f = fixture();
    const plan = readMigrationPlan({ migrationsFolder: f.root });
    expect(plan.kind).toBe("boundary");
    if (plan.kind !== "boundary") throw new Error("Missing boundary plan");
    expect(plan.before).toHaveLength(86);
    expect(plan.boundary).toHaveLength(1);
    expect(plan.after).toHaveLength(0);
    expect(plan.boundary[0]?.sql[0]).toBe(guard);
  });
  it("uses the official unchanged old-cohort path below 87", () => {
    const f = fixture(86);
    expect(readMigrationPlan({ migrationsFolder: f.root }).kind).toBe("legacy");
  });
  it("refuses synthetic NULL hashes and computes the assembled production identity", () => {
    const f = fixture();
    writeFileSync(
      join(f.root, "meta", "controlled-safe-response-boundary.json"),
      JSON.stringify({
        ...f.metadata,
        predecessor85Sha256: null,
        whole86Sha256: null,
        prefix0To85Sha256: null,
      }),
    );
    expect(() => readMigrationPlan({ migrationsFolder: f.root })).toThrow();
    const migrations = readMigrationFiles({ migrationsFolder: "db/migrations" });
    const journal = z
      .object({
        entries: z.array(
          z.object({
            idx: z.number(),
            version: z.string(),
            tag: z.string(),
            when: z.number(),
            breakpoints: z.boolean(),
          }),
        ),
      })
      .parse(JSON.parse(readFileSync("db/migrations/meta/_journal.json", "utf8")));
    const actual: unknown = JSON.parse(
      readFileSync("db/migrations/meta/controlled-safe-response-boundary.json", "utf8"),
    );
    expect(actual).toMatchObject({
      predecessor85Sha256: migrations[85]?.hash,
      whole86Sha256: migrations[86]?.hash,
      prefix0To85Sha256: migrationPrefixFingerprint(journal.entries, migrations),
    });
  });
  it.each(["idx", "tag", "when", "guard", "prefix", "whole"])(
    "refuses changed %s identity",
    (kind) => {
      const f = fixture();
      if (kind === "idx") f.journal.entries[86]!.idx = 85;
      if (kind === "tag") f.journal.entries[86]!.tag = "0086_foreign";
      if (kind === "when") f.journal.entries[86]!.when += 1;
      if (kind === "idx" || kind === "tag" || kind === "when")
        writeFileSync(join(f.root, "meta", "_journal.json"), JSON.stringify(f.journal));
      if (kind === "guard")
        writeFileSync(
          join(f.root, `${SAFE_RESPONSE_BOUNDARY.tag}.sql`),
          `\n${guard}--> statement-breakpoint\nselect 86;`,
        );
      if (kind === "prefix")
        writeFileSync(join(f.root, `${f.journal.entries[20]!.tag}.sql`), "select 200;\n");
      if (kind === "whole")
        writeFileSync(
          join(f.root, `${SAFE_RESPONSE_BOUNDARY.tag}.sql`),
          `${guard}--> statement-breakpoint\nselect 860;`,
        );
      expect(() => readMigrationPlan({ migrationsFolder: f.root })).toThrow();
    },
  );
  it("preserves exact manual default, fake-env loading and exported-env precedence in genuine child processes", () => {
    const cwd = folder(),
      cli = pathToFileURL(resolve("scripts/migrate.mjs")).href;
    const run = (env: NodeJS.ProcessEnv, expected: string, load: boolean) => {
      const result = spawnSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `const m=await import(${JSON.stringify(cli)});${load ? "m.loadMigrationEnvironment();" : ""}process.stdout.write(m.migrationDatabaseUrl()===${JSON.stringify(expected)}?"MATCH":"MISMATCH");`,
        ],
        { cwd, env, encoding: "utf8" },
      );
      expect(result.status).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toBe("MATCH");
    };
    // This child receives no inherited secret variables and never opens a DB.
    const env = { PATH: process.env.PATH, NODE_ENV: "test" as const };
    run(env, "postgres://postgres:postgres@localhost:5432/freeholder_dev", true);
    writeFileSync(join(cwd, ".env"), "DATABASE_URL=postgres://fake:fake@invalid.test/fake_env\n");
    run(env, "postgres://fake:fake@invalid.test/fake_env", true);
    run(
      {
        ...env,
        DATABASE_URL: "postgres://fake:fake@invalid.test/exported",
        FREEHOLDER_SKIP_MIGRATE: "1",
      },
      "postgres://fake:fake@invalid.test/exported",
      true,
    );
    run({ ...env, DATABASE_URL: "" }, "", true);
  });
  it("manual failure output reads a wrapped code and still never adopts hostile error properties", () => {
    const cli = pathToFileURL(resolve("scripts/migrate.mjs")).href;
    const child = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `const m=await import(${JSON.stringify(cli)});const hostile={get code(){throw new Error("PRIVATE")}};const proxy=new Proxy({},{getOwnPropertyDescriptor(){throw new Error("PRIVATE")}});const ok=m.migrationFailureCode({code:"55006",message:"PRIVATE"})==="55006"&&m.migrationFailureCode({code:"PRIVATE",query:"PRIVATE",cause:"PRIVATE"})==="MIGRATION_FAILED"&&m.migrationFailureCode(hostile)==="MIGRATION_FAILED"&&m.migrationFailureCode(proxy)==="MIGRATION_FAILED"&&m.migrationFailureCode({message:"PRIVATE",query:"PRIVATE",cause:{code:"55P03",message:"PRIVATE"}})==="55P03"&&m.migrationFailureCode({cause:{cause:{code:"FH_MIGRATION_PREFIX_MISMATCH"}}})==="FH_MIGRATION_PREFIX_MISMATCH"&&m.migrationFailureCode({cause:{cause:{code:"PRIVATE"}}})==="MIGRATION_FAILED"&&m.migrationFailureCode({cause:{get code(){throw new Error("PRIVATE")}}})==="MIGRATION_FAILED";process.stdout.write(ok?"SAFE":"UNSAFE");`,
      ],
      { env: { PATH: process.env.PATH, NODE_ENV: "test" }, encoding: "utf8" },
    );
    expect(child.status).toBe(0);
    expect(child.stderr).toBe("");
    expect(child.stdout).toBe("SAFE");
  });
  it("packages the exact two manual runtime files and keeps all migration metadata", () => {
    const docker = readFileSync("Dockerfile", "utf8"),
      release = readFileSync("scripts/build-release.mjs", "utf8");
    expect(docker).toContain("/app/scripts/migrate.mjs ./scripts/migrate.mjs");
    expect(docker).toContain("/app/src/core/migrate-runner.mjs ./src/core/migrate-runner.mjs");
    expect(docker).toContain("/app/db ./db");
    expect(release).toContain('resolve(root, "scripts", "migrate.mjs")');
    expect(release).toContain('resolve(root, "src", "core", "migrate-runner.mjs")');
    expect(release).toContain('resolve(root, "db"), resolve(stage, "app", "db")');
  });
  it("always verifies the committed migration prefix after running migrations", () => {
    const runner = readFileSync("src/core/migrate-runner.mjs", "utf8");
    expect(runner).toContain(
      "if (plan.after.length) await dialect.migrate(plan.after, session, config);\n  await verifyCommittedPrefix(session, plan.all, plan.all.length, config);\n}",
    );
  });
});
