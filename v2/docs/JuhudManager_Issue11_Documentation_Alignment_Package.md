# JuhudManager V2 — Issue #11 Documentation Alignment Package

**Package:** JMV2-ISSUE-11-DOC-PACK  
**Prepared against:** `main` (read-only audit)  
**Purpose:** Review-ready documentation amendments for GitHub Issue #11  
**Status:** DRAFT FOR USER REVIEW — NOT APPLIED TO REPOSITORY  
**Date:** 29 November 2026

---

## 1. Change-control and application notes

This package consolidates the Issue #11 documentation work into one review artifact. It does not modify GitHub, the repository, migrations, or production D1.

Target files:

1. `v2/docs/MASTER_DECISION_REGISTER.md`
2. `v2/docs/AUTH.md`
3. `v2/docs/MODULE_REQUIREMENTS.md`
4. `v2/docs/UAC_MATRIX.md`
5. `v2/docs/ISSUE-11-REGISTRATION-LIFECYCLE.md` — new dedicated specification

The first four are **section-level amendments**, not whole-file replacements. Preserve all unrelated content in those documents. The fifth is a complete new document.

Do not apply this package until the user approves it. When approved, the edits should be consolidated into one controlled repository change on the currently agreed branch; do not switch branches or touch V1.

### Important status distinction

Issue #11 is still OPEN. Documentation does not satisfy implementation acceptance criteria by itself. In particular, do not claim that the two registration methods, concurrency safety, production expiry audit, or end-to-end cleanup have been implemented until code, tests and deployment evidence prove them.

---

# PART A — Amendments to existing documents

## 2. `v2/docs/MASTER_DECISION_REGISTER.md`

### 2.1 Replace Section 3.3 — Registration and OTP

```markdown
### 3.3 Registration, Identity Claims and OTP

The registration process must support the two approved self-registration routes:

1. **Email route:** a person who has an email address may self-register using the email address alone. National ID and WhatsApp are optional at initial registration and may be added later through their respective controlled verification workflows.
2. **National ID route:** a person who has neither an email address nor WhatsApp may self-register using National ID and a password. The identity must be reviewed and approved by an authorized Admin before the account receives FULL access.

The system must not require email, National ID and WhatsApp simultaneously for every registration.

A successful registration submission does not itself grant operational approval, an administrative role or FULL access.

#### Identity uniqueness and conflict handling

- Email is normalized and unique according to the approved email identity scope.
- National ID uniqueness is evaluated using identity type, issuing country/scope and the protected identity hash.
- WhatsApp uniqueness is evaluated using normalized E.164 identity and its approved scope.
- An identity claim already associated with another account must not be silently reassigned.
- The system cannot infer the rightful owner solely from which person registered first.
- A duplicate National ID or WhatsApp claim must be flagged for authorized Admin investigation.
- Admin must decide the claim using evidence, justification and preserved audit history.
- The earliest registration timestamp must not be treated as proof of ownership.
- Any release, transfer or reassignment of an identity claim must use an authorized, auditable workflow.

#### Registration OTP and security baseline

| Item | Requirement |
|---|---|
| OTP length | 6 digits |
| OTP validity | 5 minutes |
| Maximum verification attempts | 5 |
| Resend cooldown | 60 seconds |
| Email claim reservation | 15 minutes, subject to the claim workflow |
| Minimum password length | 12 characters |
| Session idle timeout | 30 minutes |
| Maximum session lifetime | 12 hours |
| Idempotency record retention | 24 hours, subject to security and cleanup requirements |
| Default registration draft retention | 30 days |
| Configurable draft retention | 1–365 days for newly created drafts only |

OTP must be bound to its purpose and transaction. Registration OTP must not be accepted for Password Reset, email change or another security process.

Rate limiting is layered. The effective OTP-request limit must account for both the route-level limiter and the OTP service's internal limiter. The current implementation has a route-level registration OTP limit of 10 requests per 15 minutes and an internal OTP request limit of 5 per 15 minutes, in addition to the 60-second resend cooldown. The effective service limit is therefore constrained by the stricter internal limit. This behavior must be covered by tests and monitored for consistency.

Registration draft expiry and identity claim release are separate events.

When a draft expires:
- The draft must be marked expired and the expiry event audited.
- Expired OTP, recovery and temporary email-claim records may be cleaned according to their own retention rules.
- An UNVERIFIED National ID or WhatsApp identity claim must not be automatically released merely because the draft expired.
- Such claims remain subject to controlled Admin investigation and an explicitly authorized release decision.
- Identity history and audit evidence must be preserved.

The implementation status of each registration route and lifecycle requirement must be recorded separately from this approved policy.
```

### 2.2 Add Section 3.9 — Registration Draft Lifecycle and LIMITED Access

