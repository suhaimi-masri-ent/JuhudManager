# JuhudManager V2 — Test Case Catalog

## 1. Purpose

This catalog defines the test cases used to verify JuhudManager V2 functionality, business rules, security controls and data integrity.

It is the central reference for Developers, QA Testers and Release Reviewers.

Each test case must have a unique ID.

Test cases must be updated when approved requirements or implementation behaviour changes.

---

## 2. Test Case Execution Rules

Every test execution must record:

- Test Case ID
- Execution date and time
- Tester reference
- Environment
- Application version or commit SHA
- Test account reference
- Preconditions
- Actual input used
- Actual result
- PASS / FAIL / BLOCKED / NOT RUN / NOT APPLICABLE
- Evidence reference
- Related Issue or Pull Request

A test case definition is not proof that the test has been executed.

Source-code inspection, automated test execution, UI testing and production verification are different forms of evidence and must be identified separately.

---

## 3. Test Data and Account Conventions

Use controlled test accounts and isolated test fixtures.

Suggested test account references:

| Reference | Purpose |
|---|---|
| QA-SA-001 | Super Admin test account |
| QA-CA-MY-001 | Malaysia Country Admin test account |
| QA-CA-JP-001 | Japan Country Admin test account |
| QA-USER-001 | Standard user test account |
| QA-USER-002 | Second standard user for ownership tests |
| QA-REG-001 | New registration test account |
| QA-REG-002 | Duplicate registration test account |
| QA-REG-003 | Registration recovery test account |
| QA-LIMITED-001 | Under Review / Limited access test account |

These are test references, not actual account credentials.

Use synthetic email addresses and approved test fixtures.

Do not use another person's real National ID number, WhatsApp number or personal information.

Never include passwords, OTP values, full National ID numbers or authentication secrets in test evidence.

---

## 4. Test Result Definitions

| Result | Meaning |
|---|---|
| PASS | Actual result matches expected result |
| FAIL | Actual result differs from expected result |
| BLOCKED | Test cannot proceed due to a dependency |
| NOT RUN | Test has not been executed |
| NOT APPLICABLE | Test is outside the applicable scope |

A test must not be marked PASS merely because the relevant source code exists.

---

## 5. Condition and Boolean Definitions

Test cases must define the meaning of TRUE and FALSE in their own context.

Example: Email existence check.

| Condition | Meaning | Expected Behaviour |
|---|---|---|
| Email exists = TRUE | Email is already registered | Apply duplicate-registration policy |
| Email exists = FALSE | Email is not registered | Allow eligible registration flow |

Example: User ownership check.

| Condition | Meaning | Expected Behaviour |
|---|---|---|
| Owner check = TRUE | Resource belongs to authenticated user | Allow eligible operation |
| Owner check = FALSE | Resource belongs to another user | Reject operation |

Important:

- TRUE does not always mean allow.
- FALSE does not always mean reject.
- Expected behaviour depends on the business rule.
- Each test case must state the correct expected result explicitly.

---

# 6. Registration Tests

## REG-001 — New Registration with Valid Email

**Priority:** High  
**Type:** Positive / Functional

Preconditions:

- Email address has not been registered.
- Registration is enabled.
- Required services are available.

Test data:

- Account reference: QA-REG-001
- Email: unique synthetic test email
- Password: valid password meeting the current password policy

User actions:

1. Open the registration page.
2. Enter the email address.
3. Enter a valid password.
4. Submit the registration form.

Expected result:

- Request is processed successfully.
- A registration draft or corresponding registration record is created according to the approved flow.
- The correct email verification process is initiated.
- No duplicate user or identity claim is created.

Record:

- Registration reference
- Response status
- Resulting registration status
- Relevant audit event

---

## REG-002 — Registration with Existing Email

**Priority:** High  
**Type:** Negative / Duplicate

Preconditions:

- Email address is already associated with an existing account or registration.

Test data:

- Existing account reference: QA-USER-001
- Reused email: controlled test email

User actions:

1. Open registration.
2. Enter the existing email.
3. Submit the form.

Expected result:

- Duplicate-registration safeguards are applied.
- No unintended second account is created.
- No unauthorized access to the existing account is granted.
- Response does not expose sensitive account information.

---

## REG-003 — Registration with Invalid Email Format

**Priority:** Medium  
**Type:** Negative / Validation

Test data:

- `invalid-email`
- `user@`
- `@example.test`

User actions:

1. Enter an invalid email format.
2. Submit registration.

Expected result:

- Invalid input is rejected.
- No valid registration is created.
- Validation feedback is provided.

---

## REG-004 — Registration with Missing Required Fields

**Priority:** Medium  
**Type:** Negative / Validation

Test data:

- Missing email
- Missing password
- Empty required fields

User actions:

1. Leave a required field empty.
2. Submit registration.

Expected result:

- Required-field validation is enforced.
- No incomplete invalid account is activated.
- Appropriate validation feedback is provided.

---

## REG-005 — Registration with Password Below Minimum Length

**Priority:** High  
**Type:** Negative / Security

Preconditions:

- Current minimum password length is 12 characters.

Test data:

- Password shorter than 12 characters.

User actions:

