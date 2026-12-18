# Lumen Eyewear — Backend Implementation Tracker

**Purpose:** permanent progress tracker for the approved backend implementation roadmap. This is the
single source of truth for backend development status. Update this file as each phase is implemented
and verified — do **not** create a separate tracker per phase.

- Roadmap source of truth: the approved phased roadmap (architectural decisions preserved below).
- Existing backend documentation: `BACKEND_README.md` (current state of the completed foundation).
- Scope: backend work only. Frontend files listed are *integration targets*, not files to change
  without explicit approval.

---

## 1. Overall Progress Summary

- **Overall progress:** 7 / 9 phases complete
- **Current phase:** Phase 7 — Checkout and Orders ✅ DONE (awaiting review;
  Phases 8–9 not started)
- **Next phase:** Phase 8 — Payments and Order Lifecycle
- **Last updated:** 2026-12-18 (Phase 7 Checkout and Orders implemented and verified
  with atomic stock deduction, idempotency protection, React Query integration, and
  live MongoDB Atlas E2E concurrency/ownership verification; no commit made)

### Status table

| Implementation order | Original phase # | Phase name | Status |
| --- | --- | --- | --- |
| 1 | Phase 1 | Backend Foundation | ✅ DONE |
| 2 | Phase 2 | Products and Collections | ✅ DONE |
| 3 | Phase 5 | Authentication and Customer Accounts | ✅ DONE |
| 4 | Phase 4 | Promotions and Pricing | ✅ DONE |
| 5 | Phase 3 | Reviews and Helpful Votes | ✅ DONE |
| 6 | Phase 6 | Cart and Wishlist | ✅ DONE |
| 7 | Phase 7 | Checkout and Orders | ✅ DONE |
| 8 | Phase 8 | Payments and Order Lifecycle | ⬜ NOT STARTED |
| 9 | Phase 9 | Admin Dashboard | ⬜ NOT STARTED |

**Status key:** ⬜ NOT STARTED · 🟡 IN PROGRESS · 🚫 BLOCKED · ✅ DONE

> The implementation order above is approved and must not change without explicit approval. Original
> phase numbers are preserved even where they differ from execution order (Phase 5 runs 3rd, Phase 4
> 4th, Phase 3 5th).

---

## 2. Existing Foundation (already implemented and verified — NOT pending work)

Recorded here so completed work is never re-tracked as pending. Verified as of 2026-12-16:

- ✅ MongoDB Atlas connection (`src/lib/db/mongoose.ts`): cached, hot-reload-safe, zod-validated
  `MONGODB_URI`, browser guard, credential-free errors.
- ✅ Connection terminal logging: `[db] MongoDB connected successfully to <host>/<db>` and
  `[db] MongoDB connection failed: <reason>`.
- ✅ Database health endpoint `GET /api/health/db` (200 connected / 503 misconfigured or
  disconnected, no credential leakage).
- ✅ Six Mongoose models with validation and indexes, all indexes verified live in database
  `lumen_eyewear`: `Product`, `User`, `Cart`, `Order`, `Review`, `Promotion`.
- ✅ Idempotent seed pipeline (`bun run db:seed`) with pre-write schema validation and index
  bootstrap; applied state verified read-only: 14 products, 21 reviews, 1 promotion (`FF20`),
  0 users / carts / orders. *(No seed run or database write is permitted as part of tracking work.)*
- ✅ Test suite: 49 passing tests across 6 files; `bun run typecheck` clean.
- ✅ `BACKEND_README.md` documentation.

**Not yet implemented (do not assume from model existence):** a Mongoose model existing does **not**
mean its API route or frontend integration exists. As of Phase 2 the project has six route handlers
(`GET /api/health/db`, the `GET /api/auth/session` stub, and the four read-only catalog routes:
`/api/products`, `/api/products/[slug]`, `/api/products/[slug]/related`,
`/api/collections/[slug]/products`) and a typed client (`src/lib/api/client.ts`) whose
`fetchSession()` is wired to that stub and whose `apiGet` hydrates the storefront catalog. There is
still no `middleware.ts`, no authentication/login backend, and no Cart/Orders/Promotions/Reviews/
Admin API (the admin UI still edits products in localStorage).

---

## 3. Approved Architectural Decisions (binding for all phases)

These decisions come from the approved roadmap and must be preserved. Do not change them without
explicit approval.

| # | Decision |
| --- | --- |
| **D1** | **Product `sourceId` compatibility.** Products gain a `sourceId` field (unique, sparse) preserving legacy frontend IDs such as `prod-1124125`. API exposes `id = sourceId ?? _id.toString()` so favorites, cart, reviews, and the guest default favorite keep working. One-time migration of the 14 seeded products is written but executed only with explicit approval. |
| **D2** | **Order status labels.** Canonical enums are stored (`Confirmed`, `Processing Optical Lab`, `Shipped`, `Delivered`, `Cancelled` — no ` (Demo)` suffix); the frontend keeps display labels via a label map. |
| **D3** | **Sessions.** Database-backed opaque session IDs in `httpOnly` + `Secure` + `SameSite` cookies, backed by a `Session` collection. No client-readable session state in `localStorage`; `GET /api/auth/session` is the single hydration source. |
| **D4** | **Collections stay static.** The 39 `CollectionDefinition` records remain static in v1; no collection model. |
| **D5** | **Helpful votes require login.** One vote per authenticated user per review using the existing `Review.helpfulVoterIds` ref-to-User field. Guests cannot vote. |
| **D6** | **Existing localStorage demo data: discard.** Demo accounts, local orders, and per-browser admin product edits are discarded (not imported). Optional one-time import limited to guest cart + favorites under a new versioned migration flag. No dual-write sync. |
| **D7** | **One review per user per product**, honored via the existing unique partial index; conflicts return 409. |
| **D8** | **Password reset deferred.** Full email-token flow is a later increment; the current always-succeeds page must not ship as-is. |
| **D9** | **Password length aligned server-side** (minimum 10 chars to match the `passwordHash` schema rule), with frontend validation updated to match. |
| **D10** | **Payments explicitly simulated.** Provider-agnostic `POST /api/payments/intent` seam only; no real gateway, no PAN/CVV ever accepted or stored server-side. |
| **D11** | **Read path split.** Server components (PDP, collection, home metadata) read MongoDB directly through a shared data layer; REST routes are used for client mutations and client-rendered data. |
| **D12** | **Newsletter endpoint deferred/dropped.** It persists nothing today and is not core. |

**Cross-cutting rules (all phases):**

- Server-authoritative pricing, discounts, and stock validation — never trust client-computed
  totals or stock.
- Server-side authentication and authorization on every protected route (middleware is UX only;
  each handler re-checks the role).
- Atomic stock deduction during order placement.
- Guest-to-user cart and wishlist merge on login (guest scope = anonymous cookie id; `Cart` XOR
  ownership already enforced).
- Server-side admin authorization with audit logging for all admin mutations.
- Zod validation on every request body; fixed error messages that never leak URIs, credentials, or
  driver details.
- Keep the frontend `hasHydrated` contract intact when wiring fetches.

---

## 4. Phase Sections (in approved implementation order)

---

### Implementation Order 1 — Phase 1: Backend Foundation ✅ DONE

**Objective**
Establish the shared conventions every later phase builds on: DTO mappers that resolve all
frontend↔model mismatches in one place, API error/validation conventions, the session primitive
(anonymous scope cookie + authenticated session hook), a typed API client for the frontend, and
`sourceId` support for products. No user-visible feature ships in this phase.

**Scope**
- DTO mappers: Product, Cart, Order, Review, User (and derived types for account/address/settings).
- Shared route wrapper + error envelope `{ ok, status, message, data? }`.
- Zod request-body validation helper.
- Route helpers: `withSession`, `requireAdmin` (role check), pagination defaults.
- Anonymous scope cookie helper (foundation for guest cart).
- `GET /api/auth/session` stub returning `null` (contract placeholder until Phase 5).
- `src/lib/api/client.ts` — typed fetch wrapper with loading/error semantics preserving
  `hasHydrated`.
- Add `sourceId` to the `Product` model (migration script written, **not executed** without
  approval).

**Backend work**
- Models: modify `Product` (add `sourceId?: string`, unique sparse index).
- New: `src/lib/api/` (client wrapper is frontend-side; server-side conventions under
  `src/lib/` or `src/app/api/_lib/` as structured), DTO mapper module, validation helper,
  session/cookie helper (D3 groundwork).
- API routes: only a trivial read endpoint to prove the pipeline (e.g. `GET /api/products?limit=1`).
- Security: credential-free error envelope (existing `serverEnv`/health-route pattern), cookie
  flags per D3, no secrets in responses.
- Database changes: `Product.sourceId` index definition; migration script authored only.

**Frontend integration**
- None yet beyond creating `src/lib/api/client.ts`. Existing static/localStorage behavior stays
  untouched so later phases can swap call sites incrementally.

**Dependencies**
- None — this phase is first.

**Acceptance criteria**
- [x] Mappers cover every mismatch identified in the roadmap: `id` (via `sourceId`), `reviewCount`
      number→`"2.4k"` string formatting, order status canonical↔label, `placedAt` ISO↔display,
      order `address`/`items` shape, review `id`/`date`, user `memberSince`, cart item hydration.
