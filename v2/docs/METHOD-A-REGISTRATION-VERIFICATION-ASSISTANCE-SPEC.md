Bantuan Penyelesaian Pendaftaran Method A

Registration Verification Completion Assistance Specification

Project: JuhudManager V2
Document status: DRAFT — DESIGN CONSOLIDATION
Scope: Method A / LEGACY Registration
Related Workstream: Registration-to-User Lifecycle Enhancement

---

1. Purpose

This document defines the Bantuan Penyelesaian Pendaftaran Method A process for applicants who have completed registration but cannot complete email verification.

The process allows authorized Admins to assist applicants through a controlled, auditable and secure workflow without bypassing account lifecycle or identity verification controls.

This process is not Account Recovery and is not Password Reset.

2. Scope

2.1 Included

- Method A / LEGACY applicants.
- Registrations awaiting email verification.
- Accounts with DISABLED status.
- Applicant requests for registration assistance.
- Admin assessment and identity correction.
- Applicant ownership verification.
- Approval or rejection of assistance.
- Replacement with a new accessible email address.
- OTP verification of the new email address.
- Case lifecycle, audit and notifications.

2.2 Excluded

- Method B registration.
- Registrations already awaiting normal administrative review.
- ACTIVE or SUSPENDED accounts.
- Password Reset.
- Recovery of existing user accounts where access to a previously verified email has been lost.
- Automatic account activation or role/access assignment through this assistance process.

ODR-016 — Admin-Assisted Account Recovery Without Verified Email — remains a separate OPEN decision.

3. Eligibility

A case may only be opened when the registration meets all the following conditions:

Field| Required value
Registration method| METHOD_A or LEGACY
Registration status| AWAITING_EMAIL_VERIFICATION
Account status| DISABLED

Additional conditions before approval and token issuance:

- The original email remains PENDING and satisfies the applicable expiry requirements.
- Identity records satisfy backend eligibility requirements.
- No active password credential exists.
- The applicant's ownership has been verified.
- The reason and verification method are recorded.
- The Admin has the required authority over the registration.

Records that do not meet these conditions must not use this process to bypass registration or account lifecycle controls.

4. Case Initiation

1. The applicant should first use the normal OTP process if the original email remains accessible.
2. If the applicant cannot complete email verification, the applicant contacts an authorized Admin through an approved communication channel.
3. The Admin identifies the original registration record.
4. The Admin performs an initial eligibility assessment.
5. If eligible, the Admin creates an assistance case linked to the original registration.

An OTP failure alone does not automatically create an assistance case.

Only one active assistance case may exist for a registration at any given time.

Opening a case does not mean that applicant ownership has been verified or that assistance has been approved.

5. Identity Assessment

The Admin must select one of two assessment paths.

5.1 Path A — Identity Correction Required

1. The Admin reviews the existing identity records.
2. The Admin identifies the information requiring correction.
3. The applicant provides the corrected information.
4. The Admin records the correction through the authorized function.
5. The system stores the corrected identity as UNVERIFIED.
6. The Admin independently verifies the applicant's ownership.
7. The Admin records the verification method, reason and assessment outcome.

Correcting identity information does not mean that the identity is VERIFIED.

5.2 Path B — No Identity Correction Required

1. The Admin reviews the existing identity records.
2. The Admin records that no identity correction is required.
3. The Admin provides a reason.
4. The Admin independently verifies the applicant's ownership.
5. The Admin records the verification method and assessment outcome.

Selecting Path B does not mean that the identity is VERIFIED.

5.3 Applicant Ownership Verification

Ownership verification must be recorded separately from identity correction.

The existing supported verification methods are:

- ORIGINAL_DOCUMENT_CHECK
- DIRECT_CONTACT
- OTHER

When OTHER is selected, an explanation must be provided.

The approved evidence requirements and minimum verification standard must be confirmed in the security specification before implementation.

6. Admin Decision

The Admin may make one of three decisions.

APPROVED

Approval requires:

- Assessment completed.
- Applicant ownership verified.
- Path A or Path B recorded.
- Reason and verification method provided.
- All backend eligibility conditions satisfied.

The system may then permit the eligible next step.

REJECTED

- Rejection reason is mandatory.
- No subsequent assistance token may be issued.
- Any active token associated with the case must be invalidated.
- The original registration record must not be deleted.