Insert after Section 3.8 and before Section 4:

```markdown
### 3.9 Registration Draft Lifecycle and Pending-Review Access

A registration draft must have a traceable lifecycle, including creation, resume, verification, review, approval/rejection, cancellation and expiry.

The system must detect an eligible existing incomplete registration before creating a new registration record. A legitimate retry must resume the existing draft or return its safe progress state; it must not create duplicate user, identity or OTP records.

Progress information shown to the registrant must be limited to their own registration and must mask sensitive identity values.

A user who is eligible to log in while awaiting Admin verification/approval receives `LIMITED` access only. LIMITED access means:
- View the user's own basic profile.
- Update the user's own permitted basic profile fields.

LIMITED access does not include registration-management actions, viewing other users, operational modules, role administration, or access to Jemaah, Takaza, Syukbah or Rekod Amal records.

The backend/API must enforce this boundary on every protected request. Hiding frontend navigation is not authorization.

The basic profile fields permitted under LIMITED access are full name, date of birth, residential address and profile photo, subject to field validation. National ID is not self-editable. Email and phone/WhatsApp changes must use their separate identity verification workflows and must not be treated as ordinary profile edits.

A DISABLED or SUSPENDED account must not gain LIMITED access merely because a registration or identity-verification record remains pending.
```

---

## 3. `v2/docs/AUTH.md`

### 3.1 Replace Section 3.3 — Identity Uniqueness

```markdown
### 3.3 Identity Uniqueness and Duplicate Claims

Identity uniqueness is enforced by identity type and its approved scope:

- National ID: identity type plus issuing country/scope.
- Passport: identity type plus issuing country.
- Email: normalized email address within the approved global scope.
- WhatsApp: normalized E.164 number within the approved global scope.

An identity claim already linked to another account must not be silently attached to a second account.

A duplicate National ID or WhatsApp claim is an identity conflict, not proof that the first registrant is the rightful owner. The system must not prioritize the earliest registration timestamp.

The conflict must be referred to an authorized Admin for evidence-based investigation. The Admin decision, actor, timestamp, reason and supporting reference must be audited.

An identity claim must not be released, transferred or reassigned through an ordinary registration retry, OTP resend or draft-expiry job. Such action requires an explicitly authorized workflow.

Identity statuses must distinguish at least unverified, verified and revoked/released states. Exact database enum values may differ, but the meaning and transition controls must be preserved.
```

### 3.2 Replace Section 4.1 — Self-Registration

```markdown
### 4.1 Self-Registration

The approved self-registration policy supports two routes.

#### Route A — Email available

A person who has an email address may register using the email address alone.

- Email OTP is used to verify control of the email address.
- National ID and WhatsApp are optional during initial registration.
- National ID and WhatsApp may be added later through their separate identity verification workflows.
- The absence of National ID or WhatsApp must not block creation or resumption of an otherwise valid email-route draft.

#### Route B — No email and no WhatsApp

A person who has neither email nor WhatsApp may register using National ID and a password.

- National ID is protected and checked for duplicate claims.
- The password must satisfy the minimum password policy.
- An authorized Admin must verify the person's identity and approve the registration before FULL access is granted.
- The system must not invent an email or WhatsApp identity as a prerequisite.

#### Common lifecycle requirements

Both routes must:
1. Create or resume one registration draft for the same registration attempt.
2. Check identity claims without exposing another person's registration.
3. Provide safe, masked progress information to the registrant.
4. Preserve idempotency across repeated submissions and network retries.
5. Record required audit events.
6. Apply the approved draft-expiry and retention policy.
7. Keep registration status, account status, access level and role separate.

A successful OTP verification or password submission does not itself grant an Admin role, FULL access or operational approval.
```

### 3.3 Replace Section 4.3 — Access Before Approval

```markdown
### 4.3 Access Before Approval

A user who is eligible to authenticate while awaiting Admin identity verification/registration approval receives `LIMITED` access only.

LIMITED access is strictly restricted to:
- View the user's own basic profile.
- Update the user's own permitted basic profile fields.

Permitted basic profile fields are full name, date of birth, residential address and profile photo, subject to validation.

LIMITED access does not include:
- Viewing or managing registration workflow records beyond the minimum authentication response needed by the system.
- Changing National ID.
- Changing email or phone/WhatsApp outside their separate verified identity-change workflows.
- Accessing another user's information.
- Accessing Jemaah, Takaza, Syukbah, Rekod Amal or other operational modules.
- Managing roles, permissions, accounts or administrative settings.
- Creating, approving or modifying operational records.

The backend/API is the authoritative enforcement point. Frontend navigation restrictions are supplementary only.

A DISABLED or SUSPENDED account cannot use the pending-registration LIMITED pathway to bypass its account status.
```

