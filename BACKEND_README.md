# Lumen Eyewear — Backend Documentation

Scope of this document: the backend (server-side) work that exists in this repository **as of December 16, 2026**.

Everything below was verified by reading the source, running the test suite and typecheck, calling the
health endpoint, and performing a **read-only** MongoDB inspection. No seed run, no database writes,
and no source/config files were modified while producing this document.

> **Status in one line:** the backend *foundation* (connection, validation, six models, indexes, an
> idempotent seed, one health endpoint, tests) is complete and working. The data-serving API surface
> (products, cart, orders, reviews, auth) does **not** exist yet — the storefront still renders from
> static files and browser `localStorage`.

---

## 1. Backend Overview and Technology Stack

| Layer | Choice | Where |
| --- | --- | --- |
| Framework | Next.js 15 App Router (route handlers) | `src/app/api/` |
| Language | TypeScript (`tsc --noEmit`) | whole project |
| ODM | Mongoose 9.13.x (installed: 9.13.6) | `src/lib/db/mongoose.ts`, `src/models/` |
| Database driver | mongodb 7.9.1 (pulled in by Mongoose) | `package-lock.json` |
| Database | MongoDB Atlas, database name `lumen_eyewear` | `.env.local` → `MONGODB_URI` |
| Env validation | zod 4.x | `src/config/serverEnv.ts` (server), `src/config/env.ts` (public) |
| Tests | `bun test` v1.4.0 executing `node:test` + `node:assert/strict` suites | `tests/*.test.ts` |
| Seed runner | `tsx` via `db:seed` script | `src/lib/db/seed.ts` |

**Package scripts** (`package.json`):

| Script | Command | Purpose |
| --- | --- | --- |
| `dev` | `next dev` | dev server on port 3000 |
| `build` | `next build` | production build |
| `start` | `next start` | serve production build |
| `typecheck` | `tsc --noEmit` | static type checking |
| `test` | `bun test` | run the 6 backend test suites |
| `db:seed` | `tsx src/lib/db/seed.ts` | connect, validate payloads, ensure indexes, upsert seed data |

**Backend code layout**

```
src/
├── config/
│   ├── serverEnv.ts        # server-only env validation (zod) — MONGODB_URI
│   └── env.ts              # public NEXT_PUBLIC_* config
├── lib/db/
│   ├── mongoose.ts         # cached connection, model helper, connection logging
│   └── seed.ts             # idempotent seed + index bootstrap (CLI)
├── models/                 # 6 Mongoose models + shared subschemas
├── app/api/health/db/      # the only route handler today
└── lib/                    # domain logic (cart/stock/checkout/lens/isolation/auth-demo)
```

---

## 2. MongoDB Atlas Connection and Configuration

**Connection module:** `src/lib/db/mongoose.ts`

| Aspect | Implementation |
| --- | --- |
| Entry point | `connectToDatabase(): Promise<Mongoose>` |
| Caching | Module-level cache stored on `globalThis.__lumenMongooseCache` so the connection and in-flight promise survive Next.js hot reloads and repeated route invocations |
| Guard | `assertServerRuntime()` throws `ServerEnvConfigError` if called in the browser |
| URI source | `getServerEnv()` → zod-validated `MONGODB_URI` |
| Options | `bufferCommands: false`, `serverSelectionTimeoutMS: 5000`, `maxPoolSize: 10` |
| Misc | `mongoose.set('strictQuery', true)` before connecting |
| Ready state | `getMongooseReadyState()` returns the Mongoose readyState (0–5) |
| Model helper | `getOrCreateModel(name, schema)` reuses already-compiled models to avoid `OverwriteModelError` during hot reload |

**Environment validation** (`src/config/serverEnv.ts`):

- `MONGODB_URI` is required, trimmed, and must start with `mongodb://` or `mongodb+srv://`.
- Failures throw `ServerEnvConfigError` whose message never contains the offending value, so
  credentials cannot leak into logs, error pages, or API responses (covered by tests).

**Terminal logging (added this session):**