AWAITING_INFORMATION

- Additional information is required.
- The Admin records the requested information.
- The case waits for the applicant's response.
- Approval is not permitted until the required conditions are satisfied.

7. Admin Separation of Duties

7.1 Current Policy — Single Admin Approval

The same Admin who opens the case may:

- Assess the case.
- Select Path A or Path B.
- Record applicant ownership verification.
- Approve or reject the case.

All actions must be recorded in the audit trail.

The Admin must have valid authority over the registration.

7.2 Future Security Enhancement

Risk-Based Second Admin Approval may be introduced for higher-risk cases, including:

- Identity conflicts.
- Duplicate National ID or WhatsApp.
- High-risk identity corrections.
- Suspicious cases.
- Protected account categories.

Second Admin approval is not a requirement for the current implementation.

8. Case Waiting Period

The default waiting period for applicant information is 14 days.

Requirements:

- The waiting period must be configurable.
- An Admin may extend the period with a recorded reason.
- A reminder should be sent before expiry.
- If no response is received before the deadline, the case becomes EXPIRED.
- Expiring or closing a case must not delete the original registration.

Extensions are only permitted while the case is awaiting information.

APPROVED and REJECTED cases cannot be extended through this function.

9. Assistance Token

The proposed technical approach is to reuse the existing secure token mechanism if code review confirms that it is suitable.

The token must:

- Be issued only after assistance approval.
- Be linked to the applicant and assistance case.
- Be single-use.
- Have an expiry time.
- Have issuance and attempt limits.
- Be invalidated when the case is rejected or closed.
- Not be usable for login, Password Reset or account activation.

The dedicated token purpose is:

"METHOD_A_EMAIL_CHANGE"

The token only authorizes the email replacement and OTP verification process.

Token lifetime and issuance limits must be reconciled with the existing token implementation during technical review.

10. Email Replacement

After assistance approval:

1. The applicant uses the assistance token.
2. The applicant provides a new accessible email address.
3. The system checks email uniqueness and eligibility.
4. If eligible, the system sends an OTP to the new email.
5. The applicant verifies the OTP.
6. The system marks the new email as VERIFIED only after successful OTP verification.
7. The system updates the email record and identity history safely.
8. Registration continues through the normal Method A lifecycle.

Assistance approval alone does not verify the new email.

11. Email and Identity Conflicts

11.1 New Email

- An email already verified and owned by another account must not be accepted.
- An email linked to another incomplete registration requires investigation.
- An email linked to the same account requires eligibility checks.
- A previously used but revoked email requires historical review and applicable reuse policy checks.

The system must not automatically transfer an email between accounts.

11.2 National ID and WhatsApp

If an identity value conflicts with another account:

1. The system stops automatic processing.
2. The case requires investigation.
3. The Admin reviews related records within their authorized scope.
4. The investigation outcome is recorded.
5. Processing may continue only after the conflict is resolved under the applicable policy.

An Admin must not delete, transfer or replace another user's identity merely to allow a new registration.

If the conflict cannot be resolved, assistance must not be approved.

12. Assistance Case Lifecycle

Case status must be separate from registration_status and account_status.

Proposed case statuses:

Status| Meaning
OPEN| A new case has been created
UNDER_ASSESSMENT| Admin is assessing the case
AWAITING_INFORMATION| Waiting for applicant information
APPROVED| Assistance approved
REJECTED| Assistance rejected
EXPIRED| Waiting period expired
COMPLETED| New email successfully verified and assistance process completed
CLOSED| Case administratively closed with a recorded reason

Assessment path must be stored separately:

- CORRECTION_REQUIRED
- NO_CORRECTION_REQUIRED

Case status and registration status must not be treated as interchangeable.

APPROVED may transition to COMPLETED only after the new email verification process succeeds.

All status transitions must be enforced by the backend and recorded in the audit trail.

13. Duplicate and Repeated Cases

- Only one active assistance case may exist for a registration.
- EXPIRED and REJECTED cases cannot be directly reopened.
- A new case requires Admin review of previous case history.
- A new case must not be used to bypass a previous decision.
- Previous case history must remain auditable.

14. Security and Audit

The system must ensure:

