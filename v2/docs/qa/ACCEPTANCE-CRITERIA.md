# JuhudManager V2 — Acceptance Criteria

## 1. Purpose

This document defines the functional, security, data integrity and operational acceptance criteria for JuhudManager V2.

It establishes the minimum conditions that must be satisfied before a feature, module or release can be accepted.

Acceptance must be supported by relevant test evidence.

## 2. Acceptance Principles

1. Approved business requirements are the source of expected behaviour.
2. Frontend and backend behaviour must be consistent.
3. Backend authorization is mandatory for protected operations.
4. Database integrity constraints must be enforced.
5. Security-sensitive actions must be auditable.
6. Automated test success alone does not establish complete acceptance.
7. Unverified behaviour must not be described as passed.
8. Production changes require explicit authorization.
9. Outstanding defects and limitations must be documented.
10. Acceptance decisions must be traceable to test cases and evidence.

## 3. Acceptance Decision

| Decision | Meaning |
|---|---|
| ACCEPTED | All mandatory criteria are satisfied and supported by evidence |
| CONDITIONALLY ACCEPTED | Limited outstanding items exist and have an approved resolution plan |
| REJECTED | One or more mandatory criteria are not satisfied |
| PENDING VERIFICATION | Evidence is insufficient to make an acceptance decision |

A feature must not be marked ACCEPTED when a Critical security or data integrity defect remains unresolved.

## 4. Functional Acceptance Criteria

A feature is functionally acceptable when:

- All required user workflows operate as specified.
- Required input validation is enforced.
- Invalid input is rejected safely.
- Expected status transitions occur correctly.
- User feedback is meaningful.
- Data is persisted correctly.
- Refresh and retry behaviour do not create inconsistent state.
- Relevant error conditions are handled.
- No unintended duplicate records are created.

Required evidence:

- Relevant test case IDs.
- Actual execution results.
- Screenshots or API response references where applicable.
- Related CI or integration test evidence.

## 5. Registration Acceptance Criteria

Registration is acceptable when:

- Approved registration methods are implemented consistently.
- Required fields match the approved registration policy.
- Email verification follows the approved OTP policy where applicable.
- Password policy is enforced.
- Duplicate registration safeguards work.
- Repeated submissions are handled safely.
- Idempotency rules are enforced.
- Registration status is accurate.
- Identity claims are protected.
- Registration history is preserved according to retention policy.
- Unauthorized registration continuation is rejected.

Required test references:

- REG-001 to REG-008
- OTP-001 to OTP-006
- DUP-001 to DUP-006
- METHOD-001 to METHOD-003

## 6. Registration Recovery Acceptance Criteria

Registration Recovery is acceptable when:

- Eligible incomplete registrations can be recovered.
- Recovery ownership is verified.
- OTP expiry and attempt limits are enforced.
- Recovery rate limits are enforced.
- Registration Progress displays the correct existing registration.
- Continue Registration resumes the original registration.
- Recovery does not create an unintended second user.
- Unknown-email responses do not expose sensitive account information.
- Repeated recovery requests are handled safely.
- Expired registration behaviour follows approved policy.

Required test references:

- REC-001 to REC-009
- OTP-001 to OTP-006
- EXP-001 to EXP-007

Manual end-to-end verification is required in addition to relevant automated tests.

## 7. Registration Method Policy Acceptance

Registration methods must match the latest approved Auth Specification and Master Decision Register.

The following policy definitions require explicit reconciliation before final acceptance:

### Method A

Email-only initial registration.

Acceptance requires confirmation that:

- Initial registration does not incorrectly require National ID or WhatsApp if they are not required by the approved policy.
- Email verification follows the approved workflow.
- Subsequent identity collection follows the approved lifecycle.

### Method B

National ID and password registration.

Acceptance requires confirmation that:

- Registration follows the approved National ID and password requirements.
- Email and WhatsApp are not incorrectly required if they are not required by the approved policy.
- Identity ownership safeguards are enforced.

No method may be declared accepted solely because a registration form or API endpoint exists.

## 8. OTP and Authentication Acceptance Criteria

Authentication and OTP functionality is acceptable when:

- OTP contains six digits.
- OTP validity is five minutes.
- Maximum verification attempts are five.
- Resend cooldown is 60 seconds.
- Consumed OTP cannot be reused.
- Invalid and expired OTP values are rejected.
- Sensitive OTP values are not exposed in logs or API responses.
- Passwords are handled using the approved secure password-storage mechanism.
- Authentication failures do not expose unnecessary account information.

The configured policy must be verified against actual implementation and execution evidence.

## 9. User Profile Acceptance Criteria

Profile management is acceptable when:

- Users can access permitted own-profile information.
- Users cannot modify another user's profile without authorization.
- Backend validation enforces profile permissions.
- Protected fields cannot be modified through direct API requests.
- Changes are persisted correctly.
- Required audit behaviour is preserved.

### UNDER_REVIEW / LIMITED Account

An account with:

- Registration status: UNDER_REVIEW
- Access level: LIMITED

must be allowed to update only these approved basic profile fields:

1. Date of Birth
2. Gender
3. Marital Status
4. Employment Status

The account must remain:

- UNDER_REVIEW
- LIMITED

Other modules and administrative functions must remain restricted.

The backend eligibility rules must match the UI.

Required test references:

- PROF-001 to PROF-006

Related issue: Issue #13.

## 10. Role-Based Access Control Acceptance Criteria

Role and access control is acceptable when:

- SUPER_ADMIN global permissions follow the approved UAC Matrix.
- Country ADMIN access is restricted to the assigned country scope.
- Ahbab permissions follow approved relationship-based rules.
- Standard users cannot access administrative functions.
- Direct API requests cannot bypass authorization.
- Role assignment is restricted to authorized actors.
- Access levels are enforced by the backend.
- Unauthorized access attempts do not modify protected data.

Required test references:

- RBAC-001 to RBAC-006

## 11. Administrative Workflow Acceptance Criteria

Administrative workflows are acceptable when:

- Only authorized administrators can access the relevant functions.
- Country management follows approved rules.
- Country Admin assignment validates user eligibility and country scope.
- Registration Management displays eligible registration records.
- User Management displays accurate account information.
- Review actions are limited to supported and authorized operations.
- Administrative changes are auditable.
- Unauthorized administrative requests are rejected.

Required test references:

- ADM-001 to ADM-007

A workflow must not be accepted based on an assumed feature that is not present in the current implementation.

## 12. Account Lifecycle Acceptance Criteria

Account lifecycle management is acceptable when:

- Account status transitions follow approved policy.
- Disabling an account terminates or revokes relevant sessions and tokens.
- Required notifications and audit records are generated.
- Disabled accounts cannot access protected functions.
- Reactivation requires the approved authorized process.
- No automatic reactivation occurs.
- Cancellation preserves required historical records.
- Protected accounts cannot be removed through unauthorized operations.

Required test references:

- ACC-001 to ACC-004
- AUTH-006

## 13. Identity Claim and Data Integrity Acceptance Criteria

Identity claim management is acceptable when:

- Duplicate protected identity claims are prevented.
- Concurrent registration cannot create conflicting ownership.
- Expiry does not automatically release National ID or WhatsApp claims unless explicitly authorized by approved policy.
- Unauthorized identity release is rejected.
- Authorized release follows required approval and audit rules.
- Failed transactions do not leave inconsistent partial records.
- Historical records follow approved retention policy.

Required test references:

- DUP-002 to DUP-006
- EXP-004 to EXP-007
- DB-003 to DB-005

## 14. Database and Migration Acceptance Criteria

Database changes are acceptable when:

- Migration sequence is correct.
- Migrations execute successfully in the intended environment.
- Migration ledger accurately records applied migrations.
- Foreign key integrity is preserved.
- Unique constraints work as intended.
- Triggers enforce required safeguards.
- Transactions preserve atomicity.
- No unapproved production data deletion occurs.

Required test references:

- DB-001 to DB-006

## 15. Audit and Notification Acceptance Criteria

Audit and notification functionality is acceptable when:

- Relevant registration events are recorded.
- Administrative actions are traceable.
- Security-relevant events are recorded according to policy.
- Audit records preserve required actor, target, action and timestamp information.
- Unauthorized modification of audit records is prevented.
- Required notifications are sent to the correct recipients.
- Notification failures are handled without silently corrupting application state.
- Secrets and sensitive authentication values are not logged.