- [x] Every route uses the shared error envelope and zod body validation.
- [x] `withSession` / `requireAdmin` helpers exist and are unit-testable.
- [x] Anonymous scope cookie is issued and readable server-side.
- [x] `GET /api/auth/session` returns the documented shape.
- [x] `src/lib/api/client.ts` compiles and is used by the proof endpoint.
- [x] `Product.sourceId` schema + unique sparse index defined; migration script present but not run.
- [x] `bun run typecheck` clean; full existing suite (49 tests) still green.

**Testing requirements**
- Unit: mapper round-trip tests (model → DTO → model) for all six entities; `reviewCount`
  formatting; status label mapping both directions; ISO date handling.
- Unit: error-envelope and validation-helper behavior; `sourceId` fallback
  (`sourceId ?? _id.toString()`).
- Integration: proof endpoint returns expected DTO; malformed body → 400 with fixed message.
- Regression: existing 6 suites remain green.

**Status:** ✅ DONE

**Completion notes**

Implemented and verified 2026-12-16 (no commit; awaiting review). Files: 22 source files created,
3 modified (`src/models/Product.ts`, `src/models/index.ts`, `src/lib/db/seed.ts`), 5 test files
created; nothing else touched.

- **DTO mappers** (`src/lib/api/dto/`): product (D1 `id = sourceId ?? _id`, integer `reviewCount`
  → `"2.4k"` formatting), order (D2 status labels, `placedAt` ISO → exact frontend display format,
  `address`/`items`/`paymentSummary` reshape, snapshot→`EyewearProduct` with display-only
  fallbacks, prescription `storageKey`/`fileUrl` stripped), review (`id`/`date` + caller-supplied
  D1 product id, internal vote fields hidden), cart (product+swatch hydration; orphaned lines
  dropped), user (`memberSince`; never exposes `passwordHash`/`role`), derived address/settings
  mappers, shared customization + date formatters.
- **API conventions** (`src/lib/api/`): `response.ts` (`ApiError`, `{ok,status,message,data?}`
  envelope, `apiOk`/`apiFail`, `errorToResponse` with credential-free fixed messages,
  `apiHandler`), `validation.ts` (`parseBody`/`parseQuery`, first zod issue message → 400),
  `pagination.ts` (defaults page 1 / limit 12 / max 100, `Paginated<T>`), `security.ts`
  (Origin + `Sec-Fetch-Site` CSRF check on mutations).
- **Sessions (D3)**: `src/models/Session.ts` (unique `sessionId` + TTL `expiresAt` indexes),
  `SessionStore` interface + Mongo implementation (`src/lib/db/sessionStore.ts`), opaque 32-char
  `crypto.randomBytes(24)` ids, expiry + revocation support, httpOnly / SameSite=Lax /
  Secure-in-production cookies, `withSession` (CSRF → session + guest scope → error envelope) and
  `requireAdmin` (server-side role re-check) with injectable deps for unit tests.
- **Proof endpoint** `GET /api/auth/session`: returns `data: { user: null }` (contract placeholder
  until Phase 5) and issues the anonymous scope cookie (`lumen_guest_scope`, 30-day) when absent.
  No DB read occurs without a valid session cookie.
- **Typed client** `src/lib/api/client.ts`: envelope unwrap, `ApiClientError`, `apiGet`/`apiPost`,
  `credentials: 'same-origin'`; `fetchSession()` targets the proof endpoint and an integration
  test runs the client against the real route handler. No frontend call sites swapped (per scope).
- **Product.sourceId (D1)**: optional field + unique partial index on `Product`; migration script
  `src/lib/db/migrateProductSourceIds.ts` authored (dry-run by default, `--apply` to write, never
  overwrites conflicting ids). Its pure planning function is unit-tested. **Executed with explicit
  approval on 2026-12-17:** dry-run first (14 entries, all `set`, no conflicts/duplicates),
  then `--apply` wrote all 14; verified 14/14 docs carry the approved legacy id, 14 unique,
  indexes unchanged (8), non-`sourceId` fields byte-identical.
- **Verification**: `bun run typecheck` clean; `bun test` → **106 pass / 0 fail across 11 files**
  (all 49 pre-existing tests green; 57 new); `bun run build` succeeds with `/api/auth/session`
  registered as a dynamic route. No DB connection, seed run, migration run, index build, or record
  change occurred at any point.
- **Interpretation notes / deviations** (approved-review items):
  1. The tracker's example proof route `GET /api/products?limit=1` was replaced by
     `GET /api/auth/session`, which the scope also requires and which does not touch the
     Products API (explicitly out of scope for this phase).
  2. "Round-trip (model → DTO → model)" is covered as model→DTO mapping tests for all six
     entities plus both-direction status-label mapping; DTO→model *input* mappers are write-path
     work and belong to the phases that introduce writes (Phases 2/5+).
  3. "Malformed body → 400 with fixed message" is covered by `parseBody`/`parseQuery` unit tests;
     Phase 1 ships no body-accepting route to exercise end-to-end (first one arrives in Phase 5).
  4. `GET /api/health/db` was deliberately left untouched (its existing test pins the 503 shape);
     it already returns the `{ok,status,message}` envelope family. All new routes use the shared
     helpers.
  5. Date/`reviewCount` formatting is asserted as option-for-option parity with the frontend's
     exact `toLocale*` calls rather than hard-coded strings, because Bun's ICU (test runtime)
     formats dates slightly differently from browsers/Node (production runtime).
  6. `Product.sourceId` index creation on the live database (happens on next `db:seed` /
     `createIndexes`) was already in place; the sourceId backfill migration was executed with
     explicit approval on 2026-12-17 (dry-run reviewed first, then `--apply` — 14/14 set, no
     conflicts, no other writes).

---

### Implementation Order 2 — Phase 2: Products and Collections ✅ DONE

**Objective**
Stop the storefront reading `src/lib/data.ts` for products: serve catalog, product detail, related
products, and collection-filtered products from MongoDB through the Phase 1 pipeline.

**Scope**
- Product listing with filters, sort, search, pagination.
- Product detail by slug; related products.
- Collection product queries replicating `getProductsForCollection` rules.
- Inactive products hidden from customers (visible to admins).

**Backend work**
- Models: reuse `Product` (with `sourceId` from Phase 1).
- API routes: `GET /api/products` (`q`, `tag`, `shape`, `maxPrice`, `sort`, `favoritesOnly`,
  pagination), `GET /api/products/:slug`, `GET /api/products/:slug/related`,
  `GET /api/collections/:slug/products`.
- Services: server-side port of collection rules (`onlyDiscounted`, `requiredTags` any-match,
  `shapeFilter`, `maxPrice`, `lensTypes`, `specifications.sizeLabel`, price buckets, 4 sorts) and
  related-product scoring from `getRelatedProducts`.
- Per D11: server components (PDP, collection, home metadata) read Mongo directly via a shared
  data layer; HTTP routes serve client-rendered needs.
- Validation/security: public read-only; slug format; `status: 'active'` filter for customers;
  text-search uses the existing text index; no internal fields leaked.

**Frontend integration**
- Replaces static catalog reads in: `src/app/(storefront)/page.tsx`, `HomePageClient.tsx`,
  `products/[slug]/page.tsx`, `ProductDetailPageClient.tsx`, `RelatedProductsSection.tsx`,
  `ProductNotFound.tsx`, `collections/[slug]/page.tsx`, `CollectionPageClient.tsx`,
  `StorefrontShell.tsx`, `src/context/StoreContext.tsx` (`catalogProducts` hydration),
  `src/lib/data.ts` demoted to seed/fallback source.
- Marketing content in `src/data/catalog.ts` (nav, promo cards, footer) stays static per roadmap.

**Dependencies**
- Phase 1 (mappers, conventions, `sourceId`, client wrapper).

**Acceptance criteria**
- [x] Home, collection, and PDP render product data from the API/DB (not `ALL_PRODUCTS`).
- [x] `id` values returned match legacy frontend IDs (`prod-1124125` etc.) via `sourceId`.
- [x] All roadmap filters/sorts behave identically to current client logic (parity tests pass).
- [x] `status: 'inactive'` products are excluded from customer-facing responses.
- [x] 14 seeded products served; `reviewCount` serialized as the frontend expects.
- [x] `bun run typecheck` clean; all tests green.

**Testing requirements**
- Unit/integration: filter, sort, search, pagination table tests; collection-rule parity table
  (one case per rule); related-products scoring parity with `getRelatedProducts`; inactive
  exclusion; `sourceId` id mapping; slug 404 behavior.
- Security: no response contains fields the frontend type does not declare.

**Status:** ✅ DONE

**Completion notes**

Implemented and verified 2026-12-17 (no commit; awaiting review). Files: 9 source files created,
3 test files created, 9 source files modified (`src/models/Product.ts` `SLUG_REGEX` export,
`StoreContext`, PDP/collection server pages, `ProductDetailPageClient`, `CollectionPageClient`,
`ProductNotFound`, `HomePageClient`, `StorefrontShell`).

