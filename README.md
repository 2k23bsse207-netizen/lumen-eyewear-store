# Lumen Eyewear

A demo eyewear e-commerce storefront built with **Next.js 15 (App Router)** and **React 19**.

> **Demo application.** There is no backend. Products, cart, orders, reviews and both the
> customer/admin sessions are stored in browser `localStorage`. Payments, email and shipping
> are simulated — see [Demo limitations](#demo-limitations).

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
│   ├── components/           # UI components (home, pdp, customizer, admin, ...)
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

## Notes

- **`postcss` override:** `package.json` pins `postcss` to `^8.5.35` via `overrides`
  because `next` otherwise installs a copy affected by published advisories
  (GHSA-qx2v-qp2m-jg93, GHSA-6g55-p6wh-862q, GHSA-fxqj-rqcc-2cmp, GHSA-r28c-9q8g-f849).
  This is a same-major, backwards-compatible pin — Next.js is **not** upgraded to v16.
- **Deploying to Vercel:** set the project **Root Directory** to this repository root.