Required test references:

- AUD-001 to AUD-004
- NOTIF-001 to NOTIF-002

## 16. Frontend and API Acceptance Criteria

Frontend and API integration is acceptable when:

- Frontend validation agrees with backend validation.
- Backend remains authoritative.
- Navigation reflects the user's permitted access.
- Direct route and API access are protected.
- API errors are handled safely.
- Internal stack traces and secrets are not exposed.
- Refresh and session persistence follow approved policy.

Required test references:

- UI-001 to UI-004

## 17. Security Acceptance Criteria

A feature or release must not be accepted with an unresolved Critical security issue.

Security acceptance requires:

- Authentication enforcement.
- Backend authorization.
- Ownership validation.
- Input validation.
- Rate limiting where required.
- OTP protections.
- Session security.
- Identity claim safeguards.
- Sensitive data protection.
- Audit integrity.
- Negative testing for unauthorized operations.

Security verification must include direct API testing where applicable.

## 18. Regression Acceptance Criteria

A change is acceptable only when:

- Relevant existing tests pass.
- Affected modules are regression-tested.
- Previously reported defects are retested.
- No new Critical or High severity regression remains unresolved.
- Test evidence identifies the tested code version.

## 19. CI and Build Acceptance Criteria

CI evidence must demonstrate:

- Required automated tests pass.
- Frontend validation passes.
- Required build checks pass.
- Relevant migration checks pass where applicable.
- Workflow execution corresponds to the intended commit.

A successful CI run does not replace manual workflow testing or production verification.

## 20. Production Verification Acceptance Criteria

Production verification requires explicit authorization.

Acceptance requires:

- Correct production environment is identified.
- Verification scope is approved.
- Test accounts are controlled.
- No unauthorized destructive action occurs.
- Relevant API and UI workflows are verified.
- Production database integrity is preserved.
- Evidence is recorded.
- Outstanding production risks are documented.

A health endpoint and database connectivity check alone do not establish full production acceptance.

## 21. Defect Acceptance Rules

| Severity | Acceptance Rule |
|---|---|
| Critical | Must be resolved before acceptance |
| High | Must be resolved or have an explicitly approved exception |
| Medium | Must be resolved or documented with an approved plan |
| Low | May be accepted with documented follow-up |
| Informational | Record as an improvement or observation |

Every resolved defect must have relevant retest evidence.

## 22. Release Acceptance Checklist

A release reviewer must verify:

- [ ] Functional acceptance criteria satisfied.
- [ ] Registration workflows verified.
- [ ] Registration recovery verified.
- [ ] Both approved registration methods verified or formally resolved.
- [ ] OTP and authentication security verified.
- [ ] Duplicate and concurrency safeguards verified.
- [ ] User profile permissions verified.
- [ ] Role and access restrictions verified.
- [ ] Administrative workflows verified.
- [ ] Account lifecycle verified.
- [ ] Identity claim protections verified.
- [ ] Database migrations and integrity verified.
- [ ] Audit and notification behaviour verified.
- [ ] Regression testing completed.
- [ ] Critical and High severity defects resolved or formally dispositioned as permitted.
- [ ] Production verification completed where authorized.
- [ ] QA execution log updated.
- [ ] Relevant documentation reconciled.
- [ ] Authorized release approval recorded.

## 23. Acceptance Sign-Off

| Role | Name / Reference | Date | Decision |
|---|---|---|---|
| Developer | | | |
| QA Tester | | | |
| Release Reviewer | | | |
| Authorized Approver | | | |

The final decision must be based on recorded evidence and approved project requirements.

## 24. Related Documents

- `README.md`
- `TEST-PLAN.md`
- `TEST-CASE-CATALOG.md`
- `TEST-EXECUTION-LOG.md`
- `../ISSUE-11-REGISTRATION-LIFECYCLE.md`

## 25. Maintenance

Review this document whenever:

- Approved business rules change.
- Security requirements change.
- New modules are introduced.
- Registration or account lifecycle changes.
- UAC Matrix changes.
- Auth Specification changes.
- Acceptance requirements are revised.

All changes must remain consistent with the approved Master Decision Register.