1. Enter a valid email.
2. Enter a password shorter than the minimum.
3. Submit registration.

Expected result:

- Password is rejected.
- No password is accepted or stored in an unsafe form.
- Validation feedback is provided.

---

## REG-006 — Registration with Valid Password

**Priority:** High  
**Type:** Positive / Security

Test data:

- Password meeting the minimum length of 12 characters.

User actions:

1. Enter valid registration details.
2. Submit registration.

Expected result:

- Password validation passes.
- Password handling follows the approved secure password-storage policy.
- Password is never exposed in API responses or logs.

---

## REG-007 — Repeated Registration Submission

**Priority:** High  
**Type:** Negative / Idempotency

Preconditions:

- A valid registration request has already been submitted.

User actions:

1. Submit the same registration request.
2. Repeat the submission using the same idempotency key, where applicable.
3. Inspect resulting records.

Expected result:

- Repeated submission does not create unintended duplicate records.
- Idempotency behaviour follows the API contract.
- Original registration state is preserved or returned as specified.

---

## REG-008 — Registration Submission with Changed Payload

**Priority:** High  
**Type:** Negative / Idempotency

Preconditions:

- An idempotency key has already been used.

User actions:

1. Submit a registration request.
2. Reuse the same idempotency key with a materially different payload.

Expected result:

- Changed payload is not silently treated as the original request.
- Request follows the documented idempotency conflict policy.
- No unintended registration or identity claim is created.

---

# 7. Email OTP Tests

## OTP-001 — Valid OTP Verification

**Priority:** High  
**Type:** Positive / Authentication

Preconditions:

- A valid OTP has been issued.
- OTP is within its validity period.

User actions:

1. Open the email verification screen.
2. Enter the correct OTP.
3. Submit verification.

Expected result:

- OTP is accepted.
- Email verification state is updated correctly.
- Registration continues according to the approved workflow.

---

## OTP-002 — Incorrect OTP

**Priority:** High  
**Type:** Negative / Security

User actions:

1. Enter an incorrect OTP.
2. Submit verification.

Expected result:

- OTP verification fails.
- Email is not marked as verified.
- Failed attempt handling follows the security policy.

---

## OTP-003 — Expired OTP

**Priority:** High  
**Type:** Boundary / Security

Preconditions:

- OTP has passed its five-minute validity period.

User actions:

1. Enter the expired OTP.
2. Submit verification.

Expected result:

- OTP is rejected.
- Email remains unverified.
- User is guided to request a new OTP where permitted.

---

## OTP-004 — Maximum OTP Attempts

**Priority:** High  
**Type:** Boundary / Security

Preconditions:

- OTP attempt limit is five attempts.

User actions:

1. Submit incorrect OTP values.
2. Repeat until the configured maximum is reached.
3. Attempt another verification.

Expected result:

- Maximum attempt policy is enforced.
- Further attempts are rejected or restricted according to policy.
- Security events are recorded where required.

---

## OTP-005 — OTP Resend Cooldown

**Priority:** Medium  
**Type:** Boundary / Security

Preconditions:

- OTP resend cooldown is 60 seconds.

User actions:

1. Request an OTP.
2. Attempt to request another OTP before 60 seconds.
3. Wait until the cooldown expires.
4. Request another OTP.

Expected result:

- Early resend is restricted.
- Resend is permitted after the cooldown expires.
- Previous OTP handling follows the approved policy.

---

## OTP-006 — OTP Cannot Be Reused

**Priority:** High  
**Type:** Negative / Security

Preconditions:

- OTP has already been successfully consumed.

User actions:

1. Submit the same OTP again.

Expected result:

- Consumed OTP is rejected.
- Verification is not repeated.
- No duplicate verification side effect occurs.

---

# 8. Registration Recovery Tests

## REC-001 — Recovery Request with Existing Incomplete Registration

**Priority:** High  
**Type:** Positive / Recovery

Preconditions:

- An incomplete registration exists.
- The test user can access the registered email.

User actions:

1. Open Registration Recovery.
2. Enter the original email address.
3. Submit the request.

Expected result:

- Recovery process follows the approved email verification procedure.
- Existing registration can be identified safely.
- No new unrelated registration is created.

---

## REC-002 — Recovery OTP Verification

**Priority:** High  
**Type:** Positive / Authentication

User actions:

1. Request registration recovery.
2. Receive the recovery OTP.
3. Enter the valid OTP.
4. Submit verification.

Expected result:

- Recovery verification succeeds.
- Ownership verification is enforced.
- The recovery process continues.

---

## REC-003 — Recovery with Incorrect OTP

**Priority:** High  
**Type:** Negative / Security

User actions:

1. Request recovery.
2. Enter an incorrect OTP.

Expected result:

- Recovery verification fails.
- Existing registration remains protected.
- Attempt limits are enforced.

---

## REC-004 — Recovery with Expired OTP

**Priority:** High  
**Type:** Boundary / Security

Preconditions:

- Recovery OTP has exceeded its validity period.

User actions:

1. Enter expired OTP.
2. Submit verification.

Expected result:

- Recovery verification is rejected.
- A new OTP may be requested subject to cooldown and rate limits.

---

