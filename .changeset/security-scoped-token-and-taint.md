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

Taint autonomous managed agent runs when reading visitor-authored comments, form submissions, reviews, or messages so injected text cannot edit pages, block top-level agent tasks from self-claiming owner trust, require publish scope before renaming a published page slug, and add direct HTTP/MCP scope and prompt-injection regression tests.