- **Query rules** (`src/lib/api/catalogQuery.ts`): pure zod schemas (`productQuerySchema`,
  `collectionQuerySchema`, `parseSlugParam` → 400 on bad slug format) plus filter/sort/scoring
  builders that are exact ports of the client logic — `status: 'active'` always; `q` =
  escaped case-insensitive substring over name/brandLine/shape/categoryTags; `tag` = tag-or-shape;
  `shape` `$in` list; `maxPrice`; `favoritesOnly` → `sourceId $in ids` (empty list matches none);
  collection rules (`onlyDiscounted` = stored `originalPrice > price` OR `on-sale` tag,
  `requiredTags` any-match, `shapeFilter`, `maxPrice`, `lensTypes`, price buckets `under-20` /
  `under-30` / `30-plus`, sidebar sub-filters shape/sizeLabel/on-sale) each as one ANDed
  condition; 4 sorts (`relevance` `{_id:1}`, `price-asc`, `price-desc`, `rating`, all with `_id`
  tiebreak = stable client sort order); related scoring (shape +3, shared tag +1) ported from
  `getRelatedProducts`.
- **Shared data layer (D11)** (`src/lib/db/catalog.ts`): `CatalogSource` interface +
  `mongoCatalog` (lean reads + Phase 1 product DTO; `listProducts`/`getCollectionProducts`
  return `{items,total}` via parallel find+count; `getRelatedProducts` scores all active
  products in JS for byte-parity; `getProductBySlug` active-only).
- **Routes** (`src/lib/api/catalogRoutes.ts` + 4 thin files): `GET /api/products`,
  `GET /api/products/[slug]`, `GET /api/products/[slug]/related` (default limit 4),
  `GET /api/collections/[slug]/products` (limit defaults to max 100 — collections render
  complete pages). Handlers take an injectable `CatalogSource` (tests bind an in-memory fake;
  no test touches MongoDB). All use the Phase 1 envelope/validation/CSRF pipeline,
  `runtime='nodejs'`, `dynamic='force-dynamic'`.
- **Client filters extracted** (`src/lib/catalogFilter.ts`): `filterCatalogProducts` +
  `applyCollectionSubFilters` moved verbatim out of `StoreContext`/`CollectionPageClient` so
  parity tests compare the real client code against the server builders.
- **Frontend integration**: `StoreContext` hydrates the catalog from
  `GET /api/products?limit=100` (no static/localStorage seeding) and exposes
  `catalogStatus: 'loading'|'ready'|'error'`; home renders skeletons + an error banner and
  never falls back to static data; PDP and collection pages are server components reading
  `mongoCatalog` directly and passing `product`/`related`/`products` as props; client
  sub-filters/sort on collections stay local state (not URL); `ProductNotFound` suggestions
  come from the live catalog; try-on slots no longer index `ALL_PRODUCTS[0]`; new
  `(storefront)/error.tsx` boundary (logs, never renders the message).
- **Tests**: `tests/catalog-rules.test.ts` (schema/slug 400s, filter rules, filter+sort parity,
  one case per rule across all 39 collections, sub-filter parity, related-scoring parity) and
  `tests/product-routes.test.ts` (fake source; envelope; **14 products**, legacy `prod-*` ids,
  pagination, every filter, 400/404, response-shape whitelist — no `_id`/`sourceId`/`images`
  leak; inactive `ghost-inactive` doc never served; `reviewCount` round-trip `2400` → `"2.4k"`);
  `tests/helpers/mongoQuery.ts` is a small in-memory evaluator for the exact Mongo operator
  subset used (no DB connection anywhere in tests).
- **Verification**: `bun run typecheck` clean; `bun test` → **137 pass / 0 fail across 13 files**
  (all 106 pre-existing green; 31 new); `bun run build` succeeds with the four new API routes
  registered and PDP/collection pages dynamic. No DB connection, seed run, migration run, index
  build, or record change occurred at any point.
- **Deviations / observations** (approved-review items):
  1. `q` search uses an escaped case-insensitive regex over four fields instead of the existing
     text index: `$text` cannot reproduce client `String.includes` semantics (partial words,
     hyphenated terms like `on-sale`). The text index remains in place, untouched; revisit only
     if catalog size ever makes the regex scan matter.
  2. Client catalog hydration fetches a single page (`limit=100`); with the max page size of
     100 that covers the seeded catalog, and there is no infinite scroll yet (shortcut:
     >100 products would be invisible to client filters — upgrade to paging when the catalog
     outgrows one page).
  3. Admin product edits (`zenni_eyewear_admin_products_v1`) are no longer read into the
     customer catalog; they remain in-memory for the admin UI until Phase 9 replaces localStorage.
  4. `placeOrder` still decrements stock in the in-memory catalog only — the previous
     localStorage persistence of that decrement was removed with the storage seeding, so stock
     resets on reload until Phase 7 persists orders/cart server-side.
  5. `mongoSessionStore` never called `connectToDatabase()` (latent Phase 1 gap, untested
     against a live DB). **Fixed during the verification audit (2026-12-17):** `create`/`find`/
     `revoke` now `await connectToDatabase()` first (a store op can be the first MongoDB touch in
     a request and would otherwise buffer until timeout); new test
     `mongoSessionStore: connection initialization` in `tests/session.test.ts` proves the ordering
     by removing `MONGODB_URI` and expecting fast `ServerEnvConfigError` rejection from all three
     methods (it times out on a buffered op if the fix is removed).
  6. No index or migration changes were made or needed; `Product.sourceId` index/migration
     remain pending approval as recorded under Phase 1.

**Verification audit (2026-12-17, post-implementation, read-only — no seeds, migrations, index
changes, or DB writes):**

- **Suite:** `bun test` → **138 pass / 0 fail** (13 files; 137 pre-existing + the new
  session-store test), `bun run typecheck` clean, `bun run build` succeeds with the four API
  routes + PDP/collection pages dynamic. Run after the session-store fix; no source changes since.
- **Live API audit** (production build against real Atlas `lumen_eyewear`, read-only requests):
  `GET /api/health/db` → 200 connected. All four GET routes verified: list (default 12 of 14,
  `page=2`, `limit=100` → 14, `q=round`/`q=AVIATOR` case-insensitive, `tag`, `shape` list,
  `maxPrice`, three sorts, `favoritesOnly`, no-match → 0 items, empty `ids` → 400,
  `limit=101` → 400), detail (200 / unknown slug 404 / bad slug 400), related (4 default,
  `limit=2` → 2, 404), collection products (`under-30` → 9, sub-filter combinations,
  unknown collection → 404, invalid `size` → 400). Response shapes leak no internal fields.
- **Browser audit** (Playwright against the production server): homepage, `all-frames` listing
  (all 14 frames), collection page, and PDP render live DB data (prices, `"2.4k"` review counts,
  swatches, related section, stock line); search "aviator" → "Showing 1 Frame", no-match query →
  "Showing 0 Frames" + empty state with reset; collection price sub-filter → "Showing 3 frames
  (filtered from 9)" and price-ascending sort reorders correctly; unknown PDP → "Frame Not
  Found". Only console error site-wide is a missing `favicon.ico` (benign, unrelated).
- **Pagination (100-product hydration limit):** confirmed no pagination UI exists anywhere; the
  client hydrates one `GET /api/products?limit=100` page (`CATALOG_PAGE_LIMIT`, shortcut comment
  in `StoreContext.tsx`) while the server supports `page`/`limit` (`MAX_LIMIT = 100`).
  **Required solution when the catalog exceeds 100 products:** fetch subsequent pages in a loop
  during hydration (until `hasMore: false`) so client-side search/filters see the full catalog —
  no code change made now; this upgrades the shortcut already recorded in deviation 2.
- **Regex search:** reviewed `escapeRegex` + case-insensitive regex `$or` over four fields
  (`buildProductFilter`). At 14 products (and any single page ≤ 100) the scan is trivial, and
  `$text` cannot reproduce `String.includes` semantics (partial/hyphenated terms). **No change
  recommended now**; revisit only if the catalog outgrows one page or profiling shows the scan
  (per deviation 1).
- **In-memory stock (confirmed temporary):** no `POST /api/orders` route exists; `placeOrder` →
  `applyPlaceOrderState` mutates only the client-side `catalogProducts` array and stock resets on
  reload. **Phase 7 approach (unchanged, per roadmap):** server-side atomic deduction in
  `POST /api/orders` — validate stock → recompute pricing → conditional `findOneAndUpdate`
  decrement (or transaction) → 409 on concurrent over-stock, as already specified in the Phase 7
  section. No code change made.
- **Live-DB gap found during audit, resolved same day with approval:** read-only counts showed
  **14 active / 0 inactive / 0 docs with `sourceId`** — API `id`s were ObjectIds and the guest
  default favorite `DEFAULT_FAVORITE_IDS = ['prod-1124125']` resolved to nothing (empty wishlist;
  `favoritesOnly=true&ids=prod-1124125` → 0 items), so the acceptance criterion below held in
  tests/fixtures only. After explicit approval the `sourceId` backfill was run (dry-run reviewed,
  then `--apply`): **14/14 docs now carry the approved legacy ids** (5 `prod-*`, 5 `trend-*`,
  plus `sun-`/`sport-`/`val-`/`blue-` — id prefixes are mixed, only 5 are `prod-*`), 14 unique,
  0 null, 8 indexes unchanged, non-`sourceId` fields byte-identical, `bun test` 138 pass,
  typecheck + build clean. Live API smoke check after rebuild: all 14 ids are legacy values and
  `favoritesOnly=true&ids=prod-1124125` → 1 item (`marseille-round`). No seed or other migration
  was run; no commit.

