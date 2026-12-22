// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// Regression tests for Linux and Docker single-host backup, restore, update,
// and rollback operational recovery safety.
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const linuxScript = resolve("deploy/linux/freeholder");
const installScript = resolve("deploy/linux/install.sh");
const dockerSelfhost = resolve("deploy/docker-selfhost/selfhost.sh");
const dockerBackup = resolve("deploy/docker-selfhost/infra/backup.sh");
const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function createHarness() {
  const root = mkdtempSync(join(tmpdir(), "freeholder-linux-recovery-"));
  tempDirs.push(root);
  const bin = join(root, "bin");
  const opt = join(root, "opt/freeholder");
  const etc = join(root, "etc/freeholder");
  const data = join(root, "var/lib/freeholder");
  const log = join(root, "events.log");
  mkdirSync(bin, { recursive: true });
  mkdirSync(join(opt, "releases/1.1.0/bin"), { recursive: true });
  mkdirSync(join(opt, "releases/1.1.0/share/systemd"), { recursive: true });
  mkdirSync(join(opt, "releases/1.1.1/bin"), { recursive: true });
  mkdirSync(join(opt, "releases/1.1.1/share/systemd"), { recursive: true });
  mkdirSync(etc, { recursive: true });
  mkdirSync(join(data, "backups"), { recursive: true });
  mkdirSync(join(data, "state"), { recursive: true });
  mkdirSync(join(data, "media"), { recursive: true });
  writeFileSync(join(data, "media/sample.txt"), "hello\n");
  writeFileSync(log, "");

  for (const version of ["1.1.0", "1.1.1"]) {
    writeFileSync(join(opt, `releases/${version}/VERSION`), `${version}\n`);
    writeFileSync(join(opt, `releases/${version}/RELEASE.json`), `{"version":"${version}"}\n`);
    writeFileSync(join(opt, `releases/${version}/bin/freeholder`), "#!/bin/sh\nexit 0\n");
    chmodSync(join(opt, `releases/${version}/bin/freeholder`), 0o755);
    for (const unit of ["freeholder.service", "freeholder-backup.service", "freeholder-backup.timer"]) {
      writeFileSync(join(opt, `releases/${version}/share/systemd/${unit}`), `[Unit]\nDescription=${version}\n`);
    }
  }
  execFileSync("ln", ["-sfn", "releases/1.1.0", join(opt, "current")]);
  writeFileSync(join(etc, "freeholder.env"), "BACKUP_KEEP=1\nFREEHOLDER_STORAGE=local\n");

  const writeMock = (name: string, body: string) => {
    const file = join(bin, name);
    writeFileSync(file, `#!/bin/sh\n${body}\n`);
    chmodSync(file, 0o755);
  };
  writeMock("id", 'if [ "$1" = "-u" ]; then echo 0; else /usr/bin/id "$@"; fi');
  writeMock("chown", "exit 0");
  writeMock("systemctl", `printf 'systemctl %s\\n' "$*" >> "${log}"\nexit 0`);
  writeMock("rclone", 'if [ -n "${FAIL_RCLONE:-}" ]; then exit 1; fi\nexit 0');
  writeMock("tar", 'if [ -n "${FAIL_TAR:-}" ]; then exit 1; fi\nexec /usr/bin/tar "$@"');
  writeMock("install", `
if [ "$1" = "-d" ]; then
  shift
  while [ $# -gt 0 ]; do
    case "$1" in
      -m|-o|-g) shift 2 ;;
      *) mkdir -p "$1"; shift ;;
    esac
  done
  exit 0
fi
if [ "$1" = "-m" ]; then
  shift 2
  cp "$1" "${root}/unit-$(basename "$2")"
  exit 0
fi
exec /usr/bin/install "$@"
`);
  writeMock("runuser", `
while [ $# -gt 0 ] && [ "$1" != "--" ]; do shift; done
shift
cmd="$1"; shift
printf 'pg %s\\n' "$cmd" >> "${log}"
case "$cmd" in
  pg_dump)
    if [ -n "\${SLEEP_IN_PG_DUMP:-}" ]; then
      printf 'pg_dump_ready\\n' > "${root}/pg_dump_ready"
      sleep 10
    fi
    if [ -n "\${FAIL_PG_DUMP_PARTIAL:-}" ]; then
      head -c 2048 /dev/zero | tr '\\0' 'X'
      exit 1
    fi
    if [ -n "\${FAIL_PG_DUMP:-}" ]; then exit 1; fi
    head -c 2048 /dev/zero | tr '\\0' 'A'
    ;;
  pg_restore)
    if [ "$1" = "--list" ]; then
      shift
      # Enforce the real-host privilege boundary: root must stream the 0700 dump
      # on stdin rather than passing a path that the postgres user cannot traverse.
      if [ $# -gt 0 ]; then
        echo "pg_restore --list must read from stdin, not a root-0700 path" >&2
        exit 1
      fi
      if [ -n "\${FAIL_PG_RESTORE_LIST:-}" ]; then exit 1; fi
      [ "$(wc -c)" -ge 1024 ] || exit 1
      echo "; Archive valid"
      exit 0
    fi
    cat >/dev/null 2>&1 || true
    exit 0
    ;;
  dropdb)
    if [ -n "\${FAIL_DROPDB_PREVIOUS:-}" ] && [ "\${2:-}" = "freeholder_previous" ]; then
      exit 1
    fi
    exit 0
    ;;
  createdb)
    exit 0
    ;;
  psql)
    case "$*" in
      *"SELECT 1 FROM pg_database WHERE datname = 'freeholder'"*)
        if [ -n "\${FAIL_FIRST_RENAME_AMBIGUOUS:-}" ]; then
          exit 0
        fi
        printf '1\\n'
        exit 0
        ;;
    esac
    sql=$(cat 2>/dev/null || true)
    if [ -n "\${FAIL_FIRST_RENAME:-}" ] && printf '%s' "$sql" | grep -q "RENAME TO freeholder_previous"; then
      exit 1
    fi
    if [ -n "\${FAIL_FIRST_RENAME_AMBIGUOUS:-}" ] && printf '%s' "$sql" | grep -q "RENAME TO freeholder_previous"; then
      exit 1
    fi
    exit 0
    ;;
esac
`);

  const patched = readFileSync(linuxScript, "utf8")
    .replace("OPT=/opt/freeholder", `OPT=${opt}`)
    .replace("ETC=/etc/freeholder", `ETC=${etc}`)
    .replace("DATA=/var/lib/freeholder", `DATA=${data}`)
    .replace("CADDYFILE=/etc/caddy/Caddyfile", `CADDYFILE=${root}/Caddyfile`)
    .replace(/wait_ready\(\) \{[\s\S]*?\n\}/, 'wait_ready() { printf "wait_ready %s\\n" "$*" >> "' + log + '"; [ -z "${FAIL_WAIT_READY:-}" ]; }')
    .replace(/link_release_cache\(\) \{[\s\S]*?\n\}/, "link_release_cache() { :; }");
  const script = join(root, "freeholder");
  writeFileSync(script, patched);
  chmodSync(script, 0o755);

  const run = (args: string[], extraEnv: Record<string, string> = {}) =>
    execFileSync("/bin/sh", [script, ...args], {
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, ASSUME_YES: "1", ...extraEnv },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });

  return { root, bin, script, opt, etc, data, log, run };
}

