---
"freeholder": patch
"create-freeholder": patch
"@freeholder/sdk": patch
---

Harden Linux update/restore/rollback crash safety (`deploy/linux/freeholder` `flock` serialization, pre-update write quiescence, and protected recovery backups), fail closed on missing `stepUp` security context, redact 2FA codes from audit logs, raise scrypt password hashing cost with opportunistic rehash-on-login, omit `tokenHash` from `apikeys.create` output, use structured failure logging on payment webhooks, attest `install.sh` alongside release tarballs, and harden & announce native FindMeStill Discovery v0.1 integration (canonical RFC 7638 IDs, `unpublishDesk`, active desk grant listing, hardened `GET`/`HEAD` discovery responses, and §43 tracking under `C12.41`).
