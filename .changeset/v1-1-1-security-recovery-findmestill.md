---
"freeholder": patch
"create-freeholder": patch
"@freeholder/sdk": patch
"@freeholder/cli": patch
"@freeholder/plugin-kit": patch
"@freeholder/templates": patch
"freeholder-app": patch
"@freeholder/mobile-app": patch
---

Harden Linux and Docker update/restore/rollback crash safety (`deploy/linux/freeholder`, `deploy/docker-selfhost/selfhost.sh`, and `deploy/docker-selfhost/infra/backup.sh`: strict `flock` serialization, pre-checkpoint quiescence across update/restore/rollback, `pg_restore --list` verification, explicit failure propagation with `EXIT/INT/TERM` restart traps, protected recovery backups, and `BACKUP_KEEP >= 1`), fail closed on missing `stepUp` security context, redact 2FA codes from audit logs, raise scrypt password hashing cost to OWASP-aligned `N=65536, r=8, p=2` with atomic compare-and-set rehash-on-login and dummy-hash timing equalization, omit `tokenHash` from `apikeys.create` output, use structured failure logging on payment webhooks, attest `install.sh` and its checksum alongside release tarballs, run the N-1 upgrade gate against stable `1.1.0`, and harden & announce native FindMeStill Discovery v0.1 integration (canonical RFC 7638 IDs, `unpublishDesk`, active desk grant listing, hardened `GET`/`HEAD` discovery responses, and §43 tracking under `C12.41`).
