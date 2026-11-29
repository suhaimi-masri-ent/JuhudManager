JuhudManager V2 — Issue #11: Registration Lifecycle, Duplicate and Abandoned Registration

Document ID: JMV2-ISSUE-011
Version: 1.0 — Draft for Review
Status: DESIGN BASELINE — IMPLEMENTATION NOT YET VERIFIED
Related Issue: "#11 — Prevent duplicate and abandoned registrations" (https://github.com/suhaimi-masri-ent/JuhudManager/issues/11)
Repository Path: "v2/docs/ISSUE-11-REGISTRATION-LIFECYCLE.md"

---

1. Purpose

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

This document covers registration lifecycle controls only. It does not define the complete authentication, account recovery or Access Control system.

A documented requirement does not mean that it has already been implemented.

2. Scope

2.1 Included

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

2.2 Excluded

The following belong to broader Registration & Authentication work and must not be treated as completed by Issue #11:

- Complete login implementation.
- Full email-only and National ID-plus-password registration implementation.
- Admin identity verification and account approval workflow.
- Password Change.
- Password Reset / Forgot Password.
- Admin-assisted account recovery.
- Email change.
- Full session management.
- Account reactivation.
- Role and permission management.
- Future Admin Access Control Panel.

Issue #11 must remain compatible with these future features.

3. Registration Methods — Compatibility Requirements

The approved registration policy recognizes two self-registration methods:

Method A — User has an email

- Email may be used as the initial registration identity.
- National ID and WhatsApp are optional at the initial registration stage.
- Additional identity information may be supplied later through an authorized process.

Method B — User has no email and no WhatsApp

- User may register using National ID and password.
- Identity verification and Admin approval remain necessary.

Issue #11 must not assume that every registration contains all three of these identities:

- Email.
- National ID.
- WhatsApp.

The current implementation requires all three in its registration validation and resume matching logic. This is an implementation gap that must be corrected before the registration lifecycle can be considered compliant with the approved policy.

The exact OTP and verification workflow for Method B must be specified in the broader Registration & Authentication design. Issue #11 must not invent an alternative verification mechanism.

4. Registration Lifecycle

The lifecycle must distinguish between:

1. Registration draft creation.
2. Identity claim or reservation.
3. Required verification.
4. Registration review.
5. Approval or rejection.
6. Cancellation.
7. Draft expiry.
8. Temporary-data cleanup.
9. Identity release.

These are separate events. Expiring a draft must not automatically mean that every identity associated with it is released.

The system must preserve the relationship between the user, registration attempt, identity claims and audit history.

5. Existing Incomplete Registration

Before creating a new registration, the backend must check whether an eligible incomplete registration already exists.

Where a matching incomplete registration exists:

- Resume the existing registration.
- Do not silently create another user account.
- Do not create unnecessary duplicate identity records.
- Return the existing registration's progress and next required action.
- Apply the appropriate authorization and identity verification checks.

A new registration may be created only when no eligible existing registration can be resumed, or when an authorized process has resolved the previous registration.

The system must not disclose another person's registration information merely because a submitted identity matches an existing record.

6. Duplicate Identity and Conflicting Claims

National ID and WhatsApp may be claimed by more than one registration attempt.

A duplicate claim is a conflict requiring investigation. It is not proof that the earliest registration belongs to the rightful identity owner.

The system must:

1. Detect an existing active identity claim.
2. Prevent an unauthorized second active claim.
3. Record the conflict for authorized Admin investigation.
4. Preserve the relevant registration and identity history.
5. Avoid automatically privileging the earliest registration.
6. Require an authorized decision based on evidence and recorded justification.

Admin decisions must identify:

- The responsible Admin.
- The affected identity claim.
- The decision.
- The reason or supporting justification.
- The decision timestamp.
- Any resulting identity status change.

The system must not silently overwrite, transfer or release an identity claim.

7. Registration Progress and Resume

The user must be able to understand:

- Whether an incomplete registration exists.
- Which registration stages have been completed.
- Which action is required next.
- Whether the registration is still eligible to continue.

Progress information must expose only information belonging to the authenticated user or information safely disclosed after an appropriate identity check.

Sensitive information must be masked.

Examples of information that may be shown in masked form include email, National ID and WhatsApp.

The system must not return full identity values in a progress response.

The backend must determine the actual registration state. Frontend state alone must not be trusted to decide whether a registration is complete, expired or eligible for resumption.

8. Idempotency and Repeated Requests

Registration creation and retry operations must be safe against:

- Repeated button clicks.
- Browser refresh.
- Network timeout.
- Client retry.
- Duplicate API submission.
- Concurrent requests.

Where an idempotency key is required:

1. The key must be associated with a normalized request fingerprint.
2. Repeating the same key with the same request must return the original result where it remains valid.
3. Reusing the same key with different registration details must be rejected.
4. Concurrent requests must not create duplicate user or identity records.
5. An expired or invalid idempotency record must not authorize an unrelated new operation.

The current implementation uses a 24-hour idempotency record retention period. This is a technical retention period for request replay protection, not the registration draft retention period.

Concurrency behavior must be verified through dedicated tests. A sequential retry test alone is insufficient.

9. OTP Safeguards

Registration OTP requirements:

Item| Policy
OTP length| 6 digits
OTP validity| 5 minutes
Maximum verification attempts| 5
Resend cooldown| 60 seconds

OTP requests and verification must also be subject to endpoint rate limits.

OTP must be bound to its intended transaction and purpose. An OTP issued for one process must not be accepted for another process.

Repeated OTP requests must not create unnecessary active OTP records or bypass cooldown and attempt limits.

The system must not disclose whether another person's email or identity is registered through distinguishable error responses.

10. Rate Limiting

The current API route configuration includes these registration-related limits:

Operation| Current configured limit
Registration| 10 per 60 minutes
Registration resume| 5 per 15 minutes
OTP request| 10 per 15 minutes
OTP verification| 20 per 15 minutes
Registration recovery request| 5 per 15 minutes
Registration recovery verification| 10 per 15 minutes
Registration recovery continuation| 10 per 15 minutes

The OTP request implementation also applies a five-request per 15-minute control and a 60-second resend cooldown.

These are observed implementation settings, not a declaration that every abuse scenario has been fully tested.

Rate limiting must be enforced by the backend. Client-side restrictions alone are insufficient.

Rate-limit identifiers and logs must not unnecessarily expose raw identity information.

11. Draft Expiry and Retention

The current draft retention configuration has:

- Default retention: 30 days.
- Super Admin configurable range: 1–365 days.
- Configuration applies to new registration drafts only.
- Existing drafts retain their previously assigned expiry.

The system must store the effective expiry for each draft so that later configuration changes do not silently alter existing draft deadlines.

Draft expiry must be distinguishable from:

- Registration cancellation.
- Identity verification failure.
- Admin rejection.
- Account disablement.
- Permanent record removal.

Expiry must be recorded as an auditable lifecycle event.

12. Expiry Cleanup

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
- Release National ID or WhatsApp claims automatically merely because a draft expired.

The cleanup process must be idempotent. Re-running it must not corrupt registration state or create duplicate audit events.

13. National ID and WhatsApp Identity Retention

National ID and WhatsApp identity details with status "UNVERIFIED" must not be automatically released solely because the registration draft expires.

Draft expiry and identity release are separate events.

After expiry:

1. The registration draft may be marked expired.
2. The identity claim remains protected.
3. The claim may be flagged for controlled cleanup or investigation.
4. Release requires an authorized workflow.
5. The release must record actor, timestamp and reason.
6. Previous identity and audit history must remain preserved.

A released identity may become available for a future registration only after the authorized release process has completed successfully.

No first-registration priority rule applies to disputed identity ownership.

14. Cancellation and Permanent Removal

Registration cancellation and permanent user-record removal are separate operations.

Cancellation is the normal auditable lifecycle action.

Permanent removal is an exceptional, restricted operation requiring:

- Explicit authorization.
- Dependency checks.
- Confirmation.
- Audit controls.
- Protection of active and protected Super Admin accounts.

Issue #11 must not introduce direct production database deletion as a cleanup method.

Any cleanup must use an approved controlled workflow.

15. Privacy and Information Disclosure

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

16. Audit Requirements

The system must preserve auditable events for relevant lifecycle operations, including:

- Registration draft creation.
- Registration resumption.
- Registration cancellation.
- Registration expiry.
- Identity conflict detection.
- Admin identity claim decision.
- Identity claim release.
- Retention configuration change.
- Cleanup execution where applicable.
- Permanent removal where separately authorized.

Audit records should identify the actor or system process, affected record, timestamp, action and reason where required.

Audit history must not be silently deleted as part of temporary-data cleanup.

17. Test Scenarios

The following scenarios are required before Issue #11 can be closed.

17.1 Draft and Resume

- Existing incomplete registration is detected.
- User resumes the correct registration.
- No unnecessary duplicate user is created.
- No unnecessary duplicate identity detail is created.
- Expired registration cannot be resumed as an active draft.
- Another user cannot retrieve the registration progress.

17.2 Registration Methods

- Email-based registration can be represented without requiring National ID and WhatsApp at initial registration.
- National ID-plus-password registration can be represented without requiring email or WhatsApp.
- Missing optional identities do not break progress display or resume matching.
- Existing registrations with all identity fields remain compatible.

These tests must remain marked incomplete until the implementation supports the approved registration methods.

17.3 Duplicate Identity

- Duplicate National ID claim is detected.
- Duplicate WhatsApp claim is detected.
- Duplicate claim does not automatically establish rightful ownership.
- Earliest registration is not automatically privileged.
- Admin resolution is auditable.
- Unauthorized identity release is rejected.

17.4 Idempotency

- Same key and same request returns the original result.
- Same key with different request details is rejected.
- Repeated submission does not create duplicate records.
- Concurrent submissions do not create duplicate active claims.
- Expired idempotency records do not authorize unrelated operations.

17.5 OTP and Rate Limits

- OTP expires after its validity period.
- Maximum verification attempts are enforced.
- Resend cooldown is enforced.
- Rate limits are enforced by the backend.
- OTP purpose binding is enforced.
- Responses do not disclose another person's registration state.

17.6 Expiry and Cleanup

- Expired drafts are marked expired.
- Active drafts are preserved.
- Legacy records without the new expiry fields are handled safely.
- Expired email claims are handled according to policy.
- National ID and WhatsApp "UNVERIFIED" claims are not automatically released.
- Cleanup can run more than once safely.
- Audit history remains preserved.

17.7 Privacy

- Sensitive values are masked.
- Unauthorized users cannot access another user's progress.
- API responses do not expose unnecessary identity details.
- Logs do not expose plaintext credentials or unnecessary identity information.

18. Current Implementation Assessment

The following reflects the source-code and test review performed for this documentation draft. It is not production deployment evidence.

Area| Observed status
Draft creation| Exists
Draft resume| Exists, but current matching requires email, National ID and WhatsApp
Idempotency| Exists; 24-hour record retention
Sequential idempotency tests| Exists
Concurrent registration race tests| Not sufficiently verified
OTP expiry and attempt controls| Implemented in current code; regression evidence required
Registration endpoint rate limits| Configured
Draft retention configuration| Exists; default 30 days for new drafts
Scheduled expiry cleanup| Exists
National ID / WhatsApp automatic release on expiry| Not performed by current cleanup
Expiry audit trigger| Migration 0026 exists in repository; production deployment not verified
Optional identity registration methods| Not supported by current validation and resume matching

The current registration implementation therefore does not yet satisfy the complete approved registration policy.

19. Production Data Safety

During initial investigation and implementation:

- Do not bulk-delete production registration records.
- Do not run direct destructive SQL against production identity records.
- Do not release identity claims without an authorized decision.
- Preserve audit and identity history.
- Verify migration status before any deployment.
- Test cleanup against controlled fixtures before production use.
- Record deployment and post-deployment verification evidence.

20. Issue #11 Completion Criteria

Issue #11 may be closed only when all applicable criteria are satisfied:

- [ ] Existing registration lifecycle audited.
- [ ] Duplicate registration scenarios reproduced in tests.
- [ ] Backend duplicate detection and resume safeguards implemented.
- [ ] Registration progress messaging improved.
- [ ] Idempotency and repeated submissions tested.
- [ ] Concurrent registration behavior tested.
- [ ] OTP resend and verification safeguards tested.
- [ ] Expiry and retention policy documented and agreed.
- [ ] Safe cleanup strategy implemented and tested.
- [ ] Identity release safeguards implemented and tested.
- [ ] Privacy and rate-limit protections tested.
- [ ] Regression tests passed.
- [ ] Production data protected from bulk deletion.
- [ ] Documentation reconciled with the Master Decision Register and Authentication Specification.
- [ ] Deployment evidence recorded.
- [ ] Production verification completed where deployment is required.

A successful build or a passing subset of tests is not sufficient by itself to close the issue.

---

End of Document
