// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// The deployable server must contain runtime code, not the repository or the
// environment from the machine that built it.
import { copyFile, mkdir, lstat, readdir, rm } from "node:fs/promises";
import path from "node:path";

// Next 16/Turbopack splits this route-rich application into thousands of small
// server chunks. File count is still bounded to catch a traced repository or
// dependency explosion, but it needs headroom above the clean-build baseline:
// 9,351 at C7.15, and 12,069 at C9.32 — the growth is one more admin screen
// and one more module at a time, each adding chunks, with no dependency
// change behind it. Forbidden roots remain the strongest boundary.
//
// These are tripwires for a traced repository or a dependency explosion, not
// a size budget: the number to catch is a doubling, not a percent of drift.
// The old 200 MiB byte cap was below the real artifact and had never been
// enforced, because the Build step had never run to completion in CI — a
// failing Test step short-circuited the job every time. The moment it did
// run it failed at 217,722,370 bytes.
//
// The baseline is also platform-dependent, which is the trap worth naming:
// the same commit measures ~205 MB on a Windows developer machine and
// ~218 MB on CI's Linux runner, because the native image binaries differ. A
// cap set from a local build is therefore a cap that passes locally and
// fails in CI. 320 MiB was 1.5x the ~218 MB Linux baseline at the first
// enforcement; C10.01 measured 341,431,578 bytes (~326 MiB) on the same
// runner. 512 MiB is ~1.5x that measurement, which still catches the
// failure mode this exists for.
// 1.5x the measured baseline, on the same reasoning as the byte cap below: far
// enough above organic growth that a release is not blocked by shipping a
// feature, close enough that a traced repository or a dependency explosion —
// which arrive as a doubling, not as a drift — still trips it. Raised from
// 12,000 when an ordinary eleven-file module crossed it, and to 27,000
// (1.5x the 18,094 files measured on 2026-10-14) when the member platform's
// routes (§44: members, profiles, feeds, messages, calls, market, payouts)
// crossed 18,000.
const MAX_FILES = 27_000;
const MAX_BYTES = 512 * 1024 * 1024;
const STANDALONE = path.resolve(".next", "standalone");
const FORBIDDEN_ROOTS = new Set([
  ".git",
  ".github",
  ".agents",
  ".codex",
  ".claude",
  ".work",
  ".freeholder-launch",
  "app",
  "apps",
  "db",
  "deploy",
  "locales",
  "native",
  "packages",
  "plugins",
  "scripts",
  "seed",
  "src",
  "tests",
  "test-results",
]);
const FORBIDDEN_ROOT_FILES = new Set([
  "AGENTS.md",
  "CLAUDE.md",
  "HANDOFF.md",
  "MASTER.md",
  "README.md",
  "RESTART_HANDOFF.md",
]);

function isEnvironmentFile(name) {
  return name === ".env" || name.startsWith(".env.");
}

async function scrubBuildOnlyFiles() {
  const entries = await readdir(STANDALONE, { withFileTypes: true });
  const removed = [];
  const photos = path.join(STANDALONE, "seed/demo/photos");
  if (entries.some((entry) => entry.isDirectory() && entry.name === "seed")) {
    for (const file of await readdir(photos, { withFileTypes: true }).catch(() => [])) {
      if (!file.isFile() || !/^[a-z-]+\.jpg$/.test(file.name)) continue;
      await mkdir(path.join(STANDALONE, "demo-photos"), { recursive: true });
      await copyFile(path.join(photos, file.name), path.join(STANDALONE, "demo-photos", file.name));
    }
  }
  for (const entry of entries) {
    const removeDirectory = entry.isDirectory() && FORBIDDEN_ROOTS.has(entry.name);
    const removeLink = entry.isSymbolicLink() && FORBIDDEN_ROOTS.has(entry.name);
    const removeFile = entry.isFile() && (
      isEnvironmentFile(entry.name) || FORBIDDEN_ROOT_FILES.has(entry.name) || FORBIDDEN_ROOTS.has(entry.name)
    );
    if (!removeDirectory && !removeFile && !removeLink) continue;
    const target = path.join(STANDALONE, entry.name);
    if (!path.resolve(target).startsWith(STANDALONE + path.sep)) throw new Error("Refusing to scrub outside the standalone artifact.");
    await rm(target, { recursive: removeDirectory, force: true });
    removed.push(removeDirectory ? `${entry.name}/` : entry.name);
  }
  return removed;
}

async function inventory(directory, relative = "") {
  const files = [];
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const childRelative = relative
      ? `${relative}/${entry.name}`
      : entry.name;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await inventory(absolute, childRelative)));
      continue;
    }
    const details = await lstat(absolute);
    files.push({ path: childRelative, bytes: details.size });
  }
  return files;
}

async function main() {
  const server = path.join(STANDALONE, "server.js");
  const serverDetails = await lstat(server).catch(() => null);
  if (!serverDetails?.isFile()) {
    throw new Error(`Standalone server is missing: ${server}`);
  }

  const removed = process.argv.includes("--scrub")
    ? await scrubBuildOnlyFiles()
    : [];
  const files = await inventory(STANDALONE);
  const bytes = files.reduce((sum, file) => sum + file.bytes, 0);
  const paths = new Set(files.map((file) => file.path));
  const rootEntries = new Set(
    files.map((file) => file.path.split("/", 1)[0]),
  );
  const problems = [];

  for (const root of FORBIDDEN_ROOTS) {
    if (rootEntries.has(root)) problems.push(`source-only root present: ${root}/`);
  }
  for (const file of FORBIDDEN_ROOT_FILES) {
    if (paths.has(file)) problems.push(`source-only root file present: ${file}`);
  }
  for (const file of files) {
    if (isEnvironmentFile(path.posix.basename(file.path))) {
      problems.push(`environment file present: ${file.path}`);
    }
  }
  if (files.length > MAX_FILES) {
    problems.push(`file count ${files.length} exceeds ${MAX_FILES}`);
  }
  if (bytes > MAX_BYTES) {
    problems.push(`size ${bytes} bytes exceeds ${MAX_BYTES}`);
  }

  if (problems.length > 0) {
    throw new Error(
      `Standalone artifact boundary failed:\n${problems
        .map((problem) => `  - ${problem}`)
        .join("\n")}`,
    );
  }

  const scrubbed = removed.length > 0
    ? `; scrubbed ${removed.join(", ")}`
    : "";
  console.log(
    `Standalone artifact: ${files.length} files, ${bytes} bytes, no source or environment leakage${scrubbed}.`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