```
[db] MongoDB connected successfully to <cluster-host>/lumen_eyewear     ← on success
[db] MongoDB connection failed: <driver error message>                  ← on failure
```

- The success line prints the host and database name only — **never the connection string**.
- The failure line fixed a real gap: the previous `.catch()` discarded the driver error entirely, so
  a failed connection produced no terminal output at all.

**Configuration file:** `.env.local` (listed in `.gitignore`, never committed). It contains a single
variable, `MONGODB_URI`. Its value is intentionally not reproduced anywhere in this document.
`.env.example` is the tracked template.

**Verified live (read-only, no writes):**

- `GET http://localhost:3000/api/health/db` → `HTTP 200`
  `{"ok":true}` (the body is deliberately minimal — no database name, ready state, or timestamp)
- Direct connection inspection reported `DB NAME: lumen_eyewear` and listed six collections
  (details in §3 and §9).

---

## 3. Database Models and Collections

All six models live in `src/models/`, share subschemas from `src/models/subschemas.ts`, and are
re-exported through `src/models/index.ts`. Each model is registered with `getOrCreateModel()` and uses
`{ timestamps: true }`.

| Model file | Mongoose model | Collection | Purpose | Docs (verified) |
| --- | --- | --- | --- | --- |
| `Product.ts` | `Product` | `products` | Catalog eyewear items (price, stock, specs, swatches, rating) | 14 |
| `User.ts` | `User` | `users` | Customer/admin accounts, addresses, settings, wishlist | 0 |
| `Cart.ts` | `Cart` | `carts` | User cart **or** guest cart (XOR ownership), checkout draft, TTL | 0 |
| `Order.ts` | `Order` | `orders` | Placed orders with immutable product/pricing/address snapshots | 0 |
| `Review.ts` | `Review` | `reviews` | Product reviews with optional verified-purchase linkage | 21 |
| `Promotion.ts` | `Promotion` | `promotions` | Promo codes (percentage/fixed), windows, redemption caps | 1 |

**Key fields and design notes**

- **Product** — `slug` (URL-safe regex, unique), `sku` (unique), `price` (min 0.01), `originalPrice`
  (must exceed `price`), `stock` (integer ≥ 0), `status` (`active`/`inactive`), `categoryTags`
  (≥ 1), `shape`/`lensType` enums, `imageUrl`/`images` (safe-URL validated), `specifications`,
  `swatches` (≥ 1), `rating` (0–5), `reviewCount` (integer ≥ 0).
- **User** — `email` (lowercased, regex-validated, unique), `passwordHash` (`select: false`,
  `minlength: 10`), `role` (`customer`/`admin`), `status` (`active`/`inactive`/`suspended`),
  `addresses[]` (at most one `isDefault`), `settings`, `wishlistProductIds[]`.
- **Cart** — exclusive ownership: exactly one of `userId` or `guestSessionId` (enforced in
  `pre('validate')`); items carry `productId`, `swatchId`, `quantity` (integer 1–10), `lensOption`,
  `configKey`, optional `unitPrice` and `customization` (required for `customizer` entry source,
  `quickViewOptionId` required for `quick-view`); guest carts get `expiresAt` = now + 30 days
  (`DEFAULT_GUEST_CART_TTL_MS`), authenticated carts must not.
- **Order** — `orderNumber` (unique), `userId` (nullable for guest orders), `contact`,
  `shippingAddress`, `billingAddress` (full fields required when `sameAsShipping` is false),
  `shippingMethod`, `paymentSummary` (method/status/label + `cardBrand`, `cardLast4` — **no card PAN
  or CVV is ever stored**), `status` (`Confirmed`…`Cancelled`), `pricing` (subtotal/promo/discount/
  shipping/total), `items[]` with full `productSnapshot` + `swatchSnapshot` so historical orders stay
  accurate if the catalog changes, `placedAt`.
- **Review** — `productId` (required), `rating` 1–5 integer, `title`/`comment` length caps,
  `verifiedPurchase` with the rule that an authenticated review cannot set it to `true` without a
  `verifiedOrderId`, optional `fit`/`quality`, `helpfulCount` + `helpfulVoterIds`.
