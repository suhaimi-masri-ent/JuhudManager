# JuhudManager New Core Foundation

## Purpose

This is the foundation for the new JuhudManager architecture.

## Architecture boundaries

- Individual represents a person.
- Registration Case represents an application process.
- User Account represents login and authorization.
- These entities must remain separate.

## Infrastructure

- Cloudflare Workers
- Cloudflare D1 (not configured yet)
- Brevo integration (not configured yet)

## Safety

- No production D1 binding is configured.
- No production secrets are included.
- No deployment workflow is enabled.
- Legacy V1 and V2 directories remain untouched.

## Next stages

1. Domain model and identity claims.
2. Initial D1 schema.
3. Registration Case lifecycle.
4. Case-scoped OTP and recovery.
5. Admin review and appeals.
6. Account linking and activation.
