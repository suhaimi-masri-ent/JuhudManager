# JuhudManager New Core

JuhudManager New Core is the next-generation application,
built independently from the preserved V1 and V2 systems.

## Repository layout

| Path | Purpose |
|---|---|
| src/ | Worker and application modules |
| web/ | New website and frontend |
| migrations/ | New Core database migrations |
| test/ | Automated tests |
| .github/workflows/ | New Core CI |
| wrangler.jsonc | New Core Worker configuration |

## Legacy versions

V1 and V2 are preserved on the v2.1 branch.
They are intentionally excluded from this New Core branch.

Do not copy legacy deployment or database workflows into
New Core without a deliberate design review.

## Development

Requirements: Node.js 22 or later and npm.

    npm install
    npm run check
    npm test

Local Worker development:

    npm run dev

Build validation:

    npm run build

## Architecture principles

- Individual, Registration Case, Identity Claim and User Account
  are separate domain concepts.
- Identity ownership is governed by an authoritative
  Identity Claims Registry.
- National ID plaintext must never be stored.
- Registration OTP is scoped to its Registration Case.
- Case expiry or cancellation must not implicitly disable,
  terminate or reactivate a user account.
- Decisions, verification history, appeals and audit events
  are preserved.
- New Core uses its own infrastructure and database.

## Deployment safety

CI validates code and tests only.

It does not deploy a Worker, publish the website, create
production resources or apply database migrations.

Those operations require separate workflows and explicit
authorization.

The production D1 binding is intentionally not configured
in this foundation.