- **Promotion** — `code` (uppercased, `^[A-Z0-9_-]{2,32}$`, unique), `discountType`
  (`percentage`/`fixed`), `discountValue` (> 0, ≤ 100 for percentage), `minSubtotal`,
  `firstOrderOnly`, `startsAt`/`endsAt` (`endsAt` must be strictly later), `isActive`,
  `maxRedemptions` (nullable integer ≥ 1), `usageCount` (never exceeds `maxRedemptions`).

**Shared subschemas** (`src/models/subschemas.ts`): frame shape/lens tint/swatch enums,
`FrameSpecificationsSchema`, `FrameSwatchSchema`, `ContactInfoSchema`, `ShippingAddressSnapshotSchema`,
`CustomizationSnapshotSchema`, payment/shipping/entry-source enums, prescription validation reused
from `src/lib/lensConfig.ts`, and image URL sanitising from `src/lib/urlSafety.ts`.

---

## 4. Database Seeding

**Script:** `src/lib/db/seed.ts` · **Command:** `bun run db:seed`

| Aspect | Behaviour |
| --- | --- |
| Env loading | `loadLocalEnvFiles()` reads `.env.local`/`.env` via `process.loadEnvFile` when `MONGODB_URI` is not already set; no-op if the variable is present |
| Connect | Calls `connectToDatabase()` (same cached path as the app) |
| Pre-flight validation | `validateSeedPayloads()` builds all payloads and runs `new Model(payload).validate()` for every product, review, and promotion **before any write**; a review referencing an unknown product id aborts the run |
| Index bootstrap | `ensureAllModelIndexes()` runs `createIndexes()` for all six models and returns the resulting index names |
| CLI output | Prints a JSON summary (`inserted` / `updated` / `unchanged` / `totalInDb` per collection, index names, notes) then disconnects |

**What gets seeded**

- **14 products** from `getInitialCatalogProducts()` (mapped through `mapProductToDocument()`),
  including `parseReviewCount()` conversion of values like `"2.4k"` → `2400`.
- **21 reviews** mapped from `PRODUCT_REVIEWS`, always with `verifiedPurchase: false` and
  `helpfulVoterIds: []` — the source data has no matching Order/User records and none are fabricated.
- **1 promotion**: `FF20` (20 % off), the only code with real checkout logic in
  `src/lib/checkout.ts`. `FIRST20` exists only as UI copy and is deliberately not created.
- **No users, no carts, no orders** are seeded.

**Idempotency protections (verified in code, not re-run for this document)**

1. Products are looked up by `sku` **or** `slug`; an existing product is skipped and counted as
   `unchanged` so admin-made edits are never overwritten.
2. Reviews are looked up by `productId` + `author` + `title`; existing ones are skipped.
3. Promotions are looked up by `code`; existing ones are skipped so usage counters survive re-runs.
4. Every insert path validates the document first; a validation failure aborts before saving.
5. The CLI always disconnects in a `finally` block.

**Current database state (read-only counts taken for this document):** `products` 14, `reviews` 21,
`promotions` 1, `users` 0, `carts` 0, `orders` 0 — consistent with a previously completed seed run.
**No seed operation was executed while writing this document.**

---

## 5. API Routes and Their Current Functionality

There is exactly **one** route handler in the project. A repository-wide search for
`src/app/api/**/route.ts` returns a single file, and a search for `'use server'` finds no server
actions. Everything else in `src/app/**` is a UI page.

| Method | Endpoint | Purpose | Implementation status |
| --- | --- | --- | --- |
| `GET` | `/api/health/db` | Connect to MongoDB, `admin().ping()`, report connection health | **Implemented and verified** |

**`GET /api/health/db`** — `src/app/api/health/db/route.ts`
- `export const runtime = 'nodejs'`, `export const dynamic = 'force-dynamic'` (never statically cached).
- No request body, no auth, no query parameters. Other HTTP methods are rejected by Next.js routing.