- All Admin actions are recorded.
- Identity changes are audited without unnecessarily storing or exposing PII.
- Tokens are stored securely, not in plaintext.
- OTPs and tokens are never included in notifications or audit logs.
- Admin access follows role and country-scope restrictions.
- Backend enforces eligibility and authorization; UI controls alone are insufficient.
- Assistance actions do not automatically activate accounts or assign roles/access.
- DISABLED and SUSPENDED account restrictions cannot be bypassed.

15. Notifications

Notifications should be considered for the following events:

- Assistance case opened.
- Additional information requested.
- Reminder before waiting period expiry.
- Case approved.
- Case rejected.
- Token issued.
- New email verification succeeded.
- New email verification failed.
- Case expired or closed.

Notifications must not contain OTPs, tokens or sensitive identity information.

16. UI Separation

Registration Management must provide two separate workspaces.

Registration Review

For normal registration review.

Bantuan Penyelesaian Pendaftaran Method A

Displays only assistance cases that have actually been opened.

The Admin must not automatically see identity correction or assistance approval panels merely because a Method A registration record is opened.

17. Process Restrictions

Assistance approval must not automatically:

- Change email status to VERIFIED.
- Change National ID or WhatsApp status to VERIFIED.
- Activate the account.
- Assign roles or access.
- Set or change a password.
- Reactivate a DISABLED or SUSPENDED account.

These actions remain subject to their respective lifecycle and policies.

18. QA Acceptance Criteria

QA must cover at least the following:

1. An eligible Method A registration can have an assistance case opened.
2. Method B cannot use this process.
3. PENDING_REVIEW cannot use this process.
4. ACTIVE and SUSPENDED accounts are ineligible.
5. A registration cannot have two active assistance cases.
6. Path A requires correction to be recorded as UNVERIFIED.
7. Path B requires a recorded reason.
8. Both paths require applicant ownership verification.
9. The same Admin can open and approve a case.
10. An Admin without the required authority cannot manage the case.
11. An awaiting-information case can be extended with a reason.
12. An expired case cannot use an assistance token.
13. A token can only be used once.
14. A token cannot be used for login or Password Reset.
15. A new email becomes VERIFIED only after successful OTP verification.
16. Conflicting email or identity values prevent automatic processing.
17. A rejected case cannot issue a token.
18. No automatic account activation or access assignment occurs.
19. All actions are recorded in the audit trail.
20. A case can become COMPLETED only after successful new email verification.

All new tests must begin with NOT RUN until actually executed.

19. Related Documents and Systems

This specification must be reconciled with:

- MASTER_DECISION_REGISTER.md
- OPEN_DECISIONS_REGISTER.md
- REGISTRATION-TO-USER-LIFECYCLE-SPEC.md
- AUTH.md
- UAC documentation
- Registration Management documentation
- Account Lifecycle documentation
- TEST-CASE-CATALOG.md
- TEST-EXECUTION-LOG.md

Existing token mechanisms and migrations must be reviewed before database changes are proposed.

Existing REC-001 to REC-009 tests continue to cover user-facing registration continuation. They must not be merged or renamed as Admin assistance tests.

20. Technical Items Requiring Verification

The following items require technical review before implementation:

1. Assistance case database structure and relationship with user_registration_reviews.
2. Whether the existing token mechanism can safely support METHOD_A_EMAIL_CHANGE.
3. Email replacement without losing identity history.
4. Reuse policy for previously used email addresses.
5. Minimum evidence and methods for applicant ownership verification.
6. Registration status transition after new email verification.
7. Configuration of waiting periods, reminders and extensions.
8. Migration requirements and compatibility with existing Method A records.

No code, database or test status is considered completed solely because this specification has been drafted.

---


## 21. Technical Architecture and Implementation Design

### 21.1 Architecture Principles

The Method A Registration Verification Assistance process must use dedicated case management and verification records.

It must remain separate from:

- Normal Method A registration OTP verification.
- Method B registration.
- Admin-Assisted Account Recovery.
- Password Reset.
- Normal authenticated-user email change.
- Account activation and role assignment.

Existing cryptographic utilities may be reused where appropriate. Existing business workflows must not be reused if their side effects conflict with this specification.

The proposed architecture consists of four dedicated tables:

1. `method_a_registration_assistance_cases`
2. `method_a_registration_assistance_events`
3. `method_a_assistance_tokens`
4. `method_a_assistance_email_otps`

The existing `users`, `user_registration_reviews`, `user_auth_identities`, `user_credentials` and `audit_logs` tables remain authoritative for their respective data.