---

### Implementation Order 3 — Phase 5: Authentication and Customer Accounts ✅ DONE

**Objective**
Replace `demoAuth` and `localStorage` sessions with real server-side authentication, sessions, and
customer account management (profile, addresses, settings).

**Scope**
- Register, login, logout, session hydration.
- Profile read/update; address CRUD with single-default enforcement; settings read/update; change
  password; account summary.
- Password reset flow explicitly deferred (D8) — the current always-succeeds page must not remain.

**Backend work**
- Models: reuse `User` (addresses/settings/wishlist already match `SavedAddress` /
  `CustomerAccountSettings`); **new `Session` collection** (D3).
- New API routes: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`,
  `GET /api/auth/session`, `GET/PATCH /api/account/profile`, `GET /api/addresses`,
  `POST /api/addresses`, `PUT /api/addresses/:id`, `DELETE /api/addresses/:id`,
  `POST /api/addresses/:id/default`, `GET/PATCH /api/account/settings`,
  `POST /api/account/password`, `GET /api/account/summary`.
- Services: password hashing/verification (D9), session create/verify/rotate/expire, rate limiting
  + lockout on auth endpoints, single-default-address reconciliation server-side.
- Security: httpOnly/Secure/SameSite cookie (D3), CSRF strategy for cookie mutations, email
  uniqueness enforcement (demo silently upserts today), generic auth failure messages, rate limits,
  no session data in `localStorage`, password never logged or returned.

**Frontend integration**
- Replaces demo auth/localStorage in: `SignInPageClient.tsx`, `CreateAccountPageClient.tsx`,
  `ForgotPasswordPageClient.tsx` (until D8 lands: show a clearly labeled "not yet available"
  behavior rather than fake success), `src/context/AuthContext.tsx` (hydration + all actions),
  `AccountGuardLayout.tsx`, `AccountLayout.tsx`, `AccountProfileClient.tsx`,
  `AccountAddressesClient.tsx`, `AccountSettingsClient.tsx`, `StorefrontShell.tsx`, `Header.tsx`,
  `AdminDashboardClient.tsx`, `src/lib/demoAuth.ts` retired,
  `src/lib/storage.ts` `load/saveDemoAccountToStorage` retired.

**Dependencies**
- Phase 1 (session primitive, conventions, mappers). Can run in parallel with Phases 2 and 4;
  must complete before Phases 6–9.

**Acceptance criteria**
- [x] Register creates a real `User` with hashed `passwordHash`; duplicate email → 409.
- [x] Login verifies the password and sets an httpOnly session cookie; wrong password → 401 with
      generic message.
- [x] `GET /api/auth/session` hydrates `AuthContext`; `localStorage` demo-account key no longer
      written for authenticated users.
- [x] Logout invalidates the server session.
- [x] Address CRUD enforces at most one default, including delete-reassign.
- [x] Settings and profile updates validate and persist to `User`.
- [x] Password change verifies the current password (length per D9).
- [x] Cross-user access to any account route returns 403/404 without revealing existence.
- [x] Rate limiting/lockout active on login and register.
- [x] `bun run typecheck` clean; all tests green.

**Testing requirements**
- Unit: password hashing/verification, session expiry, address single-default invariants.
- Integration: register duplicate-email 409; login success/failure; cookie flags; session
  round-trip; settings/profile validation; password change.
- Security: table-driven cross-user 403/404 on every account route; no credential/URI leakage in
  error bodies; lockout after repeated failures.

**Status:** ✅ DONE

**Completion notes**

Implemented and verified 2026-12-17 (no commit; awaiting user review before starting Phase 4).

- **Backend services & stores:**
  - Created `src/lib/api/password.ts` (`hashPassword`, `verifyPassword` using `node:crypto` `scrypt`
    N=16384/r=8/p=1, keylen=64, 16-byte random salt, NFKC normalization, `timingSafeEqual`, D9
    bounds `10–128` chars).
  - Created `src/lib/api/rateLimit.ts` (sliding-window + temporary lockout: 5/15m per login
    account+IP, 20/15m per login IP, 10/15m per register IP, 5/15m per password-change user+IP;
    returns `429` with `Retry-After`).
  - Created `src/lib/api/authSchema.ts` (Zod schemas stripping client-supplied `role`/`status`/
    `userId`/`passwordHash` and validating all auth, profile, address, settings, and password
    inputs).
  - Created `src/lib/db/userStore.ts` (`AccountUserStore` + `mongoUserStore` with
    `connectToDatabase()`, `Types.ObjectId.isValid` guards, Mongo `11000` duplicate-key → `409`,
    and pure `applyAddAddress`/`applyUpdateAddress`/`applyDeleteAddress`/`applySetDefaultAddress`
    single-default invariant helpers).
  - Updated `src/lib/api/response.ts` (optional `headers` on `ApiError`/`apiFail` for
    `Retry-After`) and `src/lib/api/guards.ts` (added `requireActiveUser`, `attachGuestScopeCookie`,
    `parseJsonBody`, `AccountDeps`, `defaultAccountDeps`, generic `RouteContext` support on
    `withSession`).
- **Route handlers:** Created `src/lib/api/authRoutes.ts` & `src/lib/api/accountRoutes.ts` plus
  10 new route files and updated `src/app/api/auth/session/route.ts`: `POST /api/auth/register`,
  `POST /api/auth/login` (dummy-hash timing mitigation on unknown email), `POST /api/auth/logout`,
  `GET /api/auth/session` (zero DB reads when anonymous; clears stale cookie if inactive/missing),
  `GET /api/account/summary`, `GET/PATCH /api/account/profile`, `GET/POST /api/addresses`,
  `PUT/DELETE /api/addresses/[id]`, `POST /api/addresses/[id]/default`,
  `GET/PATCH /api/account/settings`, `POST /api/account/password` (verifies current password,
  rejects reuse, revokes current session, issues fresh rotated cookie).
- **Frontend integration:** Extended `src/lib/api/client.ts` with `apiPut`/`apiPatch`/`apiDelete`
  and typed auth/account helpers; removed `demoPasswordUpdatedAt` from `CustomerAccountSettings`;
  rewrote `src/context/AuthContext.tsx` to hydrate from `GET /api/auth/session` +
  `GET /api/account/summary` and await backend APIs with zero `localStorage` auth writes; updated
  `SignInPageClient.tsx`, `CreateAccountPageClient.tsx` (10-char password per D9),
  `ForgotPasswordPageClient.tsx` (honest deferred status per D8 — no fake reset success),
  `AccountGuardLayout.tsx`, `AccountLayout.tsx`, `AccountProfileClient.tsx`,
  `AccountAddressesClient.tsx`, `AccountSettingsClient.tsx`, `StorefrontShell.tsx`, `Header.tsx`,
  and `AdminDashboardClient.tsx` (minimal compatibility edit for removed demo profile directory);
  retired `load/saveDemoAccountFromStorage` from `src/lib/storage.ts` and deleted
  `src/lib/demoAuth.ts` (plus updated `tests/customer-isolation.test.ts`).
- **Tests:** Created `tests/auth-password.test.ts`, `tests/auth-routes.test.ts`, and
  `tests/account-routes.test.ts` (plus `apiPut`/`apiPatch`/`apiDelete` tests in
  `tests/api-client.test.ts`). Verified: `bun test` → **158 pass / 0 fail across 16 files**;
  `bun run typecheck` (`tsc --noEmit`) clean; `NODE_ENV=production bun run build` clean with all
  11 Phase 5 API routes registered as dynamic handlers; live Atlas HTTP smoke check verified full
  register → profile → address → password-rotation → logout → login flow with cleanup leaving 0 test
  users/sessions in `lumen_eyewear`.
- **Remaining limitations / deferred items (by design):**
  - Password reset email-token flow remains deferred (D8).
  - Admin authentication (`src/lib/adminAuth.ts` & `/api/admin/*`) and per-browser admin catalog
    remain untouched until Phase 9.
  - Order history counts in `/account` remain local until Phase 7 persists orders server-side;
    persisted wishlist merge stays in Phase 6.
  - Rate limiter state is in-process (`Memory` store); sufficient for single-instance deployment,
    upgrade to shared Redis store if scaled horizontally.

---

### Implementation Order 4 — Phase 4: Promotions and Pricing ✅ DONE

**Objective**
Make pricing, discounts, and shipping server-authoritative so cart and checkout consume one trusted
calculation path.

**Scope**
- Promo code validation backed by the `Promotion` collection (replacing hardcoded `FF20`).
- Order preview: server-computed totals + stock validation result.
- Shipping methods exposure (`GET /api/shipping-methods`).

**Backend work**
- Models: reused `Promotion`, `Product`, and `Order` (read-only first-order check) without schema
  changes.
- New API routes: `POST /api/promo/validate`, `POST /api/orders/preview`, and
  `GET /api/shipping-methods` via injectable handlers in `src/lib/api/promoRoutes.ts`.
- Services: `src/lib/api/promoPricing.ts` + `src/lib/db/promoStore.ts` + shared client-safe
  serializer/types in `src/lib/promoShared.ts`, reusing `getShippingPrice`, `FREE_SHIPPING_THRESHOLD`,
  `resolveProductStock`, `calculateQuickViewUnitPrice`, and `src/lib/lensConfig.ts` tables.
- Validation/security: Zod body validation (`promoValidateSchema`, `orderPreviewSchema`),
  same-origin CSRF checks + opaque session resolution via `withSession`, case-insensitive promo code
  normalization, active/date-window/`minSubtotal`/`maxRedemptions`/`firstOrderOnly` checks against
  server session `userId`, generic error for invalid/inactive/expired promos, and strict server
  recomputation of unit/line/cart totals (ignoring any client `unitPrice`, `discountAmount`, or
  `total`).

**Frontend integration**
- `src/lib/api/client.ts` (`apiValidatePromo`, `apiPreviewOrder`, `fetchShippingMethods`),
  `src/lib/checkout.ts` (`AppliedPromoRule` + `formatPromoDiscountTag`), `src/types/eyewear.ts` +
  `src/components/customizer/LensCustomizerFlow.tsx` (optional structured option IDs for exact
  server customizer pricing), `src/context/StoreContext.tsx` (`appliedPromo`),
  `src/components/layout/StorefrontShell.tsx`, `src/components/ui/CartDrawer.tsx`,
  `src/components/checkout/CheckoutOrderSummary.tsx`, and
  `src/components/checkout/CheckoutPageClient.tsx`.

**Dependencies**
- Phase 2 (products + stock), Phase 5 (session userId for `firstOrderOnly`). Consumed by Phases 6,
  7, 8.

**Acceptance criteria**
- [x] `FF20` resolves from the `promotions` collection and produces the same 20 % result as the
      old hardcoded rule.
- [x] Expired, inactive, below-minimum, first-order-only, and cap-exhausted promos are rejected
      with the documented message.
- [x] Preview totals follow one server-authoritative calculation function (order placement endpoint
      in Phase 7 will reuse `previewOrderWithStore` directly — deferred until Phase 7).
- [x] Free-shipping threshold behavior matches `FREE_SHIPPING_THRESHOLD = 65`.
- [x] Stock validation results in the preview reflect live DB stock, not localStorage.
- [x] `bun run typecheck` clean; all tests green.

**Testing requirements**
- Unit: `tests/promo-pricing.test.ts` (FF20 parity, fixed-amount + subtotal cap, $64.99/$65.00
  free-shipping boundary, rounding, expired/inactive/missing/startsAt/endsAt/`minSubtotal`/
  `firstOrderOnly`/`maxRedemptions`, direct/quick-view/customizer server pricing, compatibility guard).
- Integration: `tests/promo-routes.test.ts` (`POST /api/promo/validate`, `POST /api/orders/preview`
  ignoring spoofed client prices + reporting live stock/inactive errors, `GET /api/shipping-methods`,
  CSRF 403, Zod 400, typed client helpers) + live read-only Atlas HTTP smoke check against
  `localhost:3000`. Preview-vs-place-order DB equality test deferred to Phase 7 when `POST /api/orders`
  is implemented.

**Status:** ✅ DONE (2026-12-17)

**Completion notes**
- **Files created:** `src/lib/promoShared.ts`, `src/lib/api/promoPricing.ts`,
  `src/lib/db/promoStore.ts`, `src/lib/api/promoRoutes.ts`,
  `src/app/api/promo/validate/route.ts`, `src/app/api/orders/preview/route.ts`,
  `src/app/api/shipping-methods/route.ts`, `tests/promo-pricing.test.ts`,
  `tests/promo-routes.test.ts`.
- **Files modified:** `src/lib/checkout.ts`, `src/lib/api/client.ts`, `src/types/eyewear.ts`,
  `src/components/customizer/LensCustomizerFlow.tsx`, `src/context/StoreContext.tsx`,
  `src/components/layout/StorefrontShell.tsx`, `src/components/ui/CartDrawer.tsx`,
  `src/components/checkout/CheckoutOrderSummary.tsx`, `src/components/checkout/CheckoutPageClient.tsx`.
- **Tests & build verified:** `bun test` → **171 pass / 0 fail across 18 files** (including 13 new
  Phase 4 unit + route integration tests); `bun run typecheck` (`tsc --noEmit`) clean;
  `NODE_ENV=production bun run build` clean with `/api/promo/validate`, `/api/orders/preview`, and
  `/api/shipping-methods` registered as dynamic routes; live Atlas smoke check verified `FF20`,
  rejected `FIRST20`, recomputed spoofed-price preview totals (`$85.80` -> `FF20` `$17.16` ->
  `$68.64` free shipping), `/api/shipping-methods`, and cross-origin CSRF `403`.
- **Remaining limitations / deferred items (by design):**
  - Cart persistence remains scoped `localStorage` until Phase 6; `Promotion.usageCount` atomic
    increment & real DB order creation stay in Phase 7 (where `POST /api/orders` will invoke
    `previewOrderWithStore` for zero preview-vs-order drift).
  - Read-only `calculateCheckoutTotals` 3-arg compatibility remains intact in `src/lib/checkout.ts`
    for existing unit tests (`tests/pricing-and-stock.test.ts`, `tests/customer-isolation.test.ts`,
    `tests/prescription.test.ts`).

---

### Implementation Order 5 — Phase 3: Reviews and Helpful Votes ✅ DONE

**Objective**
Serve reviews from MongoDB and implement helpful votes server-side, replacing
`PRODUCT_REVIEWS` + per-scope localStorage review storage.

**Scope**
- Review listing with sort/star/verified filters and aggregate stats.
- Review submission (customer reviews).
- Helpful-vote toggle for authenticated users only (D5).
- `verifiedPurchase` linkage deferred until real orders exist (Phase 7) — never fabricated.

**Backend work**
- Models: reuse `Review`; vote identity via existing `helpfulVoterIds` (ref `User`, D5). No schema
  change expected beyond what Phase 1 mappers require.
- New API routes: `GET /api/products/:slug/reviews` (`sort`, `stars`, `verifiedOnly` +
  `computeReviewStats` output), `POST /api/products/:slug/reviews`,
  `POST /api/reviews/:id/helpful` (toggle → new count).
- Services: server-side port of `getReviewsForProduct` and `computeReviewStats`.
- Validation/security: rating integer 1–5, title ≤ 160, comment ≤ 3000 (existing schema rules);
  one review per user per product → 409 (D7, existing unique partial index); `verifiedPurchase`
  writable only server-side from a verified order (stays `false` until Phase 7); vote endpoint
  idempotent and requires session (D5); author input sanitized; rate-limited submission.

**Frontend integration**
- `ProductDetailPageClient.tsx`, `ProductReviewsSection.tsx`,
  `src/context/StoreContext.tsx` (`submitReview`, `toggleHelpfulReview`, `customReviews`,
  `helpfulReviewIds`), `src/lib/data.ts` `getReviewsForProduct`/`computeReviewStats` retired from
  the read path, `src/lib/storage.ts` reviews + helpful-vote scoped keys retired.

**Dependencies**
- Phase 2 (products). Identity: Phase 5 session primitive (guest review submission may use the
  anonymous scope; helpful votes require Phase 5 login per D5). Full `verifiedPurchase` requires
  Phase 7.

**Acceptance criteria**
- [x] Seeded reviews (21) served from DB with stats matching `computeReviewStats`.
- [x] Customer review creation persists to `Review` and appears in listings.
- [x] Duplicate review by same user → 409 (D7).
- [x] Helpful vote requires login, toggles idempotently, count derived from `helpfulVoterIds`
      (no client-side offset math).
- [x] `verifiedPurchase` remains `false` for all seeded and customer reviews until Phase 7; spoofing
      attempts rejected.
- [x] `bun run typecheck` clean; all tests green.

**Testing requirements**
- Unit: `tests/review-service.test.ts` (stats parity with `computeReviewStats`, rating/title/comment/author bounds, XSS/control-char rejection, `.strict()` spoofing rejection, sort/filter/viewer-vote isolation, duplicate 409, metric sync, toggle idempotency, connection guard).
- Integration: `tests/review-routes.test.ts` (`GET /api/products/[slug]/reviews`, `POST /api/products/[slug]/reviews` auth `401` / CSRF `403` / spoof `400` / duplicate `409` / rate limit `429` / metric sync, `POST /api/reviews/[id]/helpful` auth `401` / CSRF `403` / `400` / `404` / multi-user idempotent toggles, typed client + TanStack React Query config tests).

**Status:** ✅ DONE (2026-12-18)

**Completion notes**
- **Files created:** `src/lib/reviewsShared.ts`, `src/lib/api/reviewService.ts`,
  `src/lib/db/reviewStore.ts`, `src/lib/api/reviewRoutes.ts`,
  `src/app/api/products/[slug]/reviews/route.ts`,
  `src/app/api/reviews/[id]/helpful/route.ts`, `src/lib/queryClient.ts`,
  `src/hooks/useProductReviews.ts`, `tests/review-service.test.ts`,
  `tests/review-routes.test.ts`.
- **Files modified:** `package.json`, `src/lib/api/response.ts` (optional HTTP status on `apiOk`),
  `src/lib/api/rateLimit.ts` (`REVIEW_CREATE_RULE`, `HELPFUL_VOTE_RULE`, `reviewRateLimiter`),
  `src/lib/api/dto/review.ts` (compatible `helpfulVoterIds` typing),
  `src/lib/api/client.ts` (`apiGetProductReviews`, `apiCreateProductReview`,
  `apiToggleReviewHelpful`), `src/context/AppProviders.tsx` (`QueryClientProvider`),
  `src/context/AuthContext.tsx` (React Query review cache invalidation on auth transitions),
  `src/context/StoreContext.tsx` (retired `customReviews`/`helpfulReviewIds`/`submitReview`/
  `toggleHelpfulReview`, added `syncProductRating`), `src/lib/storage.ts` (retired scoped
  review/helpful localStorage helpers), `src/lib/data.ts` (retired static
  `getReviewsForProduct`/`computeReviewStats` while preserving `PRODUCT_REVIEWS` for seeding),
  `src/app/(storefront)/products/[slug]/page.tsx` (D11 SSR review + session viewer preload),
  `src/components/pdp/ProductDetailPageClient.tsx`,
  `src/components/pdp/ProductReviewsSection.tsx`.
- **Security & architecture highlights:**
  - Both `POST /api/products/[slug]/reviews` and `POST /api/reviews/[id]/helpful` enforce
    `withSession` (same-origin CSRF `403`) + `requireActiveUser` (`401`) and sliding-window
    rate limits (`429` + `Retry-After`).
  - Strict Zod validation rejects XSS/HTML payloads and any client-supplied `verifiedPurchase`,
    `verifiedOrderId`, `userId`, `helpfulCount`, `helpfulVoterIds`, or `seedKey` (`400`);
    `verifiedPurchase` stays `false` until Phase 7 real `Order` verification.
  - One review per user per product enforced via pre-check + Mongo unique partial index (`409`);
    `Product.rating` and `Product.reviewCount` stay synced atomically on review creation; helpful
    votes toggle atomically via `helpfulVoterIds` with server-authoritative counts and viewer-only
    state (`viewerHelpfulReviewIds`, `hasViewerReviewed`).
- **TanStack React Query integration:** Installed `@tanstack/react-query` (`^5.108.8`), mounted
  singleton-per-browser / per-request-on-SSR `QueryClientProvider` in `AppProviders`, hydrated
  PDP queries from D11 Server Component `initialReviews` for default unfiltered views, and keyed
  review caches by `[slug, { sort, stars, verifiedOnly, viewerId }]` with cache invalidation on
  auth transitions and review/helpful mutations.
- **Verification:** `bun test` → **190 pass / 0 fail across 20 files**; `bun run typecheck`
  (`tsc --noEmit`) clean; `NODE_ENV=production bun run build` clean with
  `/api/products/[slug]/reviews`, `/api/reviews/[id]/helpful`, and `/products/[slug]`
  dynamic; live Atlas + production HTTP smoke check verified SSR PDP rendering, 401 anon guards,
  400 spoofing rejection, 201 creation, 409 duplicate, helpful toggle on/off, and full cleanup.
- **Remaining limitations / deferred items (by design):**
  - `verifiedPurchase` remains `false` for seeded and customer reviews until Phase 7 verifies
    completed `Order` ownership.
  - Product creation ratings preserve marketing `rating` when only seeded reviews exist and
    recompute 1-decimal averages across `Review` docs once customer reviews exist (matching
    `computeReviewStats`).

---

### Implementation Order 6 — Phase 6: Cart and Wishlist ✅ DONE

**Objective**
Move cart and favorites off `localStorage` to server persistence, with guest scope (anonymous
cookie) and guest→user migration on login.

**Scope**
- Cart CRUD with server-side stock validation and existing merge semantics.
- Checkout draft persistence (PII, owner-only).
- Wishlist/favorite toggle and listing.
- Guest→user cart and wishlist merge on login (approved strategy).

**Backend work**
- Models: reused `Cart` (XOR ownership `userId` vs `guestSessionId`, TTL `expiresAt` on guest
  carts only, partial unique indexes already enforced) and `User.wishlistProductIds` for
  favorites mapped to D1 `sourceId` IDs.
- New API routes: `GET/DELETE /api/cart`, `POST /api/cart/items`,
  `PATCH/DELETE /api/cart/items/[lineId]`, `PUT /api/cart/promo`, `POST /api/cart/merge`,
  `GET/PUT /api/checkout/draft`, `GET /api/favorites`, `POST /api/favorites/[productId]`,
  `POST /api/favorites/merge`.
- Services & stores: `src/lib/cartShared.ts`, `src/lib/api/cartService.ts`,
  `src/lib/db/cartStore.ts`, `src/lib/db/wishlistStore.ts`, `src/lib/api/cartRoutes.ts`,
  `src/lib/api/wishlistRoutes.ts`. Server-side cart mutations match `applyAddToCartState` /
  `applyUpdateCartQtyState` rules, validate stock and active products/swatches against MongoDB,
  recompute `unitPrice` via `computeServerItemUnitPrice` (ignoring spoofed prices/breakdowns),
  preserve full lens customization & prescription metadata, merge guest carts + drafts + promos
  automatically during `/api/auth/register` and `/api/auth/login`, merge explicit guest
  wishlist IDs on register/login, and rotate `lumen_guest_scope` on `/api/auth/logout`.
- Validation/security: `.strict()` Zod schemas, quantity 1–10 per configuration, cumulative stock
  enforcement, cross-session scope-hint guards (`403`), ownership isolation (`401`/`403`/`404`),
  CSRF checks, `cartRateLimiter` (`120/min`), zero logging of `checkoutDraft` PII or
  `prescriptionData`.

**Frontend integration**
- Integrated TanStack React Query hooks (`src/hooks/useCart.ts`, `src/hooks/useFavorites.ts`) and
  typed client helpers (`src/lib/api/client.ts`).
- Replaced `localStorage` as the authoritative source across `src/context/StoreContext.tsx`,
  `src/context/AuthContext.tsx`, and `src/components/checkout/CheckoutPageClient.tsx` (debounced
  draft persistence), retired scoped cart/favorites/promo/draft readers/writers in
  `src/lib/storage.ts`, and implemented one-time D6 legacy `localStorage` guest import under
  `zenni_eyewear_cart_wishlist_v3_migrated` while preserving guest default favorite (`prod-1124125`)
  and all existing UI component contracts.

**Dependencies**
- Phase 2 (products), Phase 4 (pricing), Phase 5 (auth + anonymous scope from Phase 1).

**Acceptance criteria**
- [x] Add/merge/update/remove behavior matches `applyAddToCartState` and
      `applyUpdateCartQtyState` exactly (parity tests).
- [x] Server rejects out-of-stock/inactive/over-quantity mutations with the documented reasons.
- [x] Guest cart persists under anonymous scope; on login it merges into the user cart without
      duplicating lines or losing customization.
- [x] Cross-session cart/favorites/draft access → 403/404.
- [x] Checkout draft round-trips and is never logged.
- [x] Favorites persisted per user; guest default favorite behavior preserved via `sourceId`.
- [x] Cart TTL expiry only applies to guest carts.
- [x] `bun run typecheck` clean; all tests green.

**Testing requirements**
- Unit: cart add/merge/update/remove parity; stock boundaries; `configKey` identity; guest TTL.
- Integration: guest→user merge; draft round-trip; favorites toggle; cart clear.
- Security: table-driven cross-session 403/404; PII draft not present in logs/errors; prescription
  data integrity.

**Status:** ✅ DONE

**Completion notes**
- **Implemented files:**
  - `src/types/eyewear.ts`, `src/lib/api/dto/cart.ts`, `src/lib/cartShared.ts`
  - `src/lib/api/cartService.ts`, `src/lib/db/cartStore.ts`, `src/lib/db/wishlistStore.ts`
  - `src/lib/api/rateLimit.ts`, `src/lib/api/cartRoutes.ts`, `src/lib/api/wishlistRoutes.ts`
  - `src/lib/api/guards.ts`, `src/lib/api/authSchema.ts`, `src/lib/api/authRoutes.ts`, `src/lib/api/client.ts`
  - `src/app/api/cart/route.ts`, `src/app/api/cart/items/route.ts`, `src/app/api/cart/items/[lineId]/route.ts`,
    `src/app/api/cart/promo/route.ts`, `src/app/api/cart/merge/route.ts`, `src/app/api/checkout/draft/route.ts`,
    `src/app/api/favorites/route.ts`, `src/app/api/favorites/[productId]/route.ts`, `src/app/api/favorites/merge/route.ts`
  - `src/hooks/useCart.ts`, `src/hooks/useFavorites.ts`, `src/lib/storage.ts`
  - `src/context/AuthContext.tsx`, `src/context/StoreContext.tsx`, `src/components/checkout/CheckoutPageClient.tsx`
- **Tests:** `tests/cart-service.test.ts` and `tests/cart-wishlist-routes.test.ts` — full suite
  **201 pass / 0 fail across 22 files** (`bun test`), `bun run typecheck` clean, and
  `NODE_ENV=production bun run build` succeeded cleanly across all 49 routes.
- **Live MongoDB Atlas & production server check:** Verified guest cart + customizer RX + promo +
  checkout draft persistence under `lumen_guest_scope` with guest-only TTL, register/login merge
  removing TTL and merging matching lines without duplicates, server unit-price enforcement,
  cross-device wishlist & cart sync, `401`/`403`/`404` customer isolation, and logout scope rotation,
  followed by complete cleanup back to seeded baseline (`14 products`, `0 users`, `0 carts`, `0 sessions`, `0 orders`).

---

### Implementation Order 7 — Phase 7: Checkout and Orders ✅ DONE

**Objective**
Make order placement atomic and server-owned: server-generated order numbers, server-recomputed
pricing, atomic stock deduction, ownership-scoped order reads.

**Scope**
- Order placement endpoint with transactional/atomic stock deduction and idempotency replay guard.
- Customer order history, order detail, and last-order/confirmation reads.
- Guest orders supported (`userId: null` + `guestSessionId` scope).

**Backend work**
- Models & DTOs: `OrderModel` (`guestSessionId`, `ownerScopeKey`, partial unique `idempotencyKey`,
  `requestFingerprint`, `statusHistory`), `toOrderDto` (`paymentStatus`, `statusHistory`).
- New API routes: `POST /api/orders`, `GET /api/orders`, `GET /api/orders/[orderNumber]`,
  `GET /api/orders/last`.
- Services: `placeOrderSchema` (`.strict()` rejecting client pricing/discount/PAN/CVV),
  `computeOrderSnapshot`, `mongoOrderStore` (sorted conditional `ProductModel.findOneAndUpdate`
  stock deduction + capped promo `usageCount` increment + full compensating rollback on failure
  or concurrent idempotency collision + post-commit `CartModel` clear).
- Validation/security: server-generated unique `orderNumber` (`ZN-XXXXXX`), D10 `'pending'`
  payment status default, owner-only prescription & order reads (`401`/`403`/`404`), CSRF
  origin guard, rate limiting (`ORDER_CREATE_RULE`).

**Frontend integration**
- `src/lib/orderShared.ts`, `src/lib/api/client.ts`, `src/hooks/useOrders.ts`,
  `src/context/AuthContext.tsx`, `src/context/StoreContext.tsx`.
- `src/components/checkout/CheckoutPageClient.tsx`,
  `src/app/(storefront)/order-confirmation/page.tsx`,
  `src/components/checkout/OrderConfirmationPageClient.tsx`,
  `src/components/account/AccountOrdersClient.tsx`,
  `src/components/account/AccountOrderDetailClient.tsx`,
  `src/components/account/AccountDashboardClient.tsx`.
- `src/lib/storage.ts` (`retireLegacyOrderStorageOnce` discards legacy demo browser order keys
  per D6 without importing them).

**Dependencies**
- Phases 2, 4, 5, 6.

**Acceptance criteria**
- [x] Order creation is atomic: stock decremented exactly once per order, even under concurrent
      requests.
- [x] Order number generated server-side, unique, collision-free.
- [x] Stored totals equal preview totals; promo applied then cleared; cart cleared atomically.
- [x] `placedAt` stored as ISO, returned/displayed in the existing format.
- [x] Status stored per canonical enum (D2) with correct display labels and `statusHistory`.
- [x] Guest and user orders each readable only by their owner; cross-user access → 403/404.
- [x] No PAN/CVV anywhere in stored documents or responses; D10 `'pending'` payment state shown honestly.
- [x] Local order history (`zenni_eyewear_order_history_v1`) no longer written; local demo orders
      discarded per D6 (not imported).
- [x] `bun run typecheck` clean; all tests green.

**Testing requirements**
- Unit: DTO parity with `CompletedOrder`; stock aggregation; strict PAN/CVV & price rejection;
  status defaulting; D6 legacy key retirement (`tests/order-service.test.ts`).
- Integration: happy path; over-stock rejection; concurrent order race (two buyers, one unit);
  idempotency replay on sequential & concurrent duplicate submissions; promo apply/clear; cart clear;
  guest vs user ownership (`tests/order-routes.test.ts`).
- Security: cross-user `401`/`403`/`404` table; no PAN/CVV in stored doc; PII/prescription read restriction.

**Status:** ✅ DONE

**Completion notes**
- **Tests:** `tests/order-service.test.ts` and `tests/order-routes.test.ts` — full suite
  **215 pass / 0 fail across 24 files** (`bun test`), `bun run typecheck` clean, and
  `NODE_ENV=production bun run build` succeeded cleanly across all 52 routes.
- **Live MongoDB Atlas & production server check:** Verified concurrent idempotent same-key
  replay (`[201, 200]`, stock decremented once), cross-customer order access blocked (`403`),
  live `stock = 1` concurrent race between two accounts (`[201, 409]`, final stock `0`), and
  price-spoofing rejection (`400`), followed by full database cleanup back to seeded baseline
  (`14 products` with restored stock, `0 users`, `0 carts`, `0 sessions`, `0 orders`).

---

### Implementation Order 8 — Phase 8: Payments and Order Lifecycle ⬜ NOT STARTED

**Objective**
Add an explicitly simulated payment step and a server-enforced order status state machine, structured
so a real provider can be integrated later (D10).

**Scope**
- Payment intent/confirmation seam with demo behavior only.
- Status transitions (admin-driven, state machine enforced server-side).
- Optional webhook-shaped stub, signature-verified, for future provider use.
- Confirmation-page status polling.

**Backend work**
- Models: reuse `Order.paymentSummary` (`method`, `status` `pending/paid/failed/refunded`,
  `transactionRef`). No payment-intent model unless a real gateway lands (deferred with D10).
- New API routes: `POST /api/payments/intent`, `POST /api/orders/:orderNumber/pay`,
  `PATCH /api/orders/:orderNumber/status` (admin; shared with Phase 9),
  `GET /api/orders/:orderNumber/status`, optional `POST /api/webhooks/payments` (stub).
- Services: status transition matrix (`Confirmed → Processing Optical Lab → Shipped → Delivered`,
  `→ Cancelled` terminal, no revival); amount verification against preview before marking paid;
  idempotency on pay/order-create; webhook signature verification stub.
- Validation/security: **no PAN/CVV server-side ever** — token/reference only; transition matrix
  enforced; idempotency keys; audit actor recorded on status changes (full audit log in Phase 9).

**Frontend integration**
- `CheckoutPageClient.tsx` (`PAYMENT_TABS`, demo card fill, client-side card formatting stays UX
  only), `OrderConfirmationPageClient.tsx` (status polling), `AdminOrdersClient.tsx` (status
  selects), `adminAnalytics.ts` status label mapping (D2).

**Dependencies**
- Phase 7 (orders). Admin status UI also needs Phase 9.

**Acceptance criteria**
- [ ] Payment step marks `paymentSummary.status` correctly through the demo flow; no card data
      stored beyond `cardLast4`/`cardBrand`.
- [ ] All legal transitions succeed; every illegal transition rejected with a documented error.
- [ ] Order amount mismatch between preview and payment rejected.
- [ ] Idempotent order creation and payment (retry-safe).
- [ ] Webhook stub rejects unsigned payloads.
- [ ] Confirmation page reflects live status from the server.
- [ ] Payments are clearly simulated end-to-end (no gateway claims).
- [ ] `bun run typecheck` clean; all tests green.

**Testing requirements**
- Unit: transition matrix (legal + illegal tables); amount verification; idempotency replay.
- Integration: pay happy path; refunded path; concurrent status updates; webhook signature
  accept/reject.
- Security: no PAN/CVV accepted or persisted (request-body rejection test); unauthenticated status
  change → 401/403.

**Status:** ⬜ NOT STARTED

**Completion notes**
- Not started. Blocked by Phase 7.

---

### Implementation Order 9 — Phase 9: Admin Dashboard ⬜ NOT STARTED

**Objective**
Replace the forgeable localStorage admin session with real server-side admin authentication and
role checks, back admin CRUD with APIs, and serve truthful analytics.

**Scope**
- Admin login/logout/session.
- Product CRUD + status toggle + restock.
- Order list (filters, pagination) and detail.
- Analytics summary (KPIs, period-bucketed revenue, status breakdown, best sellers, low stock) and
  customer directory.
- Audit logging for admin mutations.

**Backend work**
- Models: `User.role = 'admin'` for admin identity; reuse `Product`, `Order`; **new `AuditLog`**.
- New API routes: `POST /api/admin/auth/login`, `POST /api/admin/auth/logout`,
  `GET /api/admin/auth/session`; `GET/POST/PATCH/DELETE /api/admin/products`,
  `PATCH /api/admin/products/:id/status`, `POST /api/admin/products/:id/restock`;
  `GET /api/admin/orders` (`q`, `status`, `from`, `to`, `page`, `limit`),
  `GET /api/admin/orders/:orderNumber`; `GET /api/admin/analytics/summary?period=7d|30d|90d`,
  `GET /api/admin/customers`; optional `GET /api/admin/audit-log`.
- Services: server-side port of analytics (`computeOrderStatusBreakdown`,
  `computeBestSellingProducts`, `computeCustomerDirectory` reusable; **revenue series rebuilt
  server-side with true period bucketing — drop `BASELINE_*` overlay**).
- Validation/security: **every handler re-checks admin role server-side** (middleware is not
  authorization); duplicate `ProductEditorModal` validation rules server-side (slug/sku uniqueness,
  `price > 0`, `originalPrice > price`, `stock ≥ 0`, ≥ 1 category tag, safe image URL); bounded
  integer restock `delta`; soft-delete consideration (orders embed product snapshots); admin login
  rate limit + lockout; **audit records** (actor, timestamp, before/after) on all mutations;
  paginate order list (PII volume); delete the `demoAdminSignInPreset` zero-credential bypass.

**Frontend integration**
- `AdminLoginClient.tsx` (remove preset bypass), `AdminGuardLayout.tsx`, `AdminContext.tsx`,
  `AdminDashboardClient.tsx`, `AdminOrdersClient.tsx`, `AdminProductsClient.tsx`,
  `ProductEditorModal.tsx`, `src/lib/adminAuth.ts` retired, `adminAnalytics.ts` (drop baselines),
  `src/context/StoreContext.tsx` admin mutations (`saveAdminProduct`, `deleteAdminProduct`,
  `toggleAdminProductStatus`, `quickRestockProduct`, `updateOrderStatus`) → API,
  `src/lib/storage.ts` `admin_products_v1` + `demo_admin_v1` retired.

**Dependencies**
- Phase 5 (auth/roles), Phase 2 (products), Phase 7 (orders), Phase 8 (status transitions).
  Product CRUD can begin earlier in parallel with Phase 7 if approved; completion still requires
  the rest.

**Acceptance criteria**
- [ ] Admin login requires real verified credentials; preset/any-email bypass removed from code.
- [ ] Every `/api/admin/*` route rejects non-admin sessions (table-driven 401/403 test passes).
- [ ] Product create/update/delete/status/restock persist to DB with server-side validation
      parity with the modal rules; duplicate slug/sku → 409.
- [ ] Order list supports the three filters server-side with pagination; detail returns full
      snapshot data.
- [ ] Analytics reflect real period totals (no hardcoded baselines) and match unit expectations.
- [ ] Audit records written for every admin mutation with actor and before/after.
- [ ] Admin session no longer stored in `localStorage`.
- [ ] Per-browser admin catalog key (`admin_products_v1`) retired; DB is single source of truth
      (local edits discarded per D6).
- [ ] `bun run typecheck` clean; all tests green.

**Testing requirements**
- Unit: product validation parity table with modal rules; analytics bucketing correctness;
  audit record content.
- Integration: admin login/session/logout; every admin route × non-admin session (table-driven);
  slug/sku duplicate 409; restock bounds; status transitions via admin route.
- Security: no admin endpoint reachable without server-verified role; PII/prescription visible only
  to authorized admin; rate-limited admin login; audit completeness.

**Status:** ⬜ NOT STARTED

**Completion notes**
- Not started. Blocked by Phases 2, 5, 7, 8.

---

## 5. Progress Tracking Rules

1. All phases start as **NOT STARTED**.
2. Change a phase to **IN PROGRESS** when implementation begins.
3. Change a phase to **BLOCKED** and explain why when something prevents progress.
4. Mark a phase **DONE** only when implementation is complete, all acceptance criteria are
   satisfied, and relevant tests have passed.
5. Record actual test results and verification details in that phase's Completion notes.
6. Partially implemented phases remain **IN PROGRESS**.
7. If a previously completed phase needs changes, revert its status and update its completion notes
   honestly.
8. Never mark a phase complete based only on documentation or code inspection.
9. Update this tracker at the end of every implementation phase.
10. Keep the approved implementation order unchanged unless explicitly approved otherwise.
11. Update section 1 (progress summary, current/next phase) in the same edit as any status change.
12. Do not document already-verified existing foundation work (section 2) as pending.

---

## 6. Change Log

| Date | Change | Phases affected |
| --- | --- | --- |
| 2026-12-16 | Tracker created from the approved roadmap. All nine phases set to NOT STARTED. No implementation performed. | All |
| 2026-12-16 | Phase 1 implemented and verified: DTO mappers, API envelope/validation/pagination/CSRF conventions, session infrastructure (Session model, opaque cookies, `withSession`/`requireAdmin`), `GET /api/auth/session` stub, typed frontend API client, `Product.sourceId` + unique partial index, migration script authored (not run), 57 new tests (106 total pass, typecheck + build clean). Phase 1 → DONE; no commit; no DB writes. | Phase 1 |
| 2026-12-17 | Phase 2 implemented and verified: catalog query rules (schemas + filter/sort/related-scoring builders ported from client logic), shared `mongoCatalog` data layer (D11), four read-only API routes (`/api/products`, `/api/products/[slug]`, `/api/products/[slug]/related`, `/api/collections/[slug]/products`), extracted client filters for parity testing, storefront hydration from the API with loading/error states (no static fallback), server-rendered PDP/collection pages, storefront error boundary, 31 new tests (137 total pass, typecheck + build clean). Phase 2 → DONE; no commit; no DB writes, no seeds/migrations/index changes. | Phase 2 |
| 2026-12-17 | Phase 2 verification audit (read-only): `mongoSessionStore` now `await connectToDatabase()` in `create`/`find`/`revoke` with a connection-initialization test (138 total pass, typecheck + build clean); four catalog GET routes verified against live Atlas; browser audit of homepage/listings/collections/PDP/search/filters/pagination (only console error: missing `favicon.ico`); 100-product hydration limit, regex search, and in-memory stock reviewed and documented (no code change); live-DB gap recorded — 0 of 14 products carry `sourceId`; the approved Phase 1 migration was pending approval at audit time (applied and verified the same day — next row). No commit; no seeds/migrations/index changes/DB writes. | Phase 1, Phase 2 |
| 2026-12-17 | `sourceId` backfill applied after explicit approval: dry-run reviewed first (14 entries, all `set`, 0 unmatched/conflicts/duplicates), then `bun run src/lib/db/migrateProductSourceIds.ts --apply` wrote 14 records. Verified: 14/14 docs carry the approved legacy ids (14 unique, 0 null), 8 indexes unchanged, non-`sourceId` fields byte-identical, no seed/other migration run. `bun test` 138 pass / 0 fail, typecheck clean, build clean; live API smoke check returns all legacy ids and `favoritesOnly=true&ids=prod-1124125` → 1 item. Phase 1 deviation 6 and Phase 2 acceptance "`id` via `sourceId`" now hold against live data. No commit; no push. | Phase 1, Phase 2 |
| 2026-12-17 | Phase 5 implemented and verified: scrypt password hashing (D9 10-char min), sliding-window + lockout rate limiting, strict Zod schemas, `mongoUserStore` + single-default address invariants, 11 auth & account route handlers (`/api/auth/register`, `/login`, `/logout`, `/session`, `/api/account/summary`, `/profile`, `/settings`, `/password`, `/api/addresses`, `/addresses/[id]`, `/addresses/[id]/default`), real `AuthContext` hydration and async frontend flows (`SignIn`, `CreateAccount`, honest D8 deferred `ForgotPassword`, `Account*`, `StorefrontShell`), retired `src/lib/demoAuth.ts` and `localStorage` demo account helpers. 20 new tests added (`bun test` → 158 pass / 0 fail across 16 files), typecheck clean, `NODE_ENV=production bun run build` clean, live Atlas smoke check verified and cleaned up. Phase 5 → DONE; stopped before Phase 4/6 awaiting user review; no commit; no push. | Phase 5 |
| 2026-12-17 | Phase 4 implemented and verified: `src/lib/api/promoPricing.ts` + `src/lib/db/promoStore.ts` + `src/lib/promoShared.ts` + `src/lib/api/promoRoutes.ts`, 3 routes (`POST /api/promo/validate`, `POST /api/orders/preview`, `GET /api/shipping-methods`) enforcing DB promo windows/status/`minSubtotal`/`maxRedemptions`/`firstOrderOnly` via session `userId`, strict server-authoritative pricing (direct/quick-view/customizer) ignoring client unit prices/totals, and live DB stock validation; integrated `CartDrawer`, `CheckoutOrderSummary`, `CheckoutPageClient`, `StoreContext`, `LensCustomizerFlow`, and `src/lib/api/client.ts`. 13 new tests added (`bun test` → 171 pass / 0 fail across 18 files), typecheck clean, `NODE_ENV=production bun run build` clean, live Atlas read-only smoke check verified. Phase 4 → DONE; stopped before Phase 3/6 awaiting review; no commit; no push. | Phase 4 |