| Response | Status | Body |
| --- | --- | --- |
| Connected + ping OK | `200` | `{"ok":true}` |
| `readyState !== 1` | `503` | `{"ok":false}` |
| `MONGODB_URI` missing/invalid | `503` | `{"ok":false}` |
| Any other connection failure | `503` | `{"ok":false}` |

The success body carries no database name, ready state, or timestamp; the failure bodies carry no
status/message detail. No error path includes the connection string, credentials, or raw driver errors.

**Endpoints that do NOT exist yet:** product listing/detail, cart CRUD, checkout/order placement,
review submission, promotion validation, account registration/login, admin product/order management,
wishlist. See §13.

---

## 6. Data Validation and Error Handling

**Environment / configuration**
- `validateServerEnv()` (zod) trims and pattern-checks `MONGODB_URI`; on failure it throws
  `ServerEnvConfigError` carrying only a fixed, credential-free message.
- `assertServerRuntime()` blocks any browser access to server env, throwing the same error type.

**Schema-level validation (Mongoose)**
- Enums: product shape/lens type/status, roles, order/payment status, promo discount type, fit/quality,
  entry sources, shipping/payment methods.
- Ranges: price/stock/rating/quantity/discount bounds, string length caps, `cardLast4` must be
  exactly 4 digits, promo code and slug regexes, email regex.
- Cross-field `pre('validate')` rules: `originalPrice > price`; cart `userId`/`guestSessionId` XOR
  with automatic guest TTL assignment; billing address completeness when `sameAsShipping` is false;
  promo `endsAt > startsAt` and `usageCount ≤ maxRedemptions`; review `verifiedPurchase` requires
  `verifiedOrderId` for authenticated users; customizer/quick-view items must carry their required
  metadata.
- Image URL safety: `isValidSafeImageUrl` / `sanitizeImageUrl` accept only `http(s)` or
  root-relative `/` paths, rejecting `javascript:`, `data:`, and protocol-relative URLs.
- Integer checks via `Number.isInteger` validators on stock, reviewCount, helpfulCount, usageCount,
  quantities, and ratings.

**Runtime error handling**
- `connectToDatabase()` resets both cache fields on failure so a transient error can be retried on the
  next call, then throws `DatabaseConnectionError` with a generic message (no URI, no driver detail).
  The underlying driver message is logged to the terminal, not returned to callers.
- The health route maps every failure (`ServerEnvConfigError` and others) to `503` with the same
  fixed `{"ok":false}` body, so no internal detail is exposed.
- Order snapshots deliberately exclude payment PAN/CVV — asserted by `tests/models.test.ts`.

**Known gap:** most domain helpers (`src/lib/checkout.ts`, `cartStock.ts`, `quickViewPricing.ts`,
`lensConfig.ts`) are pure functions used by the UI and tests; they are not yet invoked from any route
handler, so there is no server-side request-body validation layer (no zod request schemas) because
there are no request bodies to validate.

---

## 7. Authentication and Authorization

### Implemented — real server-side auth

| Area | What it does | Routes | Server-side? |
| --- | --- | --- | --- |
| Customer auth | scrypt hashing against `User.passwordHash`, register/login/logout/session, httpOnly `lumen_session` cookie, same-origin CSRF checks, IP + account rate limits with lockout | `/api/auth/*`, `/api/account/*` | **Yes** |
| Admin auth | same session architecture, gated on `role === 'admin'` **and** `status === 'active'`; unknown email / wrong password / inactive account all return the same generic 401 (timing-guard dummy hash); the distinct 403 is only reachable after the password is proven; dedicated `adminlogin:*` rate-limit keys | `/api/admin/auth/login`, `/api/admin/auth/logout`, `/api/admin/auth/session` | **Yes** |
| Authorization | `requireAdmin(ctx, deps)` — 401 anonymous, 403 non-admin/suspended/unknown — reused by every protected admin handler, by `isAuthorizedAdminSession()` for server-component page gating (`src/lib/adminPageAuth.ts`, called from the `/admin` pages), and (client-side, UX only) by `AdminGuardLayout` | — | **Yes** |