## REC-005 — Registration Progress Display

**Priority:** High  
**Type:** Functional

Preconditions:

- Recovery verification has succeeded.

User actions:

1. Continue the recovery flow.
2. View Registration Progress.

Expected result:

- The correct existing registration progress is displayed.
- Status information corresponds to the existing registration.
- Sensitive information is not unnecessarily exposed.

---

## REC-006 — Continue Original Registration

**Priority:** Critical  
**Type:** Integration / Data Integrity

Preconditions:

- An incomplete registration exists.
- Recovery verification has succeeded.

User actions:

1. Select Continue Registration.
2. Complete the next permitted step.
3. Inspect resulting records.

Expected result:

- Original registration is resumed.
- A second unintended user account is not created.
- Existing registration history is preserved.
- Identity ownership rules remain enforced.

---

## REC-007 — Refresh During Recovery

**Priority:** Medium  
**Type:** Functional / Regression

User actions:

1. Start recovery.
2. Refresh the page during the permitted recovery stage.
3. Continue the process.

Expected result:

- Recovery state behaves according to the documented session and token policy.
- No unauthorized continuation occurs.
- No duplicate registration is created.

---

## REC-008 — Recovery for Unknown Email

**Priority:** High  
**Type:** Negative / Privacy

User actions:

1. Open Registration Recovery.
2. Enter an email with no eligible registration.
3. Submit the request.

Expected result:

- Response does not reveal unnecessary information about registered users.
- No unauthorized recovery session is created.
- Rate limits are enforced.

---

## REC-009 — Repeated Recovery Requests

**Priority:** Medium  
**Type:** Boundary / Security

User actions:

1. Request recovery.
2. Repeat recovery requests within the configured cooldown.
3. Repeat after the cooldown.

Expected result:

- Recovery request limits are enforced.
- Duplicate recovery records are not created unintentionally.
- Existing registration remains consistent.


# 8A. Method A Registration Verification Assistance Tests

These tests cover Bantuan Penyelesaian Pendaftaran Method A.

They are separate from ordinary Registration Recovery tests and ODR-016 Admin-Assisted Account Recovery.

## MAA-001 — Eligible Method A Registration

**Priority:** High  
**Type:** Positive / Eligibility

Preconditions:

- Registration method is `METHOD_A` or `LEGACY`.
- Registration status is `AWAITING_EMAIL_VERIFICATION`.
- Account status is `DISABLED`.
- No active password credential exists.

Expected result:

- An authorized Admin can open an assistance case.
- The original registration is preserved.
- The case is linked to the correct registration.

## MAA-002 — Method B Registration Excluded

**Priority:** High  
**Type:** Negative / Authorization

Expected result:

- Method B registration cannot enter this assistance process.
- No assistance case is created.
- The rejection is recorded where required.

## MAA-003 — Ineligible Registration Status

**Priority:** High  
**Type:** Negative / Eligibility

Test registrations with:

- `PENDING_REVIEW`
- `ACTIVE`
- `SUSPENDED`
- Any status other than `AWAITING_EMAIL_VERIFICATION`

Expected result:

- Assistance is rejected.
- No registration or account status is changed.

## MAA-004 — Active Password Credential Exclusion

**Priority:** High  
**Type:** Negative / Security

Precondition:

- An otherwise eligible registration has an active password credential.

Expected result:

- Assistance cannot proceed.
- Existing credentials are not modified.

## MAA-005 — Unauthorized Admin Access

**Priority:** High  
**Type:** Negative / Authorization

Expected result:

- An Admin without the applicable authorization or country/organizational scope cannot open, assess or decide the case.
- No unauthorized identity changes occur.

## MAA-006 — Single Active Assistance Case

**Priority:** High  
**Type:** Boundary / Data Integrity

User actions:

1. Open an assistance case.
2. Attempt to open another case for the same registration while the first case remains active.

Expected result:

- Only one active assistance case exists for the registration.
- Duplicate active cases are prevented.
- Existing case history is preserved.

## MAA-007 — Correction Required Assessment

**Priority:** High  
**Type:** Positive / Identity Management

Admin actions:

1. Select `CORRECTION_REQUIRED`.
2. Record the correction reason.
3. Perform the authorized identity correction.

Expected result:

- The correction is recorded in the case history.
- Previous identity history is preserved.
- Corrected identity records remain `UNVERIFIED`.
- Correction does not itself establish applicant ownership.

## MAA-008 — No Correction Required Assessment

**Priority:** High  
**Type:** Positive / Assessment

Admin actions:

1. Select `NO_CORRECTION_REQUIRED`.
2. Record the assessment reason and verification method.

Expected result:

- The assessment outcome is recorded.
- Existing identity records are not unnecessarily replaced.
- Applicant ownership verification remains a separate requirement.

## MAA-009 — Ownership Verification Evidence

**Priority:** High  
**Type:** Security / Audit

Admin actions:

1. Perform the applicable ownership verification.
2. Record the verification method, reason and outcome.

Expected result:

- Ownership verification cannot be approved without the required evidence and recorded outcome.
- The responsible Admin and timestamp are recorded.
- Sensitive evidence is protected from unauthorized disclosure.

## MAA-010 — Single Admin Approval