No implementation or migration is authorized by this design section alone.

### 21.2 Case Record

`method_a_registration_assistance_cases` represents one assistance request linked to one original registration.

The proposed logical fields are:

- `case_id`
- `user_id`
- `case_status`
- `assessment_path`
- `opened_by`
- `opened_at`
- `assigned_admin_id`
- `decision_by`
- `decision_at`
- `decision_reason`
- `information_requested`
- `information_requested_at`
- `information_due_at`
- `completed_at`
- `closed_by`
- `closed_at`
- `closed_reason`
- `created_at`
- `updated_at`

The final SQL types, constraints and indexes must be determined during migration design.

The case must reference the original user registration. It must not create a replacement user or a second registration record.

Only one active case may exist for a registration.

The active-case uniqueness rule must cover:

- OPEN
- UNDER_ASSESSMENT
- AWAITING_INFORMATION
- APPROVED

The following statuses are terminal:

- REJECTED
- EXPIRED
- COMPLETED
- CLOSED

A new case may be opened after REJECTED or EXPIRED, subject to Admin review of the previous case history.

A new case must retain a traceable relationship to previous cases. The relationship may be represented through an explicit previous-case reference or an equivalent case-history relationship.

A terminal case must never be reopened by changing its status directly.

### 21.3 Case Event History

`method_a_registration_assistance_events` stores the domain-specific history of each case.

Proposed logical fields:

- `event_id`
- `case_id`
- `actor_user_id`
- `event_type`
- `previous_status`
- `new_status`
- `event_reason`
- `event_metadata`
- `created_at`

Events must cover at least:

- CASE_OPENED
- ASSESSMENT_STARTED
- ASSESSMENT_PATH_SELECTED
- IDENTITY_CORRECTION_RECORDED
- OWNERSHIP_VERIFIED
- INFORMATION_REQUESTED
- INFORMATION_SUBMITTED
- INFORMATION_DEADLINE_EXTENDED
- CASE_APPROVED
- CASE_REJECTED
- CASE_EXPIRED
- CASE_CLOSED
- TOKEN_ISSUED
- TOKEN_INVALIDATED
- REPLACEMENT_EMAIL_SUBMITTED
- EMAIL_OTP_ISSUED
- EMAIL_OTP_FAILED
- EMAIL_VERIFIED
- CASE_COMPLETED

Event history is append-only through normal application operations.

An event must not contain:

- Raw National ID.
- Raw WhatsApp number.
- Plaintext OTP.
- Plaintext assistance token.
- Plaintext replacement email address.
- Password or credential material.

The case event history supplements the global audit log. Security-sensitive Admin actions and significant state changes must also be recorded in `audit_logs`.

The two records serve different purposes:

- Case events provide the complete assistance timeline.
- Global audit logs provide the application's security and accountability trail.

Both must be written consistently with the relevant operation.

### 21.4 Case Status Transition Rules

The backend must enforce the following transition rules.

| Current status | Permitted next status |
|---|---|
| OPEN | UNDER_ASSESSMENT, AWAITING_INFORMATION, REJECTED, CLOSED |
| UNDER_ASSESSMENT | AWAITING_INFORMATION, APPROVED, REJECTED, CLOSED |
| AWAITING_INFORMATION | UNDER_ASSESSMENT, EXPIRED, CLOSED |
| APPROVED | COMPLETED, CLOSED |
| REJECTED | None |
| EXPIRED | None |
| COMPLETED | None |
| CLOSED | None |

Additional rules:

1. APPROVED requires a completed assessment, ownership verification, an assessment path and a recorded decision reason.
2. REJECTED requires a mandatory reason.
3. CLOSED requires an Admin identity and a mandatory closure reason.
4. EXPIRED is an automatic transition after the information deadline, where no valid extension or applicant response has been recorded.
5. COMPLETED is permitted only after successful replacement-email OTP verification.
6. An expired or rejected case cannot issue or consume an assistance token.
7. Closing an approved case invalidates all outstanding tokens and OTP requests associated with that case.
8. Case status changes must be atomic with their event and audit records.

### 21.5 Assessment Path Enforcement

The backend must explicitly record one of:

- CORRECTION_REQUIRED
- NO_CORRECTION_REQUIRED

For CORRECTION_REQUIRED:

- The required identity correction must be recorded.
- The previous identity record must remain available as history.
- A replacement identity record must remain UNVERIFIED.
- The correction operation must not imply ownership verification.

For NO_CORRECTION_REQUIRED:

- The Admin must record why existing identity information is acceptable.
- The system must not silently treat the existing identity as VERIFIED.

Both paths require independent applicant ownership verification.

The existing identity correction implementation may provide reusable validation and cryptographic utilities, but its current workflow must be reviewed before reuse. The new case must explicitly record which assessment path was selected and whether its requirements were completed.

### 21.6 Waiting Period and Expiry

The default applicant-information waiting period is 14 days.

The waiting period begins when the case enters AWAITING_INFORMATION.

The system must store the actual deadline in `information_due_at`.

The configured default must not retroactively change an existing case deadline.

An Admin may extend the deadline only while the case is AWAITING_INFORMATION.

Every extension requires:

- Admin identity.
- Mandatory extension reason.
- Previous deadline.
- New deadline.
- Extension timestamp.

The extension and its event record must be atomic.

Reminders should be sent before the deadline using configurable notification timing.

When the deadline passes without a valid response, the case becomes EXPIRED.

Case expiry must not delete or automatically cancel the original user registration.

The following are separate concepts and must not be conflated:

- Expiry of the original email identity reservation.
- Expiry of the original registration email claim.
- Expiry of the overall registration draft.
- Expiry of the assistance case.
- Expiry of an assistance token.
- Expiry of an email OTP.

An expired original email reservation alone must not automatically disqualify the applicant.

Eligibility must consider registration history, identity history, ownership verification, account state and conflicting claims.

The effect of an expired registration draft on assistance eligibility remains subject to explicit policy and ODR reconciliation. The existing draft-expiry helper must not be invoked blindly if it would automatically disqualify an otherwise eligible assistance applicant.

### 21.7 Assistance Token

`method_a_assistance_tokens` stores dedicated, case-bound assistance tokens.

Proposed logical fields:

- `token_id`
- `case_id`
- `user_id`
- `token_hash`
- `hash_key_version`
- `expires_at`
- `created_by`
- `consumed_at`
- `invalidated_at`
- `created_at`

Requirements:

1. The raw token must be generated using a cryptographically secure random generator.
2. Only the token hash may be stored.
3. Hashing must use domain separation specific to Method A registration assistance.
4. The token must be bound to both the case and the original user.
5. The token must be single-use.
6. The token must have a configurable or explicitly approved lifetime.
7. Token issuance must have rate limits.
8. Only one active token may exist per case.
9. A new token issuance must invalidate the previous active token.
10. A rejected, expired, completed or closed case must not accept a token.
11. Token consumption must be atomic with the authorized operation.
12. Raw tokens must never appear in logs, audit records or notifications.

The token purpose is:

`METHOD_A_EMAIL_CHANGE`

The token authorizes only the replacement-email process.

It must never authorize:

- Login.
- Password creation or reset.
- Account activation.
- Role assignment.
- Access assignment.
- Account reactivation.

The existing `admin_assisted_recovery_tokens` table must not be reused because its current purpose is password setup and recovery.

### 21.8 Replacement Email Identity

A replacement email must be represented by a new `user_auth_identities` record.

The original email identity must remain in the identity history.

The replacement process must not overwrite the original identity row.

The replacement identity must:

- Belong to the original `user_id`.
- Use identity type EMAIL.
- Use identity scope GLOBAL.
- Store the normalized email hash.
- Store the encrypted email value.
- Use the existing supported HMAC and encryption key-version conventions.
- Remain PENDING until successful OTP verification.
- Become VERIFIED only after successful OTP verification.

The existing unique active identity index must prevent a replacement email from being reserved by another active identity.

The system must check for conflicts against:

- Existing VERIFIED email identities.
- Existing PENDING email identities.
- Existing user email values.
- Active registration email claims.
- Other incomplete registrations.
- Previously used identities subject to the applicable reuse policy.

The system must not automatically transfer an email address between accounts.

The existing `registration_draft_email_claims` table is bound to the original registration identity and must not be reassigned to a different identity.

The replacement-email process must not modify or convert the original email claim merely to bypass its expiry or uniqueness rules.

