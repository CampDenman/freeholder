---
"freeholder": minor
---

Add FindMeStill Phase 3 private browser calls and Oblivious HTTP (OHTTP) privacy relay support: always-relayed LiveKit E2EE voice and video calls with in-MLS media key invitations, built-in OHTTP gateway (`GET /api/findmestill/ohttp/config`, `POST /api/findmestill/ohttp/gateway`) enforcing a strict public FindMeStill path allowlist with zero visitor IP forwarding, and pluggable external call/OHTTP service-provider relay configuration (`FINDMESTILL_CALL_RELAY_URL`, `FINDMESTILL_CALL_RELAY_KEY`, `FINDMESTILL_OHTTP_RELAY_URL`).