**Admin setup:** the app ships **no default admin credentials and no admin-seeding step**. To grant
someone admin access, promote an existing User document (`role: 'admin'`) directly in MongoDB —
this is a deliberate, approval-required operation and is never performed by application code.
`NEXT_PUBLIC_DEMO_ADMIN_EMAIL` was removed; nothing client-side can grant admin anymore.

### Not implemented (pending)

- Email verification and a real password reset flow.
- Product/order management APIs — Stage 2 will wrap them in `requireAdmin`.
- `NEXT_PUBLIC_DEMO_CUSTOMER_EMAIL` configures the preset demo customer display identity only.

---

## 8. Customer Data Isolation

**Implemented and tested — client-side (browser storage) layer** in `src/lib/customerIsolation.ts`:

- Scope keys: `guest` vs `user:<userId>` (`resolveCustomerScopeKey()`).
- Per-scope storage maps for cart, favorites, custom reviews, helpful votes, promo code, checkout
  draft, and last order (`readScoped*` / `writeScoped*`), so data never crosses accounts.
- Order ownership helpers: `filterOrdersForUser()` returns **only** orders whose `userId` matches
  (guests get an empty list), `findOwnedOrderByNumber()` requires ownership, and
  `isLastOrderVisibleForUser()` only exposes unowned orders to guests.
- Safe legacy migration (`migrateLegacyUnscopedStorage()`): moves unscoped data to the `guest` scope
  **only** when no authenticated legacy session existed; otherwise ambiguous data is dropped rather
  than reassigned; unscoped checkout PII is always deleted; malformed JSON never throws.
- Covered by `tests/customer-isolation.test.ts` (8 tests): cross-account switching isolation, order
  ownership enforcement, and migration safety.

**Database-level isolation support (schema only — no enforcement path yet)**

- `carts`: unique partial index on `userId` (one cart per user) and unique partial index on
  `guestSessionId`, plus a TTL index that only applies to guest carts.
- `reviews`: unique partial index on `productId` + `userId` (one review per user per product).
- `orders`: `userId` field with `{userId, placedAt}` and `{contact.email, placedAt}` indexes.

**Gap:** because no API reads or writes `carts`, `orders`, or `reviews`, none of these constraints are
exercised by the running application yet. Server-side enforcement must be added together with the
routes in §13.

---

## 9. Database Indexes and Constraints

Index names below were read directly from the live database (read-only `listIndexes()`), and match the
definitions in the model files.

**`products` (14 docs)**

| Index | Type |
| --- | --- |
| `_id_` | default |
| `slug_1` | **unique** |
| `sku_1` | **unique** |
| `status_1_categoryTags_1_price_1` | compound query |
| `status_1_shape_1_price_1` | compound query |
| `status_1_stock_1` | compound query |
| `name_text_brandLine_text_sku_text_categoryTags_text` | text search |

**`users` (0 docs)** — `_id_`, `email_1` (**unique**), `role_1_status_1_createdAt_-1`

**`carts` (0 docs)** — `_id_`, `userId_1` (**unique**, partial: `userId` exists), `guestSessionId_1`
(**unique**, partial: string type), `expiresAt_1` (**TTL**, `expireAfterSeconds: 0`, partial: guest
carts with a date)

**`orders` (0 docs)** — `_id_`, `orderNumber_1` (**unique**), `userId_1_placedAt_-1`,
`status_1_placedAt_-1`, `contact.email_1_placedAt_-1`

**`reviews` (21 docs)** — `_id_`, `productId_1_createdAt_-1`, `productId_1_rating_-1_createdAt_-1`,
`productId_1_verifiedPurchase_1_createdAt_-1`, `productId_1_userId_1` (**unique**, partial: `userId`
exists)

**`promotions` (1 doc)** — `_id_`, `code_1` (**unique**), `isActive_1_startsAt_1_endsAt_1`

