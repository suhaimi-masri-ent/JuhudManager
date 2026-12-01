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

Document status: DRAFT — DESIGN CONSOLIDATION

This specification must be reconciled with existing policy documents and implementation before being finalized.
