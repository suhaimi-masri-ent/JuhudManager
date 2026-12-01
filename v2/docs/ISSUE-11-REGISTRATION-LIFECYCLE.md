
# JUHUDMANAGER V2 — ISSUE #11: REGISTRATION LIFECYCLE, DUPLICATE AND ABANDONED REGISTRATION

**Document ID:** JMV2-ISSUE-011  
**Version:** 1.1 — Consolidated Working Baseline  
**Status:** REQUIREMENTS BASELINE — IMPLEMENTATION NOT YET VERIFIED  
**Related Issue:** [#11 — Prevent duplicate and abandoned registrations](https://github.com/suhaimi-masri-ent/JuhudManager/issues/11)  
**Related Issue:** #10 — Review disabled JM TEST account and expired email identities  
**Last Updated:** 29 November 2026  
**Repository Path:** `v2/docs/ISSUE-11-REGISTRATION-LIFECYCLE.md`

---

## 1. Purpose

This document defines the registration lifecycle safeguards required by GitHub Issue #11.

Its objectives are to:

1. Prevent unnecessary duplicate registration records.
2. Allow users to resume an existing incomplete registration.
3. Make registration progress and next actions understandable.
4. Make repeated submissions and network retries safe.
5. Define draft expiry and temporary-data retention.
6. Preserve identity, audit and registration history.
7. Prevent unauthorized release or reassignment of identity claims.
8. Protect personal information and prevent identity-enumeration abuse.

This document covers registration lifecycle controls only. It does not define the complete Authentication, Account Recovery or Access Control system.

A documented requirement does not mean that it has already been implemented.

## 2. Scope

### 2.1 Included

- Incomplete registration detection.
- Draft creation and resumption.
- Duplicate registration handling.
- Identity reservation and claim handling.
- Registration progress information.
- Idempotent submission and retry behavior.
- OTP request and verification safeguards relevant to registration.
- Draft expiry and retention.
- Temporary record cleanup.
- Identity release controls.
- Privacy and rate limiting.
- Audit requirements.
- Registration lifecycle test scenarios.

### 2.2 Excluded

The following belong to broader Registration & Authentication work and must not be treated as completed by Issue #11:

- Complete login implementation.
- Full implementation of both registration methods.
- Admin identity verification and account approval workflow.
- Password Change.
- Password Reset / Forgot Password.
- Admin-assisted account recovery.
- Email change.
- Full session management.
- Account reactivation.
- Role and permission management.
- Future Admin Access Control Panel.

Issue #11 must remain compatible with these future features without expanding its own implementation scope.

## 3. Approved Registration Policy

The registration lifecycle must support the two approved self-registration methods.

### 3.1 Method A — User Has an Email

A person who has an email address may self-register using the email address alone.

Requirements:

1. Email is the initial registration identity.
2. Email ownership is verified using the approved email OTP process.
3. National ID is optional during initial registration.
4. WhatsApp is optional during initial registration.
5. National ID and WhatsApp may be added later through their respective controlled verification workflows.
6. Missing National ID or WhatsApp must not prevent the creation or resumption of a valid email-based registration draft.

### 3.2 Method B — User Has No Email and No WhatsApp

A person who has neither email nor WhatsApp may self-register using:

- National ID.
- Password.

Requirements:

1. National ID must be protected and checked for duplicate claims.
2. Password must satisfy the approved minimum password policy.
3. An authorized Admin must verify the person's identity.
4. An authorized Admin must approve the registration before FULL access is granted.
5. The system must not require the user to provide an unavailable email or WhatsApp identity.

The detailed verification mechanism for this method belongs to the broader Registration & Authentication specification. Issue #11 must not invent an unapproved verification method.

### 3.3 Common Registration Rules

Both registration methods must follow these principles:

- Each person has one primary `user_id`.
- Registration status, account status, access level and role are separate attributes.
- Registration submission does not automatically grant an administrative role.
- Identity verification does not automatically grant operational membership or Takaza participation.
- Duplicate identity claims must be handled through the approved investigation process.
- An account with status `DISABLED` or `SUSPENDED` must not use pending-registration access to bypass its account status.

The current implementation requires email, National ID and WhatsApp together. This is inconsistent with the approved registration policy and remains an implementation gap.

## 4. Registration Lifecycle

The lifecycle must distinguish between these events:

1. Registration draft creation.
2. Registration draft resumption.
3. Identity submission.
4. Identity verification, where applicable.
5. Registration review.
6. Approval or rejection.
7. Registration cancellation.
8. Draft expiry.
9. Temporary-data cleanup.
10. Identity claim release.

These are separate events.

Expiring a draft does not automatically mean that every identity associated with it is released.

The system must preserve the relationship between the user, registration attempt, identity claims and audit history.

Every security-sensitive lifecycle transition must be validated by the backend.

## 5. Existing Incomplete Registration Detection

Before creating a new registration, the backend must check whether an eligible incomplete registration already exists.

Where a matching incomplete registration exists:

- Resume the existing registration.
- Do not silently create another user account.
- Do not create unnecessary duplicate identity detail records.
- Do not create unnecessary duplicate active identity claims.
- Do not create unnecessary OTP requests.
- Return the existing registration's safe progress information.
- Identify the next required action.
- Apply the appropriate ownership and identity verification checks.

A new registration may be created only when no eligible existing registration can be resumed, or when an authorized process has resolved the previous registration.

The system must not disclose another person's registration information merely because a submitted identity matches an existing record.

### 5.1 Registration Matching

Registration matching must account for the selected registration method.

The system must not assume that every registration contains all three of these identities:

- Email.
- National ID.
- WhatsApp.

For Method A, email may be sufficient to identify and resume the relevant registration draft after the requester proves control of that email.

For Method B, the matching process must use the approved National ID registration workflow.

Optional identity fields must not become mandatory matching conditions.

### 5.2 Exact Identity Reference

The registration draft must maintain an unambiguous relationship with the exact identity detail or claim records associated with it.

Queries must not select an arbitrary National ID or WhatsApp record merely by `user_id` and identity type with `LIMIT 1` where multiple records may exist.

The implementation must use exact identity or claim references, or another deterministic and integrity-enforced relationship.

Any schema change required to support this must undergo a separate migration review. This document does not authorize schema or production database changes.

## 6. Duplicate Identity and Conflicting Claims

National ID and WhatsApp identities may be submitted by more than one registration attempt.

A duplicate claim is a conflict requiring investigation. It is not proof that the earliest registration belongs to the rightful identity owner.

The system must:

1. Detect an existing active identity claim.
2. Prevent an unauthorized second active claim.
3. Flag the conflict for authorized Admin investigation.
4. Preserve the relevant registration and identity history.
5. Avoid automatically privileging the earliest registration.
6. Require an authorized decision based on evidence and recorded justification.
7. Prevent unauthorized identity transfer, reassignment or release.

Admin decisions must identify:

- Responsible Admin.
- Affected identity claim.
- Decision.
- Reason or supporting justification.
- Decision timestamp.
- Resulting identity status change, where applicable.

The system must not silently overwrite, transfer or release an identity claim.

The system must not disclose the other claimant's name, email, account status or registration progress to the person submitting the conflicting identity.

## 7. Registration Progress and Resume

The user must be able to understand:

- Whether their own incomplete registration exists.
- Which registration stages have been completed.
- Which information has already been submitted.
- Which action is required next.
- Whether the registration is still eligible to continue.
- Whether the registration draft has expired.

Progress information must expose only information belonging to the authenticated user or information safely disclosed after the appropriate proof of control.

Sensitive information must be masked.

Examples include:

- Email address.
- National ID.
- WhatsApp number.

The system must never return full sensitive identity values in an ordinary registration progress response.

Progress display must support both registration methods and must not assume that optional identity fields are populated.

The backend must determine the actual registration state. Frontend state alone must not decide whether a registration is complete, expired or eligible for resumption.

## 8. Idempotency and Repeated Requests

Registration creation and retry operations must be safe against:

- Repeated button clicks.
- Browser refresh.
- Network timeout.
- Client retry.
- Duplicate API submission.
- Concurrent requests.

Where an idempotency key is required:

1. The key must be associated with a normalized request fingerprint.
2. Repeating the same key with the same request must return the original logical result while the record remains valid.
3. Reusing the same key with different registration details must be rejected safely.
4. Concurrent requests must not create duplicate users or identity records.
5. An expired or invalid idempotency record must not authorize an unrelated new operation.
6. Idempotency cleanup must not remove a record while its protected operation is still in progress.

The current implementation uses a 24-hour idempotency record retention period.

This is a technical retention period for request replay protection. It is not the registration draft retention period.

Concurrency behavior must be verified through dedicated tests. A sequential retry test alone is insufficient.

## 9. OTP Safeguards

Registration OTP requirements:

| Item | Policy |
|---|---|
| OTP length | 6 digits |
| OTP validity | 5 minutes |
| Maximum verification attempts | 5 |
| Resend cooldown | 60 seconds |

OTP requests and verification must also be subject to endpoint rate limits.

OTP must:

- Be bound to its intended transaction and purpose.
- Be single-use.
- Expire after its validity period.
- Not be stored or logged in plaintext.
- Not be accepted for another authentication or recovery purpose.

Issuing a replacement OTP must invalidate the previous OTP for the applicable transaction.

Repeated OTP requests must not create unnecessary active OTP records or bypass cooldown and attempt limits.

The system must not disclose whether another person's email or identity is registered through distinguishable error responses.

## 10. Rate Limiting

The current API route configuration includes these registration-related limits:

| Operation | Observed configured limit |
|---|---:|
| Registration | 10 per 60 minutes |
| Registration resume | 5 per 15 minutes |
| OTP request — route wrapper | 10 per 15 minutes |
| OTP request — OTP service | 5 per 15 minutes |
| OTP verification | 20 per 15 minutes |
| Registration recovery request | 5 per 15 minutes |
| Registration recovery verification | 10 per 15 minutes |
| Registration recovery continuation | 10 per 15 minutes |
| OTP resend cooldown | 60 seconds |

The OTP service-level request limit is stricter than the route-wrapper limit.

Therefore, the effective OTP request behavior is constrained by the internal service limit of five requests per 15 minutes, in addition to the 60-second resend cooldown.

These are observed implementation settings, not proof that every abuse scenario has been fully tested.

Rate limiting must:

- Be enforced by the backend.
- Use appropriately protected identifiers.
- Avoid unnecessarily exposing raw identity information.
- Return safe responses that do not reveal whether an identity exists.
- Be tested at API level.

Client-side restrictions alone are insufficient.

## 11. Draft Expiry and Retention

The current draft retention configuration has:

| Item | Policy |
|---|---|
| Default draft expiry interval | 30 days |
| Configurable draft expiry interval | 1–365 days |
| Configuration scope | Newly created registration drafts only |
| Existing drafts | Retain their previously assigned expiry |

These values define how long a registration draft may remain active before expiry. They do not define the post-expiry data retention period. The retention period for expired drafts remains pending under ODR-015 and must not be invented by implementation.

The system must store the effective expiry for each draft so that later configuration changes do not silently alter existing draft deadlines.

A retention setting change must apply only to newly created drafts unless a separate authorized decision explicitly defines otherwise.

Draft expiry must be distinguishable from:

- Registration cancellation.
- Identity verification failure.
- Admin rejection.
- Account disablement.
- Permanent record removal.
- Identity claim release.

Expiry must be recorded as an auditable lifecycle event.

### 11.1 Separate Temporary Retention Periods

| Data | Observed policy | Required handling |
|---|---|---|
| Registration draft | Default 30 days; configurable 1–365 days for new drafts | Mark expired and preserve expiry audit |
| Email identity reservation | 15 minutes | Release according to its own claim lifecycle |
| OTP | 5 minutes | Expired OTP cannot be verified |
| Idempotency record | 24 hours | Clean after expiry when no operation remains pending |
| Registration recovery records | Temporary | Expire according to their own lifecycle |
| National ID `UNVERIFIED` claim | No automatic release on draft expiry | Retain pending controlled review |
| WhatsApp `UNVERIFIED` claim | No automatic release on draft expiry | Retain pending controlled review |

These retention periods are not interchangeable.

Draft expiry must not automatically release every identity claim associated with the draft.

## 12. Expiry Cleanup

Scheduled cleanup and inline expiry handling must be safe to repeat.

Cleanup may process eligible expired temporary records, including:

- Expired incomplete registration drafts.
- Unused OTP records.
- Expired registration recovery records.
- Expired email reservation claims.
- Expired idempotency records.

Cleanup must not:

- Delete active or legitimate registrations.
- Delete approved account records.
- Delete required audit history.
- Delete identity history needed for investigation.
- Automatically release National ID or WhatsApp claims merely because a draft expired.
- Permanently remove a user record as an ordinary expiry operation.

The cleanup process must be idempotent.

Re-running cleanup must not corrupt registration state or create duplicate audit events.

### 12.1 Separate Cleanup Operations

The implementation must distinguish between:

1. Expiring a registration draft.
2. Expiring an OTP.
3. Expiring an email reservation.
4. Cleaning an idempotency record.
5. Releasing a National ID or WhatsApp identity claim.
6. Cancelling a registration.
7. Permanently removing a user record.

These are different operations and must not be combined into an indiscriminate deletion job.

## 13. National ID and WhatsApp Identity Retention

National ID and WhatsApp identity details with status `UNVERIFIED` must not be automatically released solely because the registration draft expires.

Draft expiry and identity release are separate events.

After expiry:

1. The registration draft may be marked expired.
2. The identity claim remains protected.
3. The claim may be flagged for controlled cleanup or investigation.
4. Release requires an authorized workflow.
5. The release must record the actor, timestamp and reason.
6. Previous identity and audit history must remain preserved.

A released identity may become available for a future registration only after the authorized release process has completed successfully.

No first-registration priority rule applies to disputed identity ownership.

### 13.1 Controlled Identity Release

A controlled release process must:

- Require an authorized Admin with the appropriate scope.
- Review relevant identity claim history.
- Require evidence and a recorded reason.
- Prevent unauthorized self-approval where separation of duties applies.
- Record the actor, timestamp, affected identity and resulting status.
- Preserve historical identity and audit records.
- Re-check uniqueness and dependencies before completing the action.

This document does not authorize direct database updates or deletion of identity claims.

## 14. Cancellation and Permanent Removal

Registration cancellation and permanent user-record removal are separate operations.

Cancellation is the normal auditable lifecycle action.

Cancellation must:

- Record the actor.
- Record the timestamp.
- Record the reason where required.
- Preserve registration and identity history required for audit.
- Revoke or expire applicable temporary credentials and OTPs.
- Not silently erase identity claims or user history.
- Not automatically release National ID or WhatsApp claims without the separate authorized release decision.

Permanent removal is an exceptional, restricted operation requiring:

- Explicit authorization.
- Dependency checks.
- Confirmation.
- Audit controls.
- Protection of active and protected Super Admin accounts.

Issue #11 must not introduce direct production database deletion as a cleanup method.

Any cleanup must use an approved controlled workflow.

## 15. Privacy and Information Disclosure

The system must:

- Mask sensitive identity information in progress responses.
- Avoid exposing full National ID, email or WhatsApp values unnecessarily.
- Avoid revealing another person's registration state.
- Use generic responses where identity-enumeration risk exists.
- Enforce ownership checks on registration resume and progress endpoints.
- Apply backend authorization.
- Avoid writing plaintext credentials or unnecessary identity values to logs.
- Preserve necessary audit evidence without exposing it to unauthorized users.

Privacy controls must be tested at API level, not only through the user interface.

## 16. Audit Requirements

The system must preserve auditable events for relevant lifecycle operations, including:

- Registration draft creation.
- Registration resumption.
- Registration cancellation.
- Registration expiry.
- Identity conflict detection.
- Admin identity claim decision.
- Identity claim release.
- Retention configuration change.
- Cleanup execution, where applicable.
- Permanent removal, where separately authorized.

Audit records should identify:

- Actor or system process.
- Affected record.
- Timestamp.
- Action.
- Reason, where required.
- Resulting state, where applicable.

Audit history must not be silently deleted as part of temporary-data cleanup.

## 17. LIMITED Access Compatibility

A user who is eligible to log in while awaiting Admin identity verification or registration approval may receive `LIMITED` access under the approved account policy.

For consistency with the UAC Matrix, LIMITED access means only:

- View the user's own basic profile.
- Update the user's own permitted basic profile fields.

Permitted basic profile fields are:

- Full name.
- Date of birth.
- Residential address.
- Profile photo.

LIMITED access does not include:

- Registration administration.
- Viewing another user's information.
- Jemaah, Takaza, Syukbah or Rekod Amal functions.
- Operational record access.
- Role or permission administration.
- National ID editing.
- Ordinary email or phone/WhatsApp changes outside their separate verified identity-change workflows.

The backend/API must enforce these restrictions. Hiding frontend navigation is not sufficient.

`LIMITED` must not override `DISABLED` or `SUSPENDED` account status.

The detailed authorization rules remain governed by `UAC-MATRIX.md`.

## 18. Test Scenarios

The following scenarios are required before Issue #11 can be closed.

### 18.1 Draft and Resume

- Existing incomplete registration is detected.
- User resumes the correct registration.
- No unnecessary duplicate user is created.
- No unnecessary duplicate identity detail is created.
- Expired registration cannot be resumed as an active draft.
- Another user cannot retrieve the registration progress.
- Resume works when optional identity fields are absent.

### 18.2 Registration Methods

- Email-based registration can proceed without National ID and WhatsApp at initial registration.
- National ID-plus-password registration can proceed without email or WhatsApp.
- Route-specific required fields are enforced.
- Missing optional identities do not break progress display or resume matching.
- Existing registrations with all identity fields remain compatible.
- Invalid combinations are rejected without creating unnecessary partial records.

These tests must remain incomplete until the implementation supports the approved registration methods.

### 18.3 Duplicate Identity

- Duplicate National ID claim is detected.
- Duplicate WhatsApp claim is detected.
- Duplicate claim does not automatically establish rightful ownership.
- Earliest registration is not automatically privileged.
- Admin resolution is auditable.
- Unauthorized identity release is rejected.
- Conflict responses do not expose another claimant's private information.

### 18.4 Idempotency

- Same key and same request returns the original logical result.
- Same key with different request details is rejected.
- Repeated submission does not create duplicate records.
- Browser refresh does not create duplicate records.
- Network retry does not create duplicate records.
- Concurrent submissions do not create duplicate active claims.
- Expired idempotency records do not authorize unrelated operations.

### 18.5 OTP and Rate Limits

- OTP expires after its validity period.
- Maximum verification attempts are enforced.
- Resend cooldown is enforced.
- Previous OTP is invalidated after replacement.
- OTP purpose binding is enforced.
- Internal five-per-15-minute request limit is effective.
- Route-level and service-level rate limits are tested together.
- Responses do not disclose another person's registration state.

### 18.6 Expiry and Cleanup

- Expired drafts are marked expired.
- Active drafts are preserved.
- Approved registrations are not expired by draft cleanup.
- Legacy records without newer expiry fields are handled safely.
- Expired email claims are handled according to policy.
- National ID and WhatsApp `UNVERIFIED` claims are not automatically released.
- Cleanup can run more than once safely.
- Audit history remains preserved.
- Expired idempotency records are cleaned safely.
- Controlled identity release requires authorization, reason and audit.

### 18.7 Privacy

- Sensitive values are masked.
- Unauthorized users cannot access another user's progress.
- API responses do not expose unnecessary identity details.
- Logs do not expose plaintext credentials or unnecessary identity information.
- Identity lookup cannot be abused to enumerate registered users.

### 18.8 LIMITED Access

- Pending-review user can view their own basic profile.
- Pending-review user can update only permitted basic profile fields.
- Pending-review user cannot access registration administration.
- Pending-review user cannot access operational modules or other users' data.
- Backend denies direct API calls even if frontend controls are bypassed.
- `DISABLED` and `SUSPENDED` accounts cannot use LIMITED access.

## 19. Current Implementation Assessment

The following reflects the source-code and test review performed for this documentation draft.

It is not production deployment evidence.

| Area | Observed status |
|---|---|
| Draft creation | Exists |
| Draft resume | Exists, but current matching requires email, National ID and WhatsApp |
| Idempotency | Exists; 24-hour record retention |
| Sequential idempotency tests | Exists |
| Concurrent registration race tests | Not sufficiently verified |
| OTP expiry and attempt controls | Implemented in current code; regression evidence required |
| Registration endpoint rate limits | Configured |
| OTP service-level rate limit | Five requests per 15 minutes plus 60-second cooldown |
| Draft retention configuration | Exists; default 30 days for new drafts |
| Scheduled expiry cleanup | Exists |
| National ID / WhatsApp automatic release on expiry | Not performed by current cleanup |
| Expiry audit trigger | Migration 0026 exists in repository; production application was not confirmed in the last migration audit |
| Optional identity registration methods | Not supported by current validation and resume matching |

### 19.1 Known Implementation Gaps

The current registration implementation has the following known gaps:

1. Registration validation requires email, National ID and WhatsApp together.
2. Resume matching requires all three identity types.
3. The implementation does not yet support both approved registration methods.
4. Some identity lookups join by user ID and identity type with `LIMIT 1`, which may select an arbitrary record if multiple records exist.
5. Concurrent registration race behavior has not been sufficiently verified.
6. The production status of migration 0026 must be confirmed before relying on its expiry audit trigger.

These gaps must be resolved and tested before the related Issue #11 acceptance criteria can be marked complete.

## 20. Production Data Safety

During initial investigation and implementation:

- Do not bulk-delete production registration records.
- Do not run direct destructive SQL against production identity records.
- Do not release identity claims without an authorized decision.
- Preserve audit and identity history.
- Verify migration status before any deployment.
- Test cleanup against controlled fixtures before production use.
- Record deployment and post-deployment verification evidence.

No production data deletion or identity release is authorized by this document.

## 21. Issue #11 Acceptance Criteria

Issue #11 may be closed only when all applicable criteria are satisfied.

- [ ] Existing registration/resume flow audited.
- [ ] Duplicate registration scenarios reproduced in tests.
- [ ] Backend duplicate detection and resume safeguards implemented.
- [ ] Repeated submission and OTP resend tested.
- [ ] Registration progress messaging improved.
- [ ] Expiry and retention policy documented and agreed.
- [ ] Safe cleanup strategy defined and tested.
- [ ] Privacy and rate-limit protections tested.
- [ ] Regression tests completed.
- [ ] Production data is not bulk-deleted during initial investigation.
- [ ] Both approved registration methods are supported by the lifecycle implementation.
- [ ] Exact identity references are deterministic and safe.
- [ ] Concurrent registration behavior tested.
- [ ] Identity release safeguards implemented and tested.
- [ ] LIMITED access restrictions remain consistent with the UAC Matrix.
- [ ] Documentation reconciled with the Master Decision Register and Authentication Specification.
- [ ] Deployment evidence recorded.
- [ ] Production verification completed where deployment is required.

A successful build or a passing subset of tests is not sufficient by itself to close the issue.

Documentation completion alone is not grounds to close Issue #11.

## 22. Related Documents

- `MASTER_DECISION_REGISTER.md`
- `AUTH.md`
- `MODULE_REQUIREMENTS.md`
- `UAC-MATRIX.md`
- `JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md`
- `OPEN_DECISIONS_REGISTER.md`

## 23. Change History

| Version | Date | Description |
|---|---|---|
| 1.0 | 28 November 2026 | Initial registration lifecycle specification |
| 1.1 | 29 November 2026 | Markdown formatting alignment; clarified two registration methods, duplicate identity investigation, retention, idempotency, rate limits, LIMITED access and implementation gaps |

---

**Document Status:** REQUIREMENTS BASELINE — IMPLEMENTATION NOT YET VERIFIED  
**Version:** 1.1  
**Last Updated:** 29 November 2026

**End of Document**