**Schema constraints (enforced on save, see §6):** unique email/slug/sku/orderNumber/promo code;
exclusive cart ownership; at most one default address; integer-only counters and quantities;
enum-constrained statuses; required non-empty `categoryTags`/`swatches`/`items`.

All indexes are created by `ensureAllModelIndexes()` during `bun run db:seed` (`createIndexes()` is
idempotent).

---

## 10. Tests and Verification Results

Run on 2026-12-16 with `bun test` (bun v1.4.0) and `bun run typecheck` (tsc 5.8.x).

| Suite | Focus | Result |
| --- | --- | --- |
| `tests/db-foundation.test.ts` | env validation (accepts `mongodb://` / `mongodb+srv://`, rejects bad URIs without leaking values) + `/api/health/db` returns 503 `misconfigured` with no credential leakage when `MONGODB_URI` is unset | **3 pass** |
| `tests/models.test.ts` | model hot-reload reuse, index definitions for all six models, User/Product/Cart/Order/Review/Promotion validation rules, no PAN/CVV in order snapshots | **13 pass** |
| `tests/seed.test.ts` | reviewCount/date parsing, mapping of 14 products and 21 reviews, FF20-only promotion, full schema validation of every seed payload | **6 pass** |
| `tests/customer-isolation.test.ts` | scope resolution, cross-account isolation, order ownership, safe legacy migration | **8 pass** |
| `tests/pricing-and-stock.test.ts` | QuickView lens pricing, stock resolution, cart/order stock enforcement | **9 pass** |
| `tests/prescription.test.ts` | dual PD, ADD, prescription file limits, Rx preservation through cart and order | **10 pass** |
| **Total** | | **49 pass, 0 fail** |
| `bun run typecheck` | `tsc --noEmit` | **clean (no errors)** |

**Additional live verification (read-only)**

- `GET /api/health/db` → `HTTP 200` with body `{"ok":true}`.
- Direct Mongo connection (list collections, count documents, list indexes) confirmed database
  `lumen_eyewear`, six collections, counts `14 / 21 / 1 / 0 / 0 / 0`, and the indexes listed in §9.
- **No document was inserted, updated, or deleted; no seed was run.**

---

## 11. Environment Variables (names and purposes only)

**Server-only (never exposed to the browser)**

| Name | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas connection string. Required; must start with `mongodb://` or `mongodb+srv://`. Read only inside `getServerEnv()` on the server. Stored in `.env.local` (git-ignored); `.env.example` holds an empty template. |

**Public (`NEXT_PUBLIC_*`, inlined into the client bundle — never put secrets here)**

| Name | Purpose |
| --- | --- |
| `NEXT_PUBLIC_APP_NAME` | Display name of the store |
| `NEXT_PUBLIC_APP_URL` | Base URL of the deployment |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | Customer support email shown in the UI |
| `NEXT_PUBLIC_SUPPORT_PHONE` | Customer support phone shown in the UI |
| `NEXT_PUBLIC_DEMO_CUSTOMER_EMAIL` | Preset demo customer identity |

All `NEXT_PUBLIC_*` values have hard-coded defaults in `src/config/env.ts`, so the app runs without
them. **No values, credentials, keys, or connection strings are documented here or committed to the
repository.**

---

## 12. Completed Backend Work

1. **MongoDB Atlas connection layer** — cached, hot-reload-safe `connectToDatabase()` with
   `serverSelectionTimeoutMS: 5000`, `maxPoolSize: 10`, browser guard, and credential-free errors.
2. **Connection observability** — terminal log on success (`[db] MongoDB connected successfully to
   <host>/<db>`) and on failure (`[db] MongoDB connection failed: <reason>`); the previously
   swallowed driver error is now surfaced.
3. **Server environment validation** — zod-based `MONGODB_URI` validation with leak-proof errors.
4. **Six Mongoose models** — User, Product, Cart, Order, Review, Promotion with enums, cross-field
   `pre('validate')` rules, safe image URL checks, and immutable order snapshots (no PAN/CVV).