**Priority:** High  
**Type:** Positive / Authorization

Expected result:

- The same authorized Admin may open, assess, verify ownership and approve or reject the case.
- A second Admin is not mandatory under the current policy.
- Every action is separately auditable.

## MAA-011 — Default Waiting Period

**Priority:** High  
**Type:** Boundary / Configuration

Expected result:

- The default applicant-information waiting period is 14 days.
- The configured period is applied consistently.
- The expiry date is recorded and displayed correctly.

## MAA-012 — Waiting Period Extension

**Priority:** High  
**Type:** Positive / Audit

Admin actions:

1. Open a case awaiting applicant information.
2. Extend the waiting period.
3. Submit the extension reason.

Expected result:

- Extension is permitted only while the case is awaiting applicant information.
- A reason is mandatory.
- Previous and new expiry dates, actor and timestamp are audited.

## MAA-013 — Invalid Waiting Period Extension

**Priority:** High  
**Type:** Negative / State Validation

Attempt to extend a case that is already approved, rejected, expired or otherwise no longer awaiting applicant information.

Expected result:

- Extension is rejected.
- Existing case status and expiry history remain unchanged.

## MAA-014 — Applicant Information Reminders

**Priority:** Medium  
**Type:** Notification

Expected result:

- Reminders are scheduled before the configured expiry.
- Reminder delivery is recorded.
- Reminders do not extend the waiting period automatically.

## MAA-015 — Inactivity Expiry

**Priority:** High  
**Type:** Lifecycle / Data Integrity

Precondition:

- Applicant information is not received before the case expiry.

Expected result:

- The assistance case expires.
- The original registration is not deleted.
- Registration and account statuses are not changed automatically.
- Expiry is auditable and idempotent.

## MAA-016 — Replacement Email Verification

**Priority:** High  
**Type:** Positive / OTP Security

Expected result:

- Replacement-email verification is available only after the required assistance approval.
- The proposed token purpose `METHOD_A_EMAIL_CHANGE` is bound to the intended transaction.
- The new email remains unverified until successful OTP verification.
- OTP expiry, attempt limits, resend cooldown and one-time use are enforced.

## MAA-017 — Unverified Replacement Email Cannot Complete Verification

**Priority:** High  
**Type:** Negative / Security

Expected result:

- An incorrect, expired, reused or purpose-mismatched OTP is rejected.
- The replacement email does not become `VERIFIED`.
- No registration activation or credential change occurs.

## MAA-018 — Assistance Approval Does Not Activate Account

**Priority:** Critical  
**Type:** Negative / Account Lifecycle

Expected result:

Assistance approval alone does not:

- Verify the replacement email.
- Verify National ID or WhatsApp.
- Activate or reactivate the account.
- Set or replace a password.
- Assign a role or access level.
- Bypass disabled or suspended account restrictions.

## MAA-019 — Conflicting Email or Identity Claim

**Priority:** Critical  
**Type:** Negative / Security

Precondition:

- The proposed replacement email or identity is associated with a conflicting claim.

Expected result:

- The claim is not transferred automatically.
- The assistance case cannot be approved while the conflict remains unresolved.
- The conflict and investigation outcome are auditable.
- Existing identity ownership is preserved.

## MAA-020 — Assistance Case and Registration Status Separation

**Priority:** High  
**Type:** Data Integrity / Lifecycle

Expected result:

- Assistance case status is stored and managed separately from registration and account status.
- Case transitions do not silently change registration or account status.
- The subsequent Method A registration transition follows the approved lifecycle decision and implementation rules.

## MAA-021 — Separation from ODR-016

**Priority:** High  
**Type:** Scope / Regression

Expected result:

- Method A registration assistance does not invoke or resolve ODR-016.
- Existing-user account or credential recovery remains a separate process.
- No password reset or account recovery capability is implicitly granted by this assistance workflow.


## MAA-022 — New Case After Rejected or Expired Case

**Priority:** High  
**Type:** Lifecycle / Data Integrity

Preconditions:

- An earlier assistance case for the registration is `REJECTED` or `EXPIRED`.

Actions:

1. Review the previous case history.
2. Attempt to open a new assistance case for the same registration.

Expected result:

- A new case may be opened after eligibility and history review.
- The previous case remains unchanged and accessible as historical evidence.
- The new case is linked to the previous case or its history.
- The previous terminal case cannot be reopened or modified.

## MAA-023 — Case Closure Requires Reason

**Priority:** High  
**Type:** Administrative / Audit

Actions:

1. An authorized Admin attempts to close an active case without a reason.
2. Repeat the action with a valid closure reason.

Expected result:

- Closure without a reason is rejected.
- Closure with a valid reason is recorded.
- Actor, timestamp and reason are preserved.
- Outstanding tokens and OTP requests are invalidated.
- The case becomes terminal and cannot be reopened.

## MAA-024 — Assistance Token Binding and Purpose Restriction

**Priority:** Critical  
**Type:** Security / Token Authorization

Test:

- Token used with the wrong case.
- Token used with the wrong user.
- Token used after expiry.
- Token used after consumption.
- Token used after invalidation.
- Token presented to a password setup or reset operation.
- Token presented to an account activation operation.