Whether a separate replacement-email claim record is necessary must be determined during migration design. The existing active identity reservation may be sufficient if its lifecycle, expiry and retry behaviour are correctly enforced.

### 21.9 Dedicated Email OTP

`method_a_assistance_email_otps` stores OTP requests for replacement-email verification.

Proposed logical fields:

- `otp_id`
- `case_id`
- `user_id`
- `identity_id`
- `otp_hash`
- `otp_hash_key_version`
- `expires_at`
- `attempt_count`
- `max_attempts`
- `last_sent_at`
- `consumed_at`
- `invalidated_at`
- `created_at`

The OTP record must reference the replacement email identity and the assistance case.

The replacement email destination must be resolved from the associated encrypted identity record. The OTP table must not unnecessarily duplicate plaintext or encrypted PII.

Requirements:

1. OTP must be six digits.
2. OTP lifetime must follow the approved OTP policy.
3. Maximum attempts must be enforced.
4. Resend cooldown must be enforced.
5. Rate limits must apply per case, user and destination as appropriate.
6. Only one active OTP may exist per case.
7. A replacement-email change must invalidate any previous active OTP for that case.
8. OTP must be stored as a hash only.
9. OTP hashing must use a dedicated purpose string, `METHOD_A_EMAIL_CHANGE`.
10. OTP verification must use constant-time comparison.
11. Invalid, expired, consumed or invalidated OTPs must be rejected.
12. Successful verification must consume the OTP atomically with the identity update and case completion.

The existing `hashOtp`, `constantTimeEqual`, `generateOtp`, `encryptValue` and email normalization utilities may be reused after confirming their current interfaces and security properties.

The generic `auth_otp_requests` table must not be extended casually for this purpose. Its current purpose constraint and registration completion guards are specific to the existing authentication workflows.

The existing `user_email_change_otp_requests` table may be used as a design reference for OTP metadata and constraints, but its request relationship must not be reused as the Method A case relationship.

### 21.10 Replacement Email Verification Operation

The dedicated verification operation must perform the following logical sequence:

1. Validate the assistance token.
2. Confirm that the token is unused, unexpired and linked to the correct case and user.
3. Confirm that the case remains APPROVED.
4. Confirm that the case has not been closed or invalidated.
5. Validate and normalize the replacement email.
6. Check email uniqueness and conflict rules.
7. Create or reserve the replacement email identity as PENDING.
8. Issue a dedicated replacement-email OTP.
9. Verify the submitted OTP.
10. Mark the replacement email identity VERIFIED.
11. Consume the OTP and assistance token according to the approved token-consumption design.
12. Mark the assistance case COMPLETED.
13. Record case events and global audit records.

The operation must be atomic wherever multiple database writes form one logical state change.

If a required guarded update changes zero rows, the operation must fail without leaving partial identity, token, OTP or case updates.

The existing `verifyRegistrationOtp()` function must not be called for this operation.

That function performs additional registration lifecycle actions, including:

- Updating `users.email`.
- Changing registration status to PENDING_REVIEW.
- Converting the original registration email claim.
- Consuming a REGISTER OTP.

Those side effects are not authorized by this assistance process.

### 21.11 ODR-017 Implementation Blocker

The current database implementation contains a registration OTP completion guard and a registration status transition guard.

The existing Method A flow expects:

`AWAITING_EMAIL_VERIFICATION` → `PENDING_REVIEW`

after normal registration email verification.

The approved Method A assistance policy requires replacement-email verification to complete without automatically changing registration or account status.

This creates a lifecycle conflict that must be resolved before implementation.

The dedicated assistance OTP flow must not bypass database guards through an unreviewed direct update.

The following items must remain unresolved until ODR-017 is decided:

- Whether successful replacement-email verification leaves registration status unchanged.
- How the registration workflow subsequently recognizes the verified replacement email.
- Whether a distinct registration transition or review event is required.
- How existing registration OTP guards should distinguish normal registration verification from assistance verification.
- Whether existing registration email claim semantics require a controlled extension.

ODR-017 remains OPEN.

No migration, trigger modification or implementation may be treated as approved until this conflict is resolved and all affected lifecycle documents are reconciled.

### 21.12 Admin Authorization and Scope

Every Admin case operation must be authorized by the backend.

The backend must verify:

- The authenticated session is valid.
- The actor has an eligible Admin role.
- The actor has authority over the registration's country or organizational scope.
- The requested operation is permitted for the case's current status.
- The actor is not operating outside the assigned scope.