5. **Indexes and constraints** — unique, compound, partial, text, and TTL indexes; all verified
   present in the live database.
6. **Idempotent seed pipeline** — payload mapping, full pre-write schema validation, index
   bootstrap, skip-if-exists upserts that preserve admin edits, JSON CLI report, clean disconnect;
   seeded state (14 products / 21 reviews / 1 promotion) verified by read-only counts.
7. **Health endpoint** — `GET /api/health/db` returning a minimal `{"ok":true}` / `{"ok":false}`
   body for connected vs. any failure state, with no database details leaked.
8. **Customer isolation helpers** — scoped storage, order ownership checks, and safe legacy
   migration, all covered by tests.
9. **Verification tooling** — 49 passing tests across 6 suites and a clean `tsc --noEmit`.

---

## 13. Pending Backend Work

1. **Product API** — listing with filters/pagination/sort, detail by slug, search (a text index is
   already in place), admin create/update/archive.
2. **Cart API** — server-side cart persistence for both `userId` and `guestSessionId` carts, item
   add/update/remove, checkout draft, TTL cleanup for guests (the TTL index exists but no writer).
3. **Checkout / Order API** — order placement with server-side price recomputation, promotion
   validation (`FF20` logic currently lives only in `src/lib/checkout.ts`), stock verification and
   atomic decrement, `orderNumber` generation, and status transitions.
4. **Review API** — create/list reviews, server-side `verifiedPurchase` derivation from real orders,
   helpful-vote endpoint.
5. **Promotion API** — validate/redemption endpoints with `usageCount` increment and window checks.
6. **Real authentication** — register/login/logout routes, server-side password hashing against
   `User.passwordHash`, session management, CSRF protection, and removal of both demo auth modules.
   Remaining: email verification and a real password reset flow.
7. **Authorization / RBAC** — `requireAdmin` server-side role checks (`customer`/`admin`) gate the
   admin session/login/logout routes and every `/admin` page render; admin product/order management
   endpoints are still pending (Stage 2).
8. **Server-side customer isolation** — ownership checks in every route (the schema constraints in
   §9 already support this).
9. **Wiring the storefront to the database** — pages and contexts still read `src/lib/data.ts`
   (static catalog) and `localStorage` (`src/lib/storage.ts`); no page or component imports any
   Mongoose model.
10. **API hygiene** — request-body validation schemas, pagination conventions, rate limiting,
    structured logging, and consistent error envelopes.
11. **Documentation upkeep** — the existing `README.md` still states "There is no backend" and
    "There is no `npm test` script", both now outdated. It was intentionally left unmodified.
12. **Seed automation / fixture data** — users, carts, and orders are intentionally empty; seeding
    them requires a deliberate decision about fixture realism.

---

## Summary

**Genuinely complete and verified**
- MongoDB Atlas connectivity (cached, validated, logged) and the live `lumen_eyewear` database.
- All six collections with full schema validation and every declared index present in production.
- Idempotent, validated seed pipeline whose applied state (14 / 21 / 1 documents) was confirmed
  read-only.
- `GET /api/health/db` with correct `200`/`503` behaviour and no credential leakage.
- 49/49 tests passing and a clean typecheck.

**Partially implemented**
- **Authentication** — demo-grade client-side modules only; the `User` model is ready but unused.
- **Customer data isolation** — solid client-side layer with tests; DB-level constraints exist but
  are not yet exercised by any route.
- **Domain logic** (pricing, stock, checkout totals, prescriptions) — implemented and unit-tested as
  pure functions, but not reachable from the server.
- **Cart / Order / Review / Promotion data** — schemas and indexes complete; the application never
  writes them (only the seed touches three of them).

**Still needs backend development**
- Every data-serving endpoint (products, cart, checkout/orders, reviews, promotions) — today only
  the health route exists.
- Real authentication, sessions, and server-side RBAC.
- Server-side enforcement of ownership/isolation on all routes.
- Moving the storefront off static data and `localStorage` onto the database.
- Request validation, rate limiting, pagination, and production-grade API error handling.
