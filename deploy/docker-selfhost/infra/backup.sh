#!/bin/sh
# shellcheck disable=SC2010 # the listed names are our own timestamps.
# Copyright (C) 2026 Tony Aly
# SPDX-License-Identifier: Apache-2.0
# C3.44: the docker-selfhost backup service (postgres:16-alpine, so pg_dump
# matches the database). Each backup is /backups/<UTC stamp>/ with
# database.dump (custom format), media.tar.gz (the media volume) and
# SHA256SUMS, the same layout as the Linux recipe's `freeholder backup`.
#
#   schedule              run forever, one backup a day at BACKUP_HOUR_UTC:15
#   now [--protect NAME]  one backup (never pruning NAME if specified)
#   verify NAME           check that backup NAME exists and passes SHA256SUMS
#   restore NAME          restore backup NAME (the app must be stopped; selfhost.sh does it)
set -eu

keep=${BACKUP_KEEP:-14}
case "$keep" in ''|*[!0-9]*) echo "backup: BACKUP_KEEP must be a number" >&2; exit 1 ;; esac
[ "$keep" -ge 1 ] || { echo "backup: BACKUP_KEEP must be at least 1" >&2; exit 1; }

verify_backup() {
  dir="/backups/$1"
  [ -f "$dir/database.dump" ] && [ -f "$dir/SHA256SUMS" ] || { echo "restore: no backup named $1" >&2; return 1; }
  (cd "$dir" && sha256sum -c -s SHA256SUMS) || { echo "restore: $1 failed its checksum; nothing was changed" >&2; return 1; }
}