### 3.4 Add Section 4.6 — Duplicate and Abandoned Registration Lifecycle

```markdown
### 4.6 Duplicate and Abandoned Registration Lifecycle

The registration system must detect an existing eligible incomplete registration before creating a new one.

The system must:
- Resume the existing draft where the same registrant proves control of the relevant registration route.
- Avoid creating duplicate user, identity, claim, OTP or draft records for retries of the same request.
- Use server-enforced idempotency keys and safe handling of repeated submissions.
- Return progress information only to the authenticated/verified registrant and mask submitted identity values.
- Avoid confirming whether another person's National ID, email or WhatsApp is registered.
- Apply rate limits to registration creation, resume, OTP request, OTP verification and recovery endpoints.
- Keep draft expiry separate from identity claim release.
- Preserve cancellation and expiry audit history.

The default draft retention is 30 days. The Super Admin retention setting may configure 1–365 days for newly created drafts only. Existing drafts retain the expiry rule assigned when they were created; changing the setting must not silently rewrite their expiry timestamps.

Expired UNVERIFIED National ID and WhatsApp claims are not automatically released. Any release requires authorized review, a reason, an actor and an audit record.

The current implementation and gaps are documented in `ISSUE-11-REGISTRATION-LIFECYCLE.md`. Documentation of a requirement is not evidence of implementation.
```

---

## 4. `v2/docs/MODULE_REQUIREMENTS.md`

### 4.1 Replace Section 2.1 — User Registration

```markdown
## 2.1 User Registration

The system must support two self-registration routes.

**Route A — Email available**
- Email address alone is sufficient to start self-registration.
- Email ownership is verified using a six-digit OTP.
- National ID and WhatsApp are optional at initial registration and may be added later through controlled verification workflows.

**Route B — No email and no WhatsApp**
- National ID and password are used to start self-registration.
- The password must be at least 12 characters.
- An authorized Admin must verify identity and approve the registration before FULL access is granted.

The system must not require email, National ID and WhatsApp together for every registration.

Common requirements:
- OTP validity: 5 minutes.
- Maximum OTP verification attempts: 5.
- OTP resend cooldown: 60 seconds.
- Email identity reservation: 15 minutes where applicable.
- Registration draft retention: default 30 days.
- Configurable retention: 1–365 days for new drafts only.
- Idempotency record retention: 24 hours.
- Registration status, account status, access level and role must remain separate.
- Existing incomplete registration must be resumed rather than duplicated.
- Progress information must be limited to the registrant and mask sensitive values.
- Duplicate National ID/WhatsApp claims must be referred to evidence-based Admin investigation; earliest registration does not establish ownership.
- Draft expiry must not automatically release UNVERIFIED National ID or WhatsApp claims.
- All cancellation, expiry, identity release and Admin decisions must preserve required audit history.

The backend/API must enforce registration and authorization rules. Frontend-only checks are insufficient.

See `ISSUE-11-REGISTRATION-LIFECYCLE.md` for the detailed Issue #11 lifecycle, retention, privacy, rate-limit, cleanup and test requirements.
```

### 4.2 Add Section 2.9 — Registration Lifecycle Requirements

Insert after Section 2.8:

```markdown
## 2.9 Registration Lifecycle — Issue #11

The registration lifecycle must support:
1. Draft creation.
2. Existing-draft detection.
3. Safe resume.
4. Identity verification.
5. Admin review and decision.
6. Cancellation.
7. Expiry.
8. Controlled identity claim release.
9. Retention and cleanup.
10. Audit and privacy protection.

The system must not create duplicate registration records from repeated clicks, refreshes, client retries or concurrent requests representing the same registration attempt.

Idempotency must be enforced server-side. Client-generated keys alone are not sufficient proof of correctness.

The progress response may show the registrant:
- Whether their own incomplete registration exists.
- Which safe registration stages are complete.
- The next action required.
- Masked values for information they submitted.

The response must not disclose whether another person's identity is registered or provide unmasked National ID, email or WhatsApp values.

Rate limiting must cover registration creation, resume, OTP request, OTP verification and recovery endpoints. The effective OTP request limit must account for both route-level and service-level enforcement.

Draft expiry and identity release are separate:
- Expiry marks the draft and temporary records according to policy.
- UNVERIFIED National ID/WhatsApp claims are not automatically released.
- Release requires an authorized, evidence-based and audited workflow.

No production records may be bulk-deleted during investigation or initial rollout. Cleanup must use a tested, approved workflow and preserve audit history.

Issue #11 must not be closed until its implementation, regression, privacy, rate-limit, cleanup and deployment acceptance criteria are evidenced.
```

---

## 5. `v2/docs/UAC_MATRIX.md`

### 5.1 Replace the LIMITED row in Section 3.3

