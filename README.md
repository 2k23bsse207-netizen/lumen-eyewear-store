# Lumen Eyewear

A demo eyewear e-commerce storefront built with **Next.js 15 (App Router)**, **React 19**,
**TypeScript** and **Tailwind CSS v4**.

> **Demo application.** There is no backend. Products, cart, orders, reviews and both the
> customer/admin sessions are stored in browser `localStorage`. Payments, email and shipping
> are simulated — see [Demo limitations](#demo-limitations). Nothing here is production-ready.

## Technology stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 15 (App Router, `src/app/`) |
| UI library | React 19 (`react` / `react-dom` 19.0.1) |
| Language | TypeScript 5.8 (`tsc --noEmit`) |
| Styling | Tailwind CSS v4 via `@tailwindcss/postcss` |
| Icons | lucide-react |
| Tooling | npm, `package-lock.json`, `next.config.ts`, `postcss.config.mjs` |

## Requirements

- Node.js >= 20.11 (tested on v22.21.0)
- npm >= 10 (tested on 10.9.4)

## Getting started

```bash
npm ci          # install dependencies from package-lock.json
npm run dev     # development server on http://localhost:3000
```

Production:

```bash
npm run typecheck   # tsc --noEmit
npm run build       # next build
npm start           # next start
npm audit           # check for known vulnerabilities
```

There is no `npm test` script — verification is typecheck + build + browser QA (below).

## Project structure

This repository root **is** the Next.js project (there is no nested app folder):

```
.
├── public/images/            # static WebP assets served at /images/*
├── src/
│   ├── app/                  # App Router routes + layouts + globals.css
│   │   ├── (storefront)/     # home, products, collections, checkout, account
│   │   ├── (auth)/           # login, register, forgot-password
│   │   └── (admin)/          # admin dashboard, products, orders, login
│   ├── components/           # UI components (home, pdp, customizer, checkout, admin, ...)
│   ├── config/env.ts         # centralised NEXT_PUBLIC_* reads
│   ├── context/              # Store / Auth / Admin client providers
│   ├── data/catalog.ts       # navigation + promo configuration
│   ├── lib/                  # data, checkout, lens, auth, storage helpers
│   └── types/                # shared TypeScript types
├── next.config.ts
├── postcss.config.mjs        # Tailwind v4 via @tailwindcss/postcss
├── tsconfig.json
└── package.json
```

Route groups `(storefront)`, `(auth)` and `(admin)` are folder-structure only and do not
appear in the URL.

## Environment variables

Copy `.env.example` to `.env.local` to override. All variables are public
(`NEXT_PUBLIC_`) display configuration — **never put secrets in them**, they are inlined
into the browser bundle.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_APP_NAME` | Store name used in titles and metadata |
| `NEXT_PUBLIC_APP_URL` | Base URL used for `metadataBase` |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | Support email shown in the footer |
| `NEXT_PUBLIC_SUPPORT_PHONE` | Support phone shown in the footer |
| `NEXT_PUBLIC_DEMO_ADMIN_EMAIL` | Prefill for the demo admin login |
| `NEXT_PUBLIC_DEMO_CUSTOMER_EMAIL` | Prefill for the demo customer login |

The app builds and runs with **zero** configuration — every variable has a fallback.

## Completed frontend features

All of the following are implemented as client-side UI with demo data (see
[Demo limitations](#demo-limitations)):

- **Storefront** — home page with hero, promo carousels, category grids, price and
  face-shape sections, trust strip, newsletter and footer; header navigation, announcement
  bar and slide-out cart drawer.
- **Catalog** — collection landing pages with per-collection banners and sub-links
  (`/collections/[slug]`), and product detail pages (`/products/[slug]`) with gallery,
  specs, reviews and related products.
- **Product customization** — multi-step lens customizer: usage selector, lens
  enhancements and add-ons, prescription form, review and sidebar summary.
- **Prescription flow** — prescription entry step inside the customizer (values held in
  browser state only; nothing is transmitted or persisted server-side).
- **Cart** — add/remove, quantity and lens-option changes, plus favorites/wishlist,
  persisted to `localStorage`.
- **Checkout demo** — order summary, shipping/contact form, simulated payment step and
  order confirmation page. Card fields are never sent anywhere.
- **Customer accounts** — sign in / register / forgot-password, profile, order history and
  order detail, addresses, wishlist and account settings.
- **Admin dashboard** — admin login (with one-click demo entry), overview analytics,
  product management with editor modal, and order management views.

## Migration: React + Vite → Next.js

The project started as a React 19 + Vite SPA and was migrated to Next.js 15:

1. **Vite prototype** — original single-page React app (`src/pages/*`, `vite.config.ts`,
   Tailwind v4, `vite build` + `tsc --noEmit` lint script).
2. **Next.js scaffold** — App Router project created alongside with routes, layouts and
   contexts ported over.
3. **Root consolidation** — the Next.js app was moved to the repository root, the Vite
   entry (`index.html`, `vite.config.ts`) and the nested scaffold were removed, unused
   Vite-era dependencies (express, dotenv, `@google/genai`, motion) were dropped, and
   assets, env example and README were updated.

Post-migration optimization work included: consolidating route groups and layouts,
centralising `NEXT_PUBLIC_*` reads in `src/config/env.ts`, static prerendering of the
marketing/catalog/account pages, shared chunk splitting (shared first-load JS ≈ 103 kB),
`postcss` pinned via `overrides` (see [Notes](#notes)), and typecheck/build cleanup.

## Verification results

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | Passes — 0 errors |
| Production build | `npm run build` | Succeeds — 19/19 pages generated (16 static, 3 dynamic; plus `/_not-found`) |
| Route count | `src/app/**/page.tsx` | 19 routes across `(storefront)`, `(auth)`, `(admin)` |
| Browser QA | `npm run dev` + Playwright pass over key routes | Home, collection, PDP, cart → checkout, auth and admin pages render; add-to-cart updates the cart; **0 console/page errors** on exercised flows |
| Dependency audit | `npm audit` | **0 vulnerabilities** |

Known minor gaps found during QA: there is no `favicon.ico` in `public/` (browser requests
404 for it), and there are intentionally no `/products` or `/collections` index routes —
navigation links directly to `/collections/[slug]`.

## Demo limitations

- **No backend:** no API routes, no database, no server actions.
- **Authentication is simulated.** Customer sign-in accepts any valid email with a
  6+ character password; the admin portal accepts any email with a 6+ character password
  and also offers a one-click demo entry. These are UI demonstrations, not security
  boundaries.
- **Payments are simulated.** Card fields are never transmitted or persisted; only
  `cardLast4` is stored on the demo order.
- **Data is per-browser.** Clearing site data (or a private window) removes the cart,
  orders, wishlist, reviews and admin product edits.
- **localStorage keys are prefixed `zenni_eyewear_`.** These names are retained
  deliberately — renaming them would discard existing demo data.

## Planned backend work

Not implemented yet — the frontend is designed so these can be added without a redesign:

- **Database** — schema and persistence for products, collections, users, carts, orders
  and prescriptions (replacing `localStorage`).
- **APIs** — route handlers / server actions for catalog, cart, checkout and account data.
- **Secure authentication** — real sign-in, sessions/tokens, password hashing and an
  admin authorization boundary.
- **Inventory** — stock levels, availability and low-stock handling.
- **Orders** — server-side order records, status lifecycle and admin order management.
- **Payments** — real payment provider integration with server-side validation.
- **Shipping** — rates, carriers and delivery status.
- **Email** — transactional email (order confirmation, password reset, shipping updates).
- **Prescription storage** — validated, securely stored prescription data per customer.

## Development roadmap

| Phase | Status |
| --- | --- |
| 1. React + Vite storefront prototype | ✅ Completed |
| 2. Migration to Next.js 15 (App Router) at repository root | ✅ Completed |
| 3. Frontend features: catalog, customizer, cart, checkout demo, accounts, admin | ✅ Completed |
| 4. Optimization + verification: typecheck, production build, browser QA, audit | ✅ Completed |
| 5. Backend foundation: database schema + API layer | ⬜ Planned |
| 6. Secure authentication, inventory and order management | ⬜ Planned |
| 7. Payments, shipping, email and prescription storage | ⬜ Planned |
| 8. Production hardening: tests, monitoring, deployment | ⬜ Planned |

## Notes

- **`postcss` override:** `package.json` pins `postcss` to `^8.5.35` via `overrides`
  because `next` otherwise installs a copy affected by published advisories
  (GHSA-qx2v-qp2m-jg93, GHSA-6g55-p6wh-862q, GHSA-fxqj-rqcc-2cmp, GHSA-r28c-9q8g-f849).
  This is a same-major, backwards-compatible pin — Next.js is **not** upgraded to v16.
- **Deploying to Vercel:** set the project **Root Directory** to this repository root.
