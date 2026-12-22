---
"freeholder": patch
---

Decompose six large core and admin modules (`media/service.ts`,
`galleries/service.ts`, `BlockEditor.tsx`, `import/service.ts`,
`invoicing/invoice-service.ts`, and `invoicing/payment-provider-service.ts`)
into cohesive domain submodules behind backward-compatible barrel exports.