```markdown
| `LIMITED` | Eligible user awaiting Admin identity verification/registration approval, and not DISABLED or SUSPENDED | View and update own basic profile only |
```

### 5.2 Replace Section 3.4 — LIMITED Access

```markdown
### 3.4 LIMITED Access

LIMITED is a strictly restricted access level for an eligible user awaiting Admin identity verification/registration approval.

A LIMITED user may only:
- View their own basic profile.
- Update their own permitted basic profile fields.

Permitted basic profile fields:
- Full name.
- Date of birth.
- Residential address.
- Profile photo.

The following are not ordinary LIMITED profile edits:
- National ID or issuing country.
- Email address.
- Phone number or WhatsApp number.

National ID cannot be self-edited. Email and phone/WhatsApp changes must use their separate identity verification workflows and must not bypass account or registration review.

A LIMITED user must not:
- View or manage another user's profile or records.
- Access registration administration or review functions.
- Access Jemaah functions or records.
- Access Takaza functions or records.
- Access Syukbah functions or records.
- Access Rekod Amal or other operational modules.
- Create, update, approve or delete operational records.
- Manage roles, appointments, permissions or administrative settings.
- Use a pending appointment or relationship to obtain operational access.
- Access any function not explicitly listed as permitted above.

The API/backend must enforce this boundary for every request and resource. Frontend menu hiding is not an authorization control.

LIMITED must not override `DISABLED` or `SUSPENDED`. Such accounts remain blocked from normal authenticated access.
```

---

# PART B — New dedicated specification

## 6. New file: `v2/docs/ISSUE-11-REGISTRATION-LIFECYCLE.md`

