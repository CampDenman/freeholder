---
"freeholder": minor
---

**Code craft & modular architecture**: format 824 dense TypeScript modules with
Prettier (`.prettierrc.json`), decompose the six largest core and admin modules
(`media/service.ts`, `galleries/service.ts`, `BlockEditor.tsx`,
`import/service.ts`, `invoicing/invoice-service.ts`, and
`invoicing/payment-provider-service.ts`) into cohesive domain submodules behind
backward-compatible barrel exports, and organize 495 flat modules across
`invoicing/`, `subscriptions/`, and `media/` into clear domain subdirectories
with zero breaking API, service, or migration changes.
