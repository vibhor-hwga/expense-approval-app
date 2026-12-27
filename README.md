# Expense Approval App

Employees submit expense claims with a receipt. Managers approve or reject them, and every step is recorded.

**Stack:** TypeScript, React, Node.js (Express), PostgreSQL

## Features

- Sign up to create a company, then add employees; each company's data is kept separate
- One-click demo: every visitor gets a private workspace with sample claims
- Expense claims with a JPG, PNG or PDF receipt (up to 5 MB)
- Approve, or reject with a reason; each claim keeps its full history
- Policy rules: a limit per category, a 30-day deadline and duplicate detection; claims that break one need a reason
- Dashboard of approved spending by category and claim counts

## Live demo

**https://expense-approval-app.onrender.com** runs the full app. It is on a free server, so the first visit can take
about a minute to load.

If it is unavailable, https://vibhor-hwga.github.io/expense-approval-app/ is a backup that runs the same claim rules
and SQL in the browser on PGlite, with no server or login. Refreshing resets it.

## Run it

Needs Node.js 24 or later.

```
npm install
npm run seed
npm run dev
```

Open http://localhost:5173. `npm run seed` creates two demo accounts, `employee@example.com` and
`manager@example.com`; their password is in `server/seed.ts`. Run it while the app is stopped.

With no setup, the app uses [PGlite](https://pglite.dev), which is PostgreSQL running inside Node, and keeps its
data in `data/`. To use a PostgreSQL server instead, set `DATABASE_URL`.

Checks: `npm test` runs the API tests, and `npm run typecheck` checks the types.

## Deploy to Render

On [Render](https://render.com), choose *New → Blueprint*, pick this repo and deploy. Render reads `render.yaml`,
creates the app and a PostgreSQL database, and connects them. The tables are created on the first start.
Render's free database expires after 30 days; to keep data longer, set `DATABASE_URL` to another PostgreSQL server.

On any other host, set `NODE_ENV=production`, `JWT_SECRET` and `DATABASE_URL`, and serve the app over HTTPS.

## Code guide

Read in this order:

| File | What it does |
|---|---|
| `server/schema.sql` | The tables: companies, users, claims, receipts, claim_events, policies |
| `shared/types.ts` | Types shared by the API and the React app |
| `server/auth.ts` | Password hashing, JWT login, role checks, adding employees |
| `server/companies.ts` | Creating companies and the private demo workspaces |
| `server/limits.ts` | Limits on login attempts, new accounts and storage |
| `server/claims.ts` | Submitting, viewing and deciding claims; dashboard totals |
| `server/routes.ts` | Connects URLs to those functions |
| `server/policy.ts` | The three policy rules, and changing the limits |
| `server/db.ts` | Connects to PGlite or a PostgreSQL server; transactions |
| `web/App.tsx` | Which page to show, based on the signed-in user |
| `web/demo.ts` | Replaces the API in the GitHub Pages demo |
| `tests/api.test.ts` | The rules above, checked through real HTTP requests |

## Design decisions

- **Money is stored as whole paise**, because floating-point rupees cause rounding errors.
- **The JWT is in an httpOnly, SameSite=Strict cookie**, so page scripts cannot read it and other sites cannot use it.
- **The role is read from the database on each request**, not from the token, so a role change applies at once.
- **Signing up creates a new company with you as its manager.** Nobody can join another company or choose their own role.
- **Every claim query checks the company**, so one company can never read or approve another's claims.
- **A claim, its receipt and its history entry are saved in one transaction**, so none can exist without the others.
- **A decision updates the claim only while it is still pending.** If two managers decide at once, the second gets a 409 error.
- **Broken rules are saved with the claim**, so changing a limit later does not rewrite old claims.
- **Rules flag a claim instead of blocking it**, because real exceptions happen and a manager should judge them.
- **Someone else's claim returns 404, not 403**, so the reply does not reveal that it exists.
- **The receipt type is checked from the file's first bytes**, because the type sent by the browser can be faked.

## Not built yet

- Reading the amount, date and vendor from receipts (OCR)
- Password reset, removing employees, and more than one manager per company
- Paging for long claim lists, and storing receipts outside the database