```markdown
# JuhudManager V2 — Issue #11: Registration Lifecycle, Duplicate and Abandoned Registration

**Document ID:** JMV2-ISSUE-11  
**Version:** 1.0 — Review Draft  
**Status:** DRAFT FOR REVIEW — NOT IMPLEMENTATION SIGN-OFF  
**Date:** 29 November 2026  
**Repository Path:** `v2/docs/ISSUE-11-REGISTRATION-LIFECYCLE.md`  
**Related Issue:** [#11 — Prevent duplicate and abandoned registrations](https://github.com/suhaimi-masri-ent/JuhudManager/issues/11)  
**Related Issue:** #10 — Review disabled JM TEST account and expired email identities

---

## 1. Purpose

This document defines the registration lifecycle requirements for preventing duplicate, abandoned and accidental registration records in JuhudManager V2.

It defines how the system detects, resumes, verifies, expires and safely cleans incomplete registration attempts while protecting identity data and preserving audit history.

This document is a requirements and audit baseline. It does not claim that all requirements are implemented.

## 2. Scope

Included:
- Registration draft creation and lookup.
- Duplicate registration detection.
- Two approved self-registration routes.
- Resume and progress reporting.
- Identity claim uniqueness and conflict handling.
- Idempotency and retry safety.
- OTP request and verification controls relevant to registration.
- Rate limiting and privacy.
- Draft expiry and retention.
- Temporary data cleanup.
- Identity claim retention and controlled release.
- Cancellation and audit requirements.
- Regression and acceptance tests.

Excluded from Issue #11:
- Full login and session feature design beyond necessary registration compatibility.
- Password Reset and Forgot Password.
- Admin-assisted credential recovery.
- General role assignment and the future Admin Access Control Panel.
- Full Access Control redesign.
- Account appeal and reactivation.
- Permanent user-record deletion implementation beyond ensuring Issue #11 cleanup does not bypass the separately controlled deletion process.

These excluded features remain separate requirements/work items and must not be treated as delivered by Issue #11.

## 3. Approved Registration Policy

### 3.1 Route A — Email available

A person who has an email address may self-register using the email address alone.

- Email ownership is verified using a six-digit OTP.
- National ID and WhatsApp are optional during initial registration.
- The user may add National ID and WhatsApp later through their respective controlled verification workflows.
- An email-route draft must not fail merely because National ID or WhatsApp has not yet been provided.

### 3.2 Route B — No email and no WhatsApp

A person who has neither email nor WhatsApp may self-register using:
- National ID; and
- A password meeting the minimum 12-character policy.

An authorized Admin must verify identity and approve the registration before the account receives FULL access.

This route must not require the user to invent or provide an unavailable email or WhatsApp identity.

### 3.3 Common registration rules

- A person has one primary `user_id`.
- Registration status, account status, access level and role are separate.
- Registration success does not grant an Admin role.
- Identity verification does not automatically grant operational membership or Takaza participation.
- An account that is DISABLED or SUSPENDED cannot use pending-registration access to bypass that status.

## 4. Registration Lifecycle

The lifecycle must explicitly distinguish these events:

1. Draft created.
2. Draft resumed.
3. Identity submitted.
4. Identity verified, where applicable.
5. Awaiting Admin review.
6. Admin approved or rejected.
7. User cancelled registration.
8. Draft expired.
9. Identity claim released or reassigned through a separate authorized workflow.

Expiry is not cancellation, and neither event automatically means identity release.

A state transition must be validated server-side and recorded where it is security- or lifecycle-relevant.

## 5. Duplicate Detection and Resume

### 5.1 Existing draft detection

Before creating a new registration, the backend must check whether the same registrant already has an eligible incomplete registration for the relevant route and identity claim.

When an eligible draft exists:
- Resume the existing draft.
- Do not create another user.
- Do not create duplicate identity detail rows.
- Do not create another active claim for the same user and identity.
- Do not create unnecessary OTP requests.
- Return safe progress information.

A draft must only be resumed after the requester proves control of the relevant registration route. A lookup based only on an unverified identity value must not disclose the draft or its owner.

### 5.2 Duplicate identity conflict

The system cannot determine the rightful owner of a duplicated National ID or WhatsApp identity solely from registration timestamps.

Therefore:
- Do not automatically privilege the earliest registration.
- Do not automatically transfer an identity to the latest registrant.
- Do not disclose the other claimant's name, email, account status or registration progress.
- Flag the conflict for authorized Admin investigation.
- Require evidence and a recorded justification for the decision.
- Preserve both the conflict and the decision in audit history.
- Any release or reassignment must use a separately authorized workflow.

### 5.3 Exact identity linkage

The draft must maintain an unambiguous relationship to the exact identity detail/claim records used by that draft.

Queries must not select an arbitrary National ID or WhatsApp row merely by `user_id` and identity type with `LIMIT 1` where multiple records may exist.

The implementation must use exact identity/claim references or another deterministic and integrity-enforced relationship. Schema changes require a separate migration review and must not be inferred from this document alone.

## 6. Registration Progress and Privacy

The registrant may see:
- Whether their own incomplete registration exists.
- Which stages of their own registration are complete.
- Which information they submitted, in masked form only.
- The next action required.
- Whether the draft has expired and the safe next step.

Sensitive values must be masked:
- Email: partial local-part masking and domain retained only as appropriate.
- National ID: expose only a minimal suffix or fully masked form according to the approved display rule.
- WhatsApp: expose only a minimal suffix.
- Never return password, OTP, identity hashes, raw tokens or another user's information.

The system must not provide an endpoint that can be used to enumerate whether arbitrary National IDs, email addresses or WhatsApp numbers are registered.

Responses for nonexistent identities, conflicting identities and inaccessible drafts must avoid creating an account-enumeration oracle. Rate limiting and response normalization must be considered together.

## 7. Idempotency and Retry Safety

Idempotency must be enforced on the backend.

Requirements:
- Repeated submission with the same valid idempotency key and same semantic request must return the original logical result.
- Reuse of the same key with materially different request content must be rejected safely.
- Network retries must not create duplicate users, identity rows, claims, OTP transactions or drafts.
- Concurrent requests must be safe under database uniqueness constraints and transaction behavior.
- Client-side disabling of a submit button is supplementary only.
- Idempotency records must expire according to their documented retention.
- Cleanup must not remove a live idempotency record while its protected operation is still in progress.

Current implementation evidence indicates a 24-hour idempotency record retention and a unique-constraint recovery path. Full concurrency behavior remains to be proven with deterministic tests against the actual D1-compatible behavior.

## 8. OTP and Rate Limits

Registration OTP baseline:
- Six digits.
- Five-minute validity.
- Maximum five verification attempts.
- Sixty-second resend cooldown.
- OTP must be single-use and bound to the registration transaction and purpose.
- OTP must not be stored or logged in plaintext.
- Issuing a new OTP must invalidate the previous OTP for the same applicable transaction.

Current code audit found layered rate limits:

| Endpoint/control | Observed configured limit |
|---|---:|
| Registration route | 10 per 60 minutes |
| Registration resume route | 5 per 15 minutes |
| OTP request route wrapper | 10 per 15 minutes |
| OTP request service | 5 per 15 minutes |
| OTP resend cooldown | 60 seconds |
| OTP verify route | 20 per 15 minutes |
| Registration recovery request | 5 per 15 minutes |
| Registration recovery verify | 10 per 15 minutes |
| Registration recovery continue | 10 per 15 minutes |

The OTP service-level request limit is stricter than the route wrapper limit. The effective behavior must be verified in tests; do not document the route wrapper's larger number as the only effective limit.

Rate limits must be enforced server-side, use appropriately protected identifiers, and avoid leaking whether an identity exists.

## 9. Draft Expiry and Retention

### 9.1 Draft retention

Current documented configuration baseline:
- Default: 30 days.
- Super Admin configurable range: 1–365 days.
- New drafts only.
- Existing drafts retain the expiry rule assigned when they were created.

A retention-setting change must not silently recalculate existing draft expiry timestamps.

### 9.2 Separate temporary retention periods

| Data | Current policy/evidence | Required handling |
|---|---|---|
| Registration draft | Default 30 days; configurable 1–365 days for new drafts | Mark expired and preserve expiry audit |
| Email identity claim | 15-minute reservation observed | Expire/release only according to claim lifecycle |
| OTP | 5-minute validity | Expired OTP cannot be verified; clean temporary record according to policy |
| Idempotency record | 24-hour retention observed | Remove after expiry when no operation remains pending |
| Recovery records | Temporary, tied to recovery lifecycle | Expire/cancel according to their own state and audit rules |
| UNVERIFIED National ID / WhatsApp claim | No automatic release on draft expiry | Retain pending controlled Admin review and authorized release |

These retention periods are not interchangeable. Draft expiry must not automatically release every identity claim associated with the draft.

## 10. Expiry and Cleanup

The cleanup process must:
- Be safe to run more than once.
- Be bounded and observable.
- Mark only eligible due drafts as expired.
- Preserve legitimate active or non-expired registrations.
- Cancel/expire related unused OTP and temporary recovery records according to their own lifecycle.
- Release expired email claims only according to their own reservation rules.
- Clean expired idempotency records only when safe.
- Record an auditable expiry event.
- Never automatically release UNVERIFIED National ID or WhatsApp claims.
- Never bulk-delete production user records or identity history.

Cleanup must distinguish:
- Expiring a registration draft.
- Expiring an OTP.
- Expiring an email reservation.
- Cleaning an idempotency record.
- Releasing a National ID/WhatsApp claim.
- Cancelling a registration.
- Permanently deleting a user record.

These are different operations and must not be combined into an indiscriminate delete job.

## 11. Identity Claim Retention and Release

An UNVERIFIED National ID or WhatsApp claim remains reserved after the related draft expires until an authorized decision is made.

This rule prevents automatic reassignment based on elapsed time alone. It does not establish that the claimant is the rightful owner.

A controlled release process must:
1. Require an authorized Admin with appropriate scope.
2. Present sufficient evidence and relevant claim history.
3. Require a reason/justification.
4. Prevent self-approval where the applicable governance rules require separation of duties.
5. Record actor, timestamp, old owner/claim, new state and reason.
6. Preserve the historical identity and audit record.
7. Re-check uniqueness and dependencies before completing the action.

A release must not erase the historical fact that the identity was previously claimed.

## 12. Cancellation and Permanent Removal

Registration cancellation is the normal auditable action for a registrant or authorized administrator, subject to the approved cancellation workflow.

Cancellation must:
- Record actor, timestamp and reason.
- Preserve the registration and identity history required for audit.
- Revoke or expire applicable temporary credentials and OTPs.
- Not silently erase identity claims or user history.
- Not automatically release National ID or WhatsApp claims without the separate authorized release decision.

Permanent user-record removal is a separate, exceptional Super Admin process. It is not part of ordinary draft expiry or Issue #11 cleanup. It requires dependency checks, safeguards, confirmation and audit controls, and must never affect protected/active Super Admin accounts.

No direct production D1 deletion is authorized by this specification.

## 13. LIMITED Access During Review

A user eligible to log in while awaiting Admin identity verification/registration approval receives LIMITED access only.

LIMITED means:
- View own basic profile.
- Update own basic profile.

Allowed basic profile fields:
- Full name.
- Date of birth.
- Residential address.
- Profile photo.

Not allowed:
- National ID editing.
- Ordinary email or phone/WhatsApp editing outside verified identity-change workflows.
- Registration administration.
- Other users' information.
- Jemaah, Takaza, Syukbah or Rekod Amal modules.
- Role, permission or account administration.
- Any operational record access.

The API/backend must enforce this for every route and resource. Frontend navigation hiding is not sufficient.

DISABLED and SUSPENDED accounts remain blocked from normal access.

## 14. Current Implementation Audit

This section records observations from a read-only source audit. It is not a claim of acceptance or deployment completeness.

| Area | Observed state | Assessment |
|---|---|---|
| Draft creation | Existing implementation | Present, but input requirements conflict with the approved two-route policy |
| Draft resume | Existing implementation | Present, but current resume query requires Email + National ID + WhatsApp |
| Duplicate handling | Exact lookup and unique-constraint recovery exist | Needs verification for optional identity routes and concurrency |
| Idempotency | Hashed key with 24-hour retention | Present; concurrency guarantees not yet proven |
| OTP | 6 digits, 5 minutes, 5 attempts, 60-second cooldown | Present in registration service |
| Rate limiting | Route-level and service-level limits exist | Effective layered behavior needs explicit tests |
| Draft retention | Default 30 days; configurable 1–365 days for new drafts | Present in settings design |
| Scheduled expiry | Expires due drafts and related temporary records | Present; must verify production behavior |
| National ID/WhatsApp expiry | UNVERIFIED details are not released by cleanup | Consistent with the approved no-auto-release rule |
| Expiry audit trigger | Migration 0026 exists in repository | Not applied in production according to the last migration audit |
| Progress UI | Masks identity fields | Must be adapted for routes where fields are optional |
| Exact identity linkage | Some queries join by user/type and `LIMIT 1` | Risk of selecting an arbitrary identity row |
| Two registration methods | Current validation requires full name, country code, National ID, email and WhatsApp | Not aligned; significant implementation gap |
| Concurrency tests | Existing unit/mock tests | Deterministic D1-compatible race tests remain unproven |

### 14.1 Known implementation mismatch

Current `create.js` and shared validation require National ID, email and WhatsApp together. Current resume logic also requires all three identity types.

This is incompatible with:
- Email-only registration with optional National ID/WhatsApp; and
- National ID + password registration when email and WhatsApp are unavailable.

This mismatch must be corrected in implementation before the relevant acceptance criteria can pass. Do not attempt a schema change or production migration merely by applying this documentation.

### 14.2 Exact identity reference risk

Some draft lookup/recovery queries join identity details by user ID and identity type with `LIMIT 1`. If multiple identity detail rows exist for a user, the result may be nondeterministic.

The implementation should use an exact identity detail/claim reference or a deterministic integrity-enforced relationship.

## 15. Required Test Scenarios

The following tests are required before Issue #11 can be closed.

### 15.1 Registration routes
- Email-only registration succeeds without National ID or WhatsApp.
- Email route can add National ID and WhatsApp later through their separate workflows.
- National ID + password route works without email and WhatsApp.
- Route-specific required fields are enforced.
- Invalid combinations are rejected without creating partial duplicate records.

### 15.2 Duplicate detection and resume
- Same registrant retries an incomplete email-route registration and resumes the same draft.
- Same registrant retries National ID route and resumes the same draft.
- Existing active/legitimate draft is not accidentally blocked.
- Different claimant submits an already-claimed National ID or WhatsApp; conflict is flagged without revealing the other account.
- Earliest registration does not automatically win the ownership dispute.
- Admin decision is audited and identity release follows authorized workflow.

### 15.3 Idempotency and concurrency
- Same idempotency key and same request returns the same logical result.
- Same key with different request content is rejected safely.
- Double click does not create duplicates.
- Refresh and network retry do not create duplicates.
- Two concurrent requests for the same registration do not create duplicate user/identity/claim records.
- Two concurrent claims for one unique identity cannot both become active.
- Recovery after a uniqueness conflict returns the correct existing draft without selecting arbitrary identity detail rows.

### 15.4 OTP and rate limits
- OTP expires after five minutes.
- Sixth verification attempt is rejected.
- Resend before 60 seconds is rejected.
- Previous OTP is invalid after replacement.
- OTP cannot be reused for another purpose or transaction.
- Internal five-per-15-minute request limit is effective even though route wrapper allows ten.
- Route-level and service-level limits return safe, non-enumerating responses.

### 15.5 Progress privacy
- Own draft progress is available only after the required proof of control.
- Email, National ID and WhatsApp values are masked.
- No password, OTP, token or identity hash is returned.
- Arbitrary identity lookup cannot enumerate registered users.
- Conflict response does not reveal the other claimant's account or personal details.

### 15.6 Expiry and cleanup
- Due draft expires and expiry audit is written.
- Non-expired draft remains intact.
- Approved active registration is not expired.
- Cleanup can run repeatedly without corrupting state.
- Expired OTP/recovery/email temporary records follow their own lifecycle.
- Expired idempotency records are cleaned safely.
- UNVERIFIED National ID and WhatsApp claims remain reserved after draft expiry.
- Controlled identity release requires authorization, reason and audit.
- Production user records and historical identity/audit records are not bulk-deleted.

### 15.7 LIMITED authorization
- Pending-review user can view own basic profile.
- Pending-review user can update only permitted basic profile fields.
- Pending-review user cannot access registration administration.
- Pending-review user cannot access operational modules or other users' data.
- Backend denies direct API calls even if frontend controls are bypassed.
- DISABLED and SUSPENDED accounts cannot use LIMITED access.

## 16. Issue #11 Acceptance Matrix

| Issue #11 acceptance criterion | Evidence required | Current status |
|---|---|---|
| Existing registration/resume audited | Source audit and lifecycle specification | AUDIT DOCUMENTED |
| Duplicate scenarios reproduced in tests | Automated tests with reproducible cases | PARTIAL / VERIFY |
| Backend duplicate detection and resume safeguards implemented | Code + tests for both registration routes | NOT COMPLETE |
| Repeated submission and OTP resend tested | Automated tests including retry cases | PARTIAL / VERIFY |
| Registration progress messaging improved | UI/API tests for masked progress | NEEDS VERIFICATION |
| Expiry and retention agreed/documented | Approved policy and synchronized docs | DOCUMENTED IN THIS DRAFT — APPROVAL REQUIRED |
| Safe cleanup strategy defined and tested | Cleanup tests and audit evidence | STRATEGY DOCUMENTED; TEST EVIDENCE REQUIRED |
| Privacy and rate limits tested | Enumeration, masking and throttling tests | NEEDS VERIFICATION |
| Regression tests completed | Passing CI evidence for full relevant suite | NEEDS FINAL EVIDENCE |
| No production bulk deletion during investigation | Change/audit evidence | MUST REMAIN TRUE |
| Documentation and deployment evidence recorded | Approved docs, commit, CI and deployment evidence | NOT COMPLETE |

## 17. Completion Gate

Issue #11 must remain OPEN until all of the following are true:

1. The two approved registration routes are implemented.
2. Draft creation and resume work for both routes.
3. Duplicate detection and identity conflict handling follow the no-first-registration-priority rule.
4. Exact identity references are deterministic and safe.
5. Idempotency and concurrency tests pass.
6. OTP resend/verification and layered rate limits pass tests.
7. Progress messaging is masked and non-enumerating.
8. Draft expiry, temporary cleanup and identity claim retention are tested.
9. LIMITED access is enforced by backend/API and matches the strict own-basic-profile-only policy.
10. Regression tests pass.
11. Migration and production deployment evidence is recorded where applicable.
12. No unauthorized production data deletion has occurred.
13. Documentation is approved and synchronized.

Documentation completion alone is not grounds to close Issue #11.

## 18. Related Documents

- `MASTER_DECISION_REGISTER.md`
- `AUTH.md`
- `MODULE_REQUIREMENTS.md`
- `UAC_MATRIX.md`
- `JMV2001-Ahbab-Profile-Account-Management.md`
- `OPEN_DECISIONS_REGISTER.md`

## 19. Change History

| Version | Date | Description |
|---|---|---|
| 1.0 | 29 November 2026 | Initial Issue #11 lifecycle and audit specification for review |

---

**End of Document**
```