function seedBackup(dataDir: string, name: string) {
  const dir = join(dataDir, "backups", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "database.dump"), "B".repeat(2048));
  writeFileSync(join(dir, "BACKUP"), "reason=nightly\nversion=1.1.0\n");
  execFileSync("/bin/sh", ["-c", "sha256sum ./* > SHA256SUMS"], { cwd: dir });
  return dir;
}

describe("deploy/linux & deploy/docker-selfhost operational recovery safety", () => {
  it("passes shellcheck -s sh -S warning across all self-host scripts when installed", () => {
    try {
      execFileSync(
        "shellcheck",
        ["-s", "sh", "-S", "warning", installScript, linuxScript, dockerSelfhost, dockerBackup],
        { stdio: "pipe" },
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
  });

  it("refuses BACKUP_KEEP=0", () => {
    const h = createHarness();
    expect(() => h.run(["backup", "--keep", "0"])).toThrow(/BACKUP_KEEP must be at least 1/);
  });

  it("quiesces before safety backup and protects the oldest target backup during restore when BACKUP_KEEP=1", () => {
    const h = createHarness();
    const oldest = seedBackup(h.data, "2026-01-01T00-00-00Z");
    h.run(["restore", "2026-01-01T00-00-00Z"]);
    expect(existsSync(join(oldest, "database.dump"))).toBe(true);
    const events = readFileSync(h.log, "utf8").trim().split("\n");
    const stopIdx = events.indexOf("systemctl stop freeholder");
    const dumpIdx = events.indexOf("pg pg_dump");
    const restoreIdx = events.indexOf("pg pg_restore");
    expect(stopIdx).toBeGreaterThan(-1);
    expect(dumpIdx).toBeGreaterThan(stopIdx);
    expect(restoreIdx).toBeGreaterThan(dumpIdx);
  });

  it("aborts update, restarts the previous release, and leaves last-update absent on partial pg_dump or tar failure", () => {
    // 1. Clean update stops service before pg_dump.
    const h = createHarness();
    h.run(["update", "1.1.1"]);
    const events = readFileSync(h.log, "utf8").trim().split("\n");
    const stopIdx = events.indexOf("systemctl stop freeholder");
    const dumpIdx = events.indexOf("pg pg_dump");
    const startIdx = events.indexOf("systemctl start freeholder");
    expect(stopIdx).toBeGreaterThan(-1);
    expect(dumpIdx).toBeGreaterThan(stopIdx);
    expect(startIdx).toBeGreaterThan(dumpIdx);

    // 2. Partial pg_dump (>1024 bytes written, then exit 1) MUST fail closed —
    //    never checksummed, never recorded in last-update, and old release restarted.
    const hPartial = createHarness();
    expect(() => hPartial.run(["update", "1.1.1"], { FAIL_PG_DUMP_PARTIAL: "1" })).toThrow(/pre-update backup failed/);
    expect(existsSync(join(hPartial.data, "state/last-update"))).toBe(false);
    expect(readFileSync(hPartial.log, "utf8").trim().split("\n").at(-1)).toBe("systemctl start freeholder");

    // 3. Failed tar during media backup MUST also fail closed and restart.
    const hTar = createHarness();
    expect(() => hTar.run(["update", "1.1.1"], { FAIL_TAR: "1" })).toThrow(/pre-update backup failed/);
    expect(existsSync(join(hTar.data, "state/last-update"))).toBe(false);
    expect(readFileSync(hTar.log, "utf8").trim().split("\n").at(-1)).toBe("systemctl start freeholder");
  });

  it("quiesces before safety backup and protects the pre-update backup during rollback when BACKUP_KEEP=1", () => {
    const h = createHarness();
    h.run(["update", "1.1.1"]);
    const lastUpdate = readFileSync(join(h.data, "state/last-update"), "utf8");
    const backupName = /^backup=(.+)$/m.exec(lastUpdate)?.[1];
    expect(backupName).toBeTruthy();

    writeFileSync(h.log, "");
    h.run(["rollback"]);
    expect(existsSync(join(h.data, "backups", backupName!, "database.dump"))).toBe(true);
    expect(existsSync(join(h.data, "state/last-update"))).toBe(false);
    const events = readFileSync(h.log, "utf8").trim().split("\n");
    const stopIdx = events.indexOf("systemctl stop freeholder");
    expect(stopIdx).toBeGreaterThan(-1);
    expect(events.indexOf("pg pg_dump")).toBeGreaterThan(stopIdx);
  });

  it("does not abort a local backup when optional offsite rclone copy fails", () => {
    const h = createHarness();
    writeFileSync(join(h.etc, "freeholder.env"), "BACKUP_KEEP=2\nFREEHOLDER_STORAGE=local\nBACKUP_RCLONE_REMOTE=r2:bucket\n");
    h.run(["backup"], { FAIL_RCLONE: "1" });
    expect(existsSync(join(h.data, "state/last-backup"))).toBe(true);
  });

  it("terminates update cleanly on SIGTERM during backup, restarts the previous release, and never switches symlinks", async () => {
    const h = createHarness();
    const child = spawn("/bin/sh", [h.script, "update", "1.1.1"], {
      env: { ...process.env, PATH: `${h.bin}:${process.env.PATH}`, ASSUME_YES: "1", SLEEP_IN_PG_DUMP: "1" },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    });
    const readyFile = join(h.root, "pg_dump_ready");
    const deadline = Date.now() + 5000;
    while (!existsSync(readyFile) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(existsSync(readyFile)).toBe(true);
    process.kill(-child.pid!, "SIGTERM");
    const code = await new Promise<number | null>((resolveCode) => child.on("close", resolveCode));
    expect(code).not.toBe(0);
    expect(existsSync(join(h.data, "state/last-update"))).toBe(false);
    expect(readlinkSync(join(h.opt, "current"))).toBe("releases/1.1.0");
    const events = readFileSync(h.log, "utf8").trim().split("\n");
    expect(events).toContain("systemctl stop freeholder");
    expect(events.at(-1)).toBe("systemctl start freeholder");
  });

  it("aborts Linux restore cleanly without false CRITICAL advice when dropdb freeholder_previous or first DB rename fails", () => {
    for (const envFlag of ["FAIL_DROPDB_PREVIOUS", "FAIL_FIRST_RENAME"]) {
      const h = createHarness();
      seedBackup(h.data, "2026-12-22T09-00-00Z");
      let stderr = "";
      expect(() => {
        try {
          h.run(["restore", "2026-12-22T09-00-00Z"], { [envFlag]: "1" });
        } catch (err) {
          stderr = String((err as { stderr?: Buffer }).stderr ?? "");
          throw err;
        }
      }).toThrow();
      expect(stderr).not.toContain("CRITICAL");
      expect(stderr).toContain("the current database was not changed");
      const events = readFileSync(h.log, "utf8").trim().split("\n");
      expect(events.at(-1)).toBe("systemctl start freeholder");
    }
  });

  it("keeps Freeholder stopped and emits CRITICAL when first DB rename fails with ambiguous state", () => {
    const h = createHarness();
    seedBackup(h.data, "2026-12-22T09-00-00Z");
    let stderr = "";
    expect(() => {
      try {
        h.run(["restore", "2026-12-22T09-00-00Z"], { FAIL_FIRST_RENAME_AMBIGUOUS: "1" });
      } catch (err) {
        stderr = String((err as { stderr?: Buffer }).stderr ?? "");
        throw err;
      }
    }).toThrow();
    expect(stderr).toContain("CRITICAL");
    expect(stderr).not.toContain("the current database was not changed");
    const events = readFileSync(h.log, "utf8").trim().split("\n");
    expect(events).not.toContain("systemctl start freeholder");
  });
});