The Single Admin Approval policy remains in force.

The same authorized Admin may open, assess, verify ownership and decide the case.

The interface must not be treated as an authorization boundary.

Existing registration routes and Admin session guards must be reviewed before reuse. The existing handler's authorization behaviour must be reconciled with the current UAC matrix.

No assistance endpoint may rely solely on a hidden UI control or a client-supplied role or country identifier.

### 21.13 Applicant API and Admin API Design

The following are logical API operations, not final route commitments.

Admin operations:

- List assistance cases.
- Retrieve case details and history.
- Open a case for an eligible registration.
- Start or continue assessment.
- Record the assessment path.
- Record identity correction completion.
- Record ownership verification.
- Request additional information.
- Extend the information deadline with a reason.
- Approve a case.
- Reject a case with a reason.
- Close a case with a reason.
- Issue or reissue an assistance token.

Applicant operations:

- Validate an assistance token.
- Submit a replacement email.
- Request or resend a replacement-email OTP.
- Verify the replacement-email OTP.

All operations must validate the case, token, identity and current lifecycle state on the server.

Case identifiers or user identifiers supplied by clients must never be accepted as proof of authorization.

### 21.14 Notifications

Notifications should be generated from committed case events.

At minimum, consider:

- Case opened.
- Information requested.
- Deadline reminder.
- Deadline extended.
- Case approved.
- Case rejected.
- Case closed.
- Replacement-email verification requested.
- Replacement email successfully verified.
- Case expired.

Notification delivery failure must not silently reverse a committed case decision.

Notifications must never include raw OTPs, tokens, passwords or unnecessary identity information.

### 21.15 Technical Findings and Reuse Decisions

The following findings are confirmed from the current repository review:

1. `user_auth_identities` stores email identity history, hash, encrypted value, verification status and expiry.
2. Active PENDING and VERIFIED identities are protected by a unique index.
3. `registration_draft_email_claims` is linked to the original identity through `identity_id` and has its own claim lifecycle.
4. `auth_otp_requests` restricts OTP purposes to REGISTER, LOGIN, VERIFY_IDENTITY and RESET_PASSWORD.
5. Normal registration OTP verification performs registration status and email-claim transitions.
6. `admin_assisted_recovery_tokens` is designed for password setup and recovery, not email replacement.
7. `user_email_change_otp_requests` demonstrates a separate OTP workflow with request binding, destination hash, OTP hash, key versions, expiry and attempt limits.
8. Existing cryptographic utilities provide reusable OTP generation, hashing, constant-time comparison, HMAC hashing and encryption functions.
9. Existing registration identity correction retains the old identity as REVOKED history and inserts a replacement as UNVERIFIED.
10. Existing registration expiry logic can expire the original registration draft and its associated email claim. It must not be reused blindly for assistance eligibility.
11. Existing database guards enforce normal Method A registration transitions and must be reconciled with ODR-017 before implementation.

These findings do not establish that the new assistance workflow has been implemented or tested.

### 21.16 Implementation Readiness Checklist

Before migration design:

- [ ] Resolve ODR-017.
- [ ] Confirm registration-draft expiry eligibility policy for assistance.
- [ ] Confirm replacement-email claim and identity lifecycle.
- [ ] Confirm case-to-registration relationship and historical case linkage.
- [ ] Confirm Admin country and organizational scope enforcement.
- [ ] Confirm token lifetime and rate limits.
- [ ] Confirm OTP lifetime, resend cooldown and rate limits.
- [ ] Confirm notification timing and delivery behaviour.
- [ ] Confirm atomicity requirements and database guards.
- [ ] Reconcile AUTH, UAC, registration lifecycle and account lifecycle documents.

Before implementation:

- [ ] Approve the final schema and migration design.
- [ ] Approve the API contracts.
- [ ] Approve the case state machine.
- [ ] Define security and audit acceptance criteria.
- [ ] Add migration and rollback/recovery considerations.
- [ ] Add unit, integration and end-to-end tests.
- [ ] Keep all new tests marked NOT RUN until executed.

No implementation, migration or QA completion is implied by this technical design.

---



Document status: DRAFT — DESIGN CONSOLIDATION

This specification must be reconciled with existing policy documents and implementation before being finalized.
