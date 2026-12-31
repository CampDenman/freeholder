---
"freeholder": patch
---

Replace all remaining next/link components across app/ with standard HTML anchor links so navigation always opens at the top of the target page, ban next/link in ESLint, add noindex metadata and clean title formatting to the setup shell, and guard the production setup page when BOOTSTRAP_SECRET is unset.