backup_now() {
  protect=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --protect) protect=$2; shift 2 ;;
      *) echo "backup: unknown option $1" >&2; return 2 ;;
    esac
  done
  base_stamp=$(date -u +%Y-%m-%dT%H-%M-%SZ)
  stamp=$base_stamp
  dir="/backups/$stamp"
  suffix=1
  while [ -e "$dir" ] || [ -e "$dir.partial" ]; do
    stamp="${base_stamp}-$$-${suffix}"
    dir="/backups/$stamp"
    suffix=$((suffix + 1))
  done
  rm -rf "$dir.partial"
  mkdir -p "$dir.partial" || return 1
  chmod 700 /backups "$dir.partial" || { rm -rf "$dir.partial"; return 1; }
  pg_dump --format=custom --no-owner --no-privileges > "$dir.partial/database.dump" \
    || { rm -rf "$dir.partial"; echo "backup: pg_dump failed" >&2; return 1; }
  size=$(stat -c %s "$dir.partial/database.dump")
  if [ "$size" -lt 1024 ]; then
    rm -rf "$dir.partial"
    echo "backup: the database dump is only $size bytes; refusing to keep a likely-empty backup" >&2
    return 1
  fi
  pg_restore --list "$dir.partial/database.dump" >/dev/null \
    || { rm -rf "$dir.partial"; echo "backup: database dump failed pg_restore integrity check" >&2; return 1; }
  if [ -n "$(ls -A /srv/media 2>/dev/null)" ]; then
    tar -C /srv -czf "$dir.partial/media.tar.gz" media \
      || { rm -rf "$dir.partial"; echo "backup: media archive failed" >&2; return 1; }
  fi
  (cd "$dir.partial" && sha256sum ./* > SHA256SUMS) \
    || { rm -rf "$dir.partial"; echo "backup: checksum generation failed" >&2; return 1; }
  mv "$dir.partial" "$dir" || { rm -rf "$dir.partial"; return 1; }
  echo "backup: $stamp ($(du -sh "$dir" | cut -f1))"
  ls -1 /backups | grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9-]+Z(-[0-9]+-[0-9]+)?$' | sort | head -n "-$keep" | while read -r old; do
    [ -n "$old" ] || continue
    [ "$old" = "$stamp" ] && continue
    [ -n "$protect" ] && [ "$old" = "$protect" ] && continue
    rm -rf "/backups/$old"
  done
}

on_restore_cleanup() {
  [ -z "${RESTORE_STAGE:-}" ] || rm -rf "$RESTORE_STAGE"
}

move_entries() {
  src_dir=$1
  dst_dir=$2
  skip_a=${3:-}
  skip_b=${4:-}
  for entry in "$src_dir"/* "$src_dir"/.[!.]* "$src_dir"/..?*; do
    [ -e "$entry" ] || [ -L "$entry" ] || continue
    base=$(basename "$entry")
    if [ "$base" = "$skip_a" ] || [ "$base" = "$skip_b" ]; then
      continue
    fi
    mv "$entry" "$dst_dir"/ || return 1
  done
}

restore() {
  verify_backup "$1" || exit 1
  dir="/backups/$1"
  # Refuse to start if a previous interrupted restore left preserved recovery
  # directories behind, so a retry never overwrites or deletes them silently.
  for leftover in /srv/media/.freeholder-restore-stage.* /srv/media/.freeholder-restore-previous.*; do
    if [ -e "$leftover" ] || [ -L "$leftover" ]; then
      echo "restore: found leftover recovery directory $leftover from an earlier interrupted restore; inspect and remove it before retrying" >&2
      exit 1
    fi
  done
  stage="/srv/media/.freeholder-restore-stage.$$"
  prev="/srv/media/.freeholder-restore-previous.$$"
  RESTORE_STAGE=$stage
  trap on_restore_cleanup EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
  # Stage media extraction ON the media volume BEFORE touching the live database
  # or deleting any live media files. A full disk or corrupt tarball exits here
  # with both database and live media completely untouched.
  if [ -f "$dir/media.tar.gz" ]; then
    mkdir -p "$stage" || { echo "restore: could not create media staging directory" >&2; exit 1; }
    if ! tar -C "$stage" -xzf "$dir/media.tar.gz" --strip-components=1; then
      echo "restore: media archive extraction failed; database and live media were not changed" >&2
      exit 1
    fi
  fi
  export PGOPTIONS="--client-min-messages=warning"
  dropdb --if-exists freeholder_restore
  createdb freeholder_restore
  if ! pg_restore --no-owner --no-privileges --exit-on-error -d freeholder_restore "$dir/database.dump"; then
    dropdb --if-exists freeholder_restore
    echo "restore: pg_restore failed; the current database and media were not changed" >&2
    exit 1
  fi
  dropdb --if-exists freeholder_previous
  psql -v ON_ERROR_STOP=1 -qtA -d postgres <<'SQL'
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'freeholder' AND pid <> pg_backend_pid();
ALTER DATABASE freeholder RENAME TO freeholder_previous;
SQL
  if ! psql -v ON_ERROR_STOP=1 -qtA -d postgres -c "ALTER DATABASE freeholder_restore RENAME TO freeholder;"; then
    if ! psql -v ON_ERROR_STOP=1 -qtA -d postgres -c "ALTER DATABASE freeholder_previous RENAME TO freeholder;" >/dev/null 2>&1; then
      echo "restore: CRITICAL: database swap and rollback both failed; freeholder_previous holds the original database" >&2
    else
      echo "restore: could not swap restored database into place; original database and media were kept" >&2
    fi
    dropdb --if-exists freeholder_restore >/dev/null 2>&1 || true
    exit 1
  fi
  # Swap live media on the same volume with every move checked explicitly.
  # Clear RESTORE_STAGE before mutating live media so a partial-move failure
  # preserves both $prev and $stage for manual inspection instead of deleting them.
  stage_base=$(basename "$stage")
  prev_base=$(basename "$prev")
  RESTORE_STAGE=""
  mkdir -p "$prev" || { echo "restore: could not create $prev; staged media preserved in $stage" >&2; exit 1; }
  if ! move_entries /srv/media "$prev" "$stage_base" "$prev_base"; then
    echo "restore: failed moving existing media to $prev; previous files and staged media ($stage) were preserved" >&2
    exit 1
  fi
  if [ -d "$stage" ]; then
    if ! move_entries "$stage" /srv/media; then
      echo "restore: failed moving staged media into /srv/media; previous files are in $prev and remaining staged files in $stage" >&2
      exit 1
    fi
    rmdir "$stage" || { echo "restore: staged directory $stage was not empty after move; previous files kept in $prev" >&2; exit 1; }
  fi
  trap - EXIT HUP INT TERM
  rm -rf "$prev"
  echo "restore: $1 restored; the replaced database is kept as freeholder_previous"
}

case "${1:-}" in
  now) shift; backup_now "$@" ;;
  verify) [ $# -eq 2 ] || { echo "usage: verify NAME" >&2; exit 2; }; verify_backup "$2" ;;
  restore) [ $# -eq 2 ] || { echo "usage: restore NAME" >&2; exit 2; }; restore "$2" ;;
  schedule)
    hour=${BACKUP_HOUR_UTC:-3}
    while :; do
      now=$(date -u +%s)
      next=$(date -u -d "@$(( now - now % 86400 + hour * 3600 + 900 ))" +%s)
      [ "$next" -gt "$now" ] || next=$(( next + 86400 ))
      echo "backup: next backup at $(date -u -d "@$next" +%Y-%m-%dT%H:%MZ)"
      sleep $(( next - now ))
      # Avoid `backup_now || ...` which disables `set -e` inside the function.
      set +e
      ( set -e; backup_now )
      rc=$?
      set -e
      [ "$rc" -eq 0 ] || echo "backup: failed; will try again tomorrow" >&2
    done ;;
  *) echo "usage: backup.sh schedule|now [--protect NAME]|verify NAME|restore NAME" >&2; exit 2 ;;
esac
