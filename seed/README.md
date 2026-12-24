# seed/ — the demo business

**New Vibe City Photography** takes commissions for pictures and videos from its Arts District studio.

It exists for three reasons, and all three want it to be *good* rather than
merely present:

- **§15.2's SEO gate crawls it.** A demo site that fails the doctrine cannot be
  used to prove the doctrine holds, so the gate would be checking nothing.
- **§25's plugin dev harness boots it.** This is the site a contributor sees
  first, and the one they form an idea of the platform from.
- **§3 promises "a fresh deploy is instantly explorable."** An empty instance
  is a tutorial. A populated one is a product.

## What is here

```
seed/
├── demo/
│   └── content.ts            # New Vibe City Photography · first-run / SEO gate
└── README.md
```

Content only. The installer is a service — `demo.install`, in
`src/modules/seed/` — because everything it writes goes through the ordinary
services, so the demo can only contain content an owner could have produced by
hand. If the seed ever needs a table write the service layer forbids, either
the seed is wrong or the service layer is.

## Installing it

```sh
# A production demo deploy that arrives populated. Read once at boot; refuses
# if the site already has pages, and there is no route that can trigger it.
FREEHOLDER_SEED_DEMO=1
```

`pnpm dev` does the same by default on a pristine database, so a new
contributor's first request to `/` is the complete site rather than setup
scaffolding. `FREEHOLDER_SEED_DEMO=0` opts into a blank development instance
when working on the first-boot journey. An implicitly seeded development
database must have neither an owner nor a business profile, so this convenience
cannot overwrite setup work that has not created its first page yet.

…or call `demo.install` as the owner from the admin, the API, or MCP — one
implementation, whichever door it is reached through (§2 principle 7).

## Editing the copy

`content.ts` is data. Change a page's words, add a page, reorder the nav —
none of that is a change to behaviour. But `tests/core/seed-demo.test.ts`
asserts the *shape* of it, and will fail if an edit breaks the doctrine the
demo exists to demonstrate:

- every page within three hops of the root (§5's RIBA rule)
- exactly one H1 per page
- a unique title and description on every page, within the lengths search
  results actually truncate at
- alt text on every image that describes the picture rather than naming the file
- no button linking to a page that does not exist

That list is the checkable half of §5, asserted against the content directly —
where a failure names the page, rather than in a crawler where it names a URL.

## The images

The 18 photographs in `demo/photos/` come from New Vibe City. The installer uploads the original JPEGs through the media service, which builds AVIF and WebP renditions.

## Scenario contributions

The complete New Vibe City Photography site above remains the pristine-development and
public-gate fixture. Separately, modules and plugins now contribute versioned,
localized, purgeable scenario fixtures through their `onboarding` manifest
loader. **Admin -> Demo scenarios** assembles those contributions through the
transactional `demo.load`, `demo.reload`, `demo.reset` and `demo.purge`
services, with exact record provenance and verified cleanup.

The current-module scenario still proves the extension seam with CMS and Forms.
Complete creator, service-business, shop and everything journeys assemble the
same seam from C5–C9 contributions — see `deploy/demo-scenarios.md`.