---

# PART C — Cross-document consistency and unresolved implementation work

## 7. Consistency rules

The five documents must use the same meanings:

| Concept | Consistent rule |
|---|---|
| Email route | Email alone starts registration; National ID/WhatsApp optional initially |
| No-email/no-WhatsApp route | National ID + password; Admin verifies and approves |
| Duplicate identity | Admin evidence-based investigation; no earliest-registration priority |
| Draft resume | Resume same eligible draft; do not create duplicates |
| Idempotency | Backend-enforced; concurrent requests tested |
| Draft retention | 30-day default; 1–365 days for new drafts only |
| Email claim | 15-minute reservation where applicable |
| OTP | 6 digits, 5 minutes, 5 attempts, 60-second resend cooldown |
| OTP request limit | Service-level 5/15 min plus route wrapper 10/15 min; test effective behavior |
| Idempotency retention | 24 hours |
| National ID/WhatsApp UNVERIFIED | Not automatically released at draft expiry |
| LIMITED | Own basic profile view/update only |
| Basic profile fields | Full name, DOB, residential address, profile photo |
| Email/phone change | Separate verified identity workflow |
| National ID edit | Not self-service |
| Backend enforcement | Mandatory; frontend hiding is supplementary |
| Implementation status | Never inferred from documentation |

## 8. Implementation tasks that remain outside documentation-only completion

1. Redesign registration input validation and creation for the two approved routes.
2. Redesign exact draft lookup and resume so optional identities are supported.
3. Replace arbitrary identity joins with exact identity/claim references.
4. Review schema and migration requirements before proposing any migration.
5. Implement and test Admin identity conflict investigation/release workflow.
6. Verify idempotency under concurrent D1-compatible requests.
7. Update progress UI for optional identity values and route-specific stages.
8. Align backend LIMITED access enforcement with the strict UAC policy.
9. Verify expiry audit migration 0026 and deployment state before relying on its trigger.
10. Verify cleanup behavior in a non-production test environment before any production action.

## 9. Explicitly not authorized by this package

- No GitHub file edits or commits.
- No branch switch.
- No Issue #11 closure.
- No D1 migration application.
- No production data deletion or identity release.
- No deployment.
- No expansion into Password Reset, full Access Control Panel or unrelated Fasa 1 scope.

---

**Package status:** Ready for detailed review. Approval is required before repository application.
