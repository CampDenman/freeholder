---
"freeholder": minor
---

**Repository hygiene, slim scaffold & security patches**: retire the internal
byte-hash provenance ledger and 584 unreferenced `deploy/` artifacts (-14 MB),
slim `create-freeholder` to exclude internal tests, changesets, and audit
ledgers (5,534 -> 2,811 scaffold files), curate `CHANGELOG.md` and `MASTER.md`,
and patch `parse5` (`8.1.1`, GHSA-wp8c-jm64-5g84) and mobile `plist` (`5.2.2`,
GHSA-rwwr-mcmf-whxp) with zero known advisories.