Expected result:

- Every invalid or mismatched use is rejected.
- The token authorizes only the intended Method A replacement-email process.
- No password, account status, role or access-level changes occur.
- Token values are never exposed in audit logs.

## MAA-025 — Replacement Email Identity and Claim Integrity

**Priority:** Critical  
**Type:** Identity / Data Integrity

Actions:

1. Submit an eligible replacement email.
2. Inspect the original and replacement identity records.
3. Inspect associated email claims before and after verification.

Expected result:

- A separate replacement identity record is created.
- The original identity history is preserved.
- The replacement identity remains `PENDING` until successful OTP verification.
- Conflicting active claims are rejected.
- The original email claim is not silently reassigned.
- No other account's identity ownership is changed.

## MAA-026 — OTP Resend and Replacement Email Change

**Priority:** High  
**Type:** Security / OTP Lifecycle

Actions:

1. Request an OTP for a replacement email.
2. Attempt repeated requests within the cooldown.
3. Change the proposed replacement email through the permitted process.
4. Attempt to use an OTP issued for the previous replacement email.

Expected result:

- Resend cooldown and rate limits are enforced.
- Previous OTP requests are invalidated when required.
- OTP for the previous destination cannot verify the new destination.
- Only the current authorized replacement identity can become `VERIFIED`.

## MAA-027 — Case State Transition Enforcement

**Priority:** Critical  
**Type:** Lifecycle / State Integrity

Test:

- Attempt an invalid case status transition.
- Attempt to extend a case outside `AWAITING_INFORMATION`.
- Attempt to issue a token for a terminal case.
- Attempt to complete a case without successful replacement-email OTP verification.
- Attempt to reopen a terminal case.

Expected result:

- Invalid transitions are rejected by the backend.
- Case history remains consistent.
- No partial token, identity or OTP changes are committed.
- All valid transitions are recorded in case events and audit logs.


---

# 9. Duplicate and Concurrent Registration Tests

## DUP-001 — Same Registration Request Repeated

**Priority:** High  
**Type:** Idempotency

Expected result:

- Duplicate submission follows the documented idempotency contract.
- No unintended duplicate account is created.

## DUP-002 — Same Email Used by Two Registration Attempts

**Priority:** Critical  
**Type:** Concurrency / Data Integrity

Preconditions:

- Two independent clients are available.
- Both submit registration for the same controlled test email.

User actions:

1. Submit registration from Client A.
2. Submit registration from Client B at approximately the same time.
3. Inspect database records and API responses.

Expected result:

- Only the permitted registration outcome is committed.
- Unique constraints and transaction safeguards remain effective.
- No inconsistent identity claims are created.

## DUP-003 — Same National ID Used Concurrently

**Priority:** Critical  
**Type:** Concurrency / Identity Protection

Preconditions:

- Approved synthetic identity fixtures are available.
- Identity registration flow permits this test.

User actions:

1. Submit two registration attempts using the same controlled National ID fixture.
2. Execute requests concurrently.
3. Inspect resulting identity claims.

Expected result:

- Duplicate identity ownership is prevented.
- No two accounts gain the same protected identity claim.
- Conflict handling follows the approved policy.

## DUP-004 — Same WhatsApp Number Used Concurrently

**Priority:** High  
**Type:** Concurrency / Identity Protection

Expected result:

- Identity claim safeguards prevent unauthorized duplicate ownership.
- Result follows the approved identity policy.

## DUP-005 — Concurrent Idempotency Key Reuse

**Priority:** High  
**Type:** Concurrency / API

Expected result:

- Concurrent requests using the same idempotency key do not create unintended duplicate records.
- Request result remains consistent.

## DUP-006 — Different Payload with Same Idempotency Key

**Priority:** High  
**Type:** Negative / API

Expected result:

- Conflicting payload is handled according to the idempotency contract.
- Original registration data is not silently overwritten.

---

# 10. Registration Lifecycle and Expiry Tests

## EXP-001 — Registration Draft Expiry

**Priority:** High  
**Type:** Boundary / Lifecycle

Preconditions:

- A controlled test fixture has an expiry time configured.

User actions:

1. Create or prepare an incomplete registration.
2. Allow the controlled expiry period to pass.
3. Trigger the documented expiry process.

Expected result:

- Registration lifecycle state changes according to policy.
- Expiry event is recorded where required.
- Historical audit information is preserved.

Do not modify production records merely to simulate expiry.

## EXP-002 — Resume Before Expiry

**Priority:** High  
**Type:** Positive / Lifecycle

Expected result:

- Eligible registration can be resumed before expiry.
- Original registration is retained.

## EXP-003 — Resume After Expiry

**Priority:** High  
**Type:** Boundary / Lifecycle

Expected result:

- Expired registration follows the approved recovery or restart policy.
- Expiry restrictions are enforced.
- No unintended duplicate account is created.

## EXP-004 — Expiry Does Not Automatically Release Identity Claims

**Priority:** Critical  
**Type:** Security / Data Integrity

Preconditions:

- Registration has an associated identity claim.

User actions:

1. Allow registration to expire.
2. Inspect identity claim state.

Expected result:

- National ID and WhatsApp claims are not automatically released unless explicitly authorized by the approved policy.
- No other user can claim protected identity data through expiry alone.

## EXP-005 — Unauthorized Identity Claim Release

**Priority:** Critical  
**Type:** Security / Authorization

User actions:

1. Attempt identity claim release without the required authorization.

Expected result:

- Operation is rejected.
- Identity claim remains protected.
- Relevant security event is recorded where required.

## EXP-006 — Authorized Identity Claim Release

**Priority:** Critical  
**Type:** Administrative / Audit

Preconditions:

- The release is explicitly permitted by approved policy.
- Authorized actor and required approval are available.

User actions:

1. Perform the authorized release process.
2. Inspect identity claim state and audit records.

Expected result:

- Only authorized release is permitted.
- Required approval and audit information are preserved.
- No unrelated identity claim is affected.

## EXP-007 — Historical Registration Data Retention

**Priority:** High  
**Type:** Data Integrity / Retention

Expected result:

- Expiry or cleanup does not remove records that must be retained.
- Retention behaviour follows the approved retention decision.
- No unapproved bulk deletion occurs.

---

# 11. Registration Method Tests

The application must be tested against the currently approved registration methods.

The expected behaviour must be reconciled with the latest approved Auth Specification and Master Decision Register before execution.

## METHOD-001 — Method A: Email-Only Initial Registration

**Priority:** Critical  
**Type:** Functional / Policy Compliance

Preconditions:

- Method A is approved and enabled.
- New synthetic email is available.

User actions:

1. Start Method A registration.
2. Provide the required email and password.
3. Complete the required email verification step.

Expected result:

- Initial registration follows the approved email-only policy.
- National ID and WhatsApp are not incorrectly required at this stage if the approved policy says they are not required.
- Subsequent identity collection follows the approved lifecycle.

## METHOD-002 — Method B: National ID and Password Registration

**Priority:** Critical  
**Type:** Functional / Policy Compliance

Preconditions:

- Method B is approved and enabled.
- Synthetic identity fixture is available.

User actions:

1. Start Method B registration.
2. Enter the required National ID and password.
3. Submit registration.

Expected result:

- Registration follows the approved Method B requirements.
- Email and WhatsApp are not incorrectly required if the approved policy says they are not required.
- Identity ownership safeguards are enforced.

## METHOD-003 — Registration Method Policy Consistency

**Priority:** Critical  
**Type:** Acceptance / Documentation

Verification:

1. Compare UI fields with approved Auth Specification.
2. Compare backend validation with approved policy.
3. Compare database constraints and lifecycle behaviour.
4. Compare QA expected results with the Master Decision Register.

Expected result:

- UI, backend, database and documentation agree.
- No method is considered accepted while a policy conflict remains unresolved.

---

# 12. User Profile Tests

## PROF-001 — View Own Profile

**Priority:** Medium  
**Type:** Positive / Functional

Expected result:

- Authenticated user can view permitted own-profile information.

## PROF-002 — Update Own Permitted Profile Fields

**Priority:** High  
**Type:** Positive / Authorization

Preconditions:

- User is authenticated.
- Account is eligible for profile update.

User actions:

1. Open My Profile.
2. Update permitted fields.
3. Save changes.

Expected result:

- Only permitted fields are updated.
- Changes are persisted correctly.
- Relevant audit behaviour follows policy.

## PROF-003 — Update Another User's Profile

**Priority:** Critical  
**Type:** Negative / Authorization

User actions:

1. Authenticate as QA-USER-001.
2. Attempt to update QA-USER-002 profile through an unauthorized request.

Expected result:

- Backend rejects the unauthorized operation.
- Other user's profile remains unchanged.
- Security event is recorded where required.

## PROF-004 — Under Review / Limited Profile Allowlist

**Priority:** Critical  
**Type:** Positive / Authorization

Preconditions:

- Registration status is UNDER_REVIEW.
- Access level is LIMITED.

User actions:

1. Sign in using QA-LIMITED-001.
2. Open My Profile.
3. Update Date of Birth.
4. Update Gender.
5. Update Marital Status.
6. Update Employment Status.
7. Save changes.

Expected result:

- The four approved basic profile fields can be updated.
- Backend eligibility matches UI eligibility.
- User remains under review.
- User remains LIMITED.
- Other modules and administrative functions remain restricted.

Related issue: Issue #13.

## PROF-005 — Limited User Attempts to Update Restricted Fields

**Priority:** Critical  
**Type:** Negative / Authorization

Preconditions:

- Registration status is UNDER_REVIEW.
- Access level is LIMITED.

User actions:

1. Attempt to update National ID.
2. Attempt to change role.
3. Attempt to change access level.
4. Attempt to modify administrative fields through direct API requests.

Expected result:

- Restricted changes are rejected by the backend.
- Protected data remains unchanged.
- No privilege escalation occurs.

## PROF-006 — Disabled Account Profile Access

**Priority:** High  
**Type:** Negative / Authorization

Expected result:

- Disabled account follows the approved access policy.
- UI restrictions are enforced by backend authorization.
- No unauthorized profile modification occurs.

---

# 13. Authentication and Session Tests

## AUTH-001 — Login with Valid Credentials

**Priority:** High  
**Type:** Positive / Authentication

Expected result:

- Valid eligible user can authenticate.
- Session is created according to policy.

## AUTH-002 — Login with Incorrect Password

**Priority:** High  
**Type:** Negative / Security

Expected result:

- Authentication fails.
- Sensitive information is not disclosed.
- Failed login handling follows security policy.

## AUTH-003 — Login with Unknown Email

**Priority:** Medium  
**Type:** Negative / Privacy

Expected result:

- Authentication fails.
- Response does not unnecessarily disclose account existence.

## AUTH-004 — Idle Session Timeout

**Priority:** High  
**Type:** Boundary / Session

Preconditions:

- Session idle timeout is 30 minutes.

Expected result:

- Session expires after the configured idle period.
- Expired session cannot access protected endpoints.

## AUTH-005 — Maximum Session Lifetime

**Priority:** High  
**Type:** Boundary / Session

Preconditions:

- Maximum session lifetime is 12 hours.

Expected result:

- Session cannot exceed the configured maximum lifetime.
- Reauthentication is required according to policy.

## AUTH-006 — Session Revocation

**Priority:** Critical  
**Type:** Security

User actions:

1. Create an authenticated session.
2. Perform an authorized account/session revocation action.
3. Attempt to reuse the previous session.

Expected result:

- Revoked session is rejected.
- Protected endpoints remain inaccessible.
- Revocation is auditable where required.

---

# 14. Role and Access Control Tests

## RBAC-001 — Super Admin Global Access

**Priority:** Critical  
**Type:** Positive / Authorization

Expected result:

- SUPER_ADMIN can access permitted global administrative functions.
- Access remains subject to explicit security restrictions.

## RBAC-002 — Country Admin Country Scope

**Priority:** Critical  
**Type:** Positive / Authorization

Preconditions:

- QA-CA-MY-001 is assigned to MY.

User actions:

1. Authenticate as Malaysia Country Admin.
2. Access permitted MY administrative data.
3. Attempt to access JP administrative data.

Expected result:

- MY access is permitted according to assigned permissions.
- Unauthorized JP access is rejected.
- Country scope is enforced by the backend.

## RBAC-003 — User Without Administrative Role

**Priority:** Critical  
**Type:** Negative / Authorization

Expected result:

- Standard user cannot access administrative endpoints.
- Direct API access is rejected even if the UI route is manually opened.

## RBAC-004 — Unauthorized Role Assignment

**Priority:** Critical  
**Type:** Negative / Security

Expected result:

- Unauthorized user cannot assign or change roles.
- Role data remains unchanged.
- Relevant audit event is recorded.

## RBAC-005 — Access Level Enforcement

**Priority:** Critical  
**Type:** Negative / Authorization

Expected result:

- FULL, LIMITED and DISABLED access levels are enforced according to the approved UAC Matrix.
- Frontend visibility does not replace backend authorization.

## RBAC-006 — Ahbab Relationship-Based Access

**Priority:** High  
**Type:** Authorization / Relationship

Expected result:

- Ahbab access is determined by approved relationship rules.
- Unrelated users cannot access protected relationship data.

---

# 15. Administrative Tests

## ADM-001 — Country Management

**Priority:** High  
**Type:** Functional / Authorization

Expected result:

- Authorized administrator can perform permitted country management actions.
- Country codes and records follow validation rules.
- Unauthorized changes are rejected.

## ADM-002 — Country Admin Assignment

**Priority:** Critical  
**Type:** Administrative / Authorization

Expected result:

- Only eligible users can be assigned as Country Admin.
- Country scope is correct.
- Assignment is auditable.

## ADM-003 — Registration Management Visibility

**Priority:** High  
**Type:** Functional / Integration

Preconditions:

- A registration requiring administrative review exists.

User actions:

1. Authenticate as authorized administrator.
2. Open Registration Management.
3. Search for the test registration.

Expected result:

- Eligible pending registrations are visible.
- Displayed status matches the registration record.
- Unauthorized administrators cannot access records outside their scope.

## ADM-004 — User Management Visibility

**Priority:** High  
**Type:** Functional

Expected result:

- Authorized administrator can view eligible user records.
- Account status and access level are displayed accurately.

## ADM-005 — Administrative Review Action

**Priority:** Critical  
**Type:** Administrative / Workflow

Preconditions:

- A registration is eligible for review.
- The relevant review action is supported by the current implementation and approved policy.

User actions:

1. Open the registration record.
2. Inspect the available review actions.
3. Perform an authorized action where permitted.

Expected result:

- Only supported and authorized actions are available.
- State transitions follow the approved lifecycle.
- Audit history is preserved.

Do not assume approval or rejection is implemented merely because it is described in a document.

## ADM-006 — Unauthorized Administrative Action

**Priority:** Critical  
**Type:** Negative / Security

Expected result:

- Unauthorized administrative action is rejected by the backend.
- No state change occurs.
- Relevant security event is recorded where required.

## ADM-007 — Audit Trail Visibility

**Priority:** High  
**Type:** Functional / Audit

Expected result:

- Authorized administrators can view permitted audit records.
- Unauthorized users cannot access protected audit data.
- Audit records are not silently altered or deleted.

---

# 16. Account Status and Lifecycle Tests

## ACC-001 — Disable Account

**Priority:** Critical  
**Type:** Administrative / Security

Expected result:

- Account status changes according to approved policy.
- Active sessions and relevant tokens are terminated or revoked.
- Required audit and notification actions occur.
- Account does not automatically reactivate.

## ACC-002 — Disabled Account Login

**Priority:** Critical  
**Type:** Negative / Authentication

Expected result:

- Disabled account cannot access protected functions.
- Backend enforces the restriction.

## ACC-003 — Account Reactivation

**Priority:** Critical  
**Type:** Administrative / Authorization

Expected result:

- Reactivation requires the approved authorized process.
- No automatic reactivation occurs.
- Required audit information is preserved.

## ACC-004 — Account Cancellation

**Priority:** High  
**Type:** Lifecycle / Administrative

Expected result:

- Cancellation follows approved workflow.
- Relevant sessions and lifecycle state are handled correctly.
- Historical records are preserved according to retention policy.

---

# 17. Audit and Notification Tests

## AUD-001 — Registration Audit Event

Expected result:

- Relevant registration event is recorded.
- Event reference and actor information are correct.

## AUD-002 — Administrative Action Audit

Expected result:

- Administrative action is traceable.
- Actor, action, target and timestamp are recorded where required.

## AUD-003 — Unauthorized Action Audit

Expected result:

- Security-relevant denied action is logged where required by policy.
- Sensitive credentials and OTP values are not logged.

## AUD-004 — Audit Record Integrity

Expected result:

- Audit records cannot be modified or deleted through unauthorized application operations.

## NOTIF-001 — Registration Email Notification

Expected result:

- Correct notification is sent for the applicable registration event.
- Recipient and message purpose are correct.
- No sensitive authentication information is unnecessarily exposed.

## NOTIF-002 — Account Status Notification

Expected result:

- Required account status notifications are sent according to approved policy.
- Notification failure does not silently corrupt the account state.

---

# 18. Database and Migration Tests

## DB-001 — Migration Sequence

Expected result:

- Migrations execute in the intended order.
- No unexpected migration failure occurs.

## DB-002 — Foreign Key Integrity

Expected result:

- Foreign key constraints remain valid.
- No unintended orphan records are introduced.

## DB-003 — Unique Identity Constraints

Expected result:

- Duplicate protected identity claims are prevented according to policy.

## DB-004 — Transaction Atomicity

Expected result:

- Failed multi-step operations do not leave partially committed inconsistent data.

## DB-005 — Trigger Enforcement

Expected result:

- Required database triggers execute correctly.
- Guard conditions prevent prohibited state changes.

## DB-006 — Migration Repeatability and Ledger

Expected result:

- Applied migration history is accurate.
- Previously applied migrations are not incorrectly reapplied.

---

# 19. Frontend and API Integration Tests

## UI-001 — Registration Form Validation

Expected result:

- Frontend validation is consistent with backend validation.
- Backend remains authoritative.

## UI-002 — Navigation Access Restrictions

Expected result:

- Users see only permitted navigation options.
- Direct route access is also protected by backend authorization.

## UI-003 — API Error Handling

Expected result:

- API errors are handled without exposing secrets or internal stack traces.
- User receives meaningful feedback.

## UI-004 — Refresh and Session Persistence

Expected result:

- UI state after refresh follows the approved session and authentication policy.
- Protected content is not exposed to unauthenticated users.

---

# 20. Test Case Execution Record Template

Copy this template for every actual test execution.

| Field | Value |
|---|---|
| Test Case ID | |
| Test Title | |
| Execution Date | |
| Tester Reference | |
| Environment | |
| Application Version / Commit SHA | |
| Test Account Reference | |
| Preconditions Met | TRUE / FALSE |
| Input Data Reference | |
| Actual User Actions | |
| Actual Admin Actions | |
| Expected Result | |
| Actual Result | |
| Test Status | PASS / FAIL / BLOCKED / NOT RUN / NOT APPLICABLE |
| Evidence Reference | |
| Related Issue / PR | |
| Defect Reference | |
| Notes | |

---

# 21. Defect Reporting Requirements

When a test fails, record:

1. Test Case ID.
2. Short defect title.
3. Environment and version.
4. Preconditions.
5. Exact reproduction steps.
6. Expected result.
7. Actual result.
8. Severity.
9. Evidence.
10. Related Issue or Pull Request.

A defect must not be closed merely because a code change was committed.

The relevant test case must be rerun and its result recorded.

---

# 22. Related Documents

- `README.md`
- `TEST-PLAN.md`
- `TEST-EXECUTION-LOG.md`
- `ACCEPTANCE-CRITERIA.md`
- `../ISSUE-11-REGISTRATION-LIFECYCLE.md`

---

# 23. Maintenance

This catalog must be reviewed when:

- New modules are introduced.
- Business rules change.
- Security controls change.
- Registration lifecycle changes.
- API contracts change.
- Database constraints or migrations change.
- Test cases become obsolete.

All changes must remain consistent with approved project decisions and the current implementation.
