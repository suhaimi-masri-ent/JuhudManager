# JuhudManager V2 — Test Execution Log

## 1. Purpose

This document records actual test execution results for JuhudManager V2.

It provides traceability between:

- Test cases
- Test execution
- Actual results
- GitHub Actions
- Defects and GitHub Issues
- Pull Requests
- Release verification

This document records execution evidence. It is not a replacement for the Test Plan or Test Case Catalog.

## 2. Execution Status

| Status | Definition |
|---|---|
| PASS | Test was executed and actual result matched expected result |
| FAIL | Test was executed and actual result did not match expected result |
| BLOCKED | Test could not proceed due to a dependency or environment issue |
| NOT RUN | Test has not been executed |
| NOT APPLICABLE | Test does not apply to the tested scope |

Do not mark a test PASS based only on source-code inspection.

## 3. Evidence Categories

| Category | Evidence |
|---|---|
| CODE REVIEW | Source-code inspection; not runtime proof |
| UNIT TEST | Automated unit test result |
| INTEGRATION TEST | API, database or service integration result |
| UI TEST | Actual frontend interaction |
| MANUAL TEST | Human-executed test with recorded steps |
| CI BUILD | Build or static validation result |
| MIGRATION TEST | Database migration execution and verification |
| PRODUCTION SMOKE | Limited live service verification |
| PRODUCTION E2E | Complete authorized live workflow verification |

A successful build or health check does not prove that every application workflow works.

## 4. Execution Record Requirements

Every executed test must record:

- Test Case ID
- Execution date and time (UTC)
- Tester or workflow reference
- Environment
- Application version or commit SHA
- Test account reference, where applicable
- Actual input reference
- Actual user and administrator actions
- Expected result
- Actual result
- Execution status
- Evidence URL or reference
- Related GitHub Issue or Pull Request

Never record passwords, OTP values, full National ID numbers or authentication secrets.

## 5. Current Known CI Evidence

The following entries are historical evidence already reported for the project. Verify the linked workflow details before using them as release sign-off evidence.

| Evidence ID | Test Scope | Result | Reference |
|---|---|---|---|
| CI-001 | Build & Test — 203 tests reported passed | PASS (reported) | GitHub Actions history |
| CI-002 | Local D1 migration tests, migrations 0001–0032 | PASS (reported) | [Workflow run 46374125434](https://github.com/suhaimi-masri-ent/actions/runs/46374125434) |
| CI-003 | Build & Test, frontend validation, unit tests and Wrangler dry-run | PASS (reported) | [Workflow run 46398956630](https://github.com/suhaimi-masri-ent/JuhudManager/actions/runs/46398956630) |
| PROD-001 | Production D1 migration workflow | PASS (reported) | [Workflow run 46374473175](https://github.com/suhaimi-masri-ent/JuhudManager/actions/runs/46374473175) |
| PROD-002 | Production Worker health and database connectivity smoke test | PASS (reported) | [Workflow run 46430212245](https://github.com/suhaimi-masri-ent/JuhudManager/actions/runs/46430212245) |

Important:

- These entries reflect previously reported results.
- Recheck the workflow run, commit SHA, environment and scope before relying on them.
- CI-001 does not identify every individual test case covered by the 203 tests.
- PROD-002 is a health and database connectivity check, not a complete registration recovery E2E test.
- Production migration success does not establish complete application acceptance.

## 6. Registration and Recovery Execution

| Test Case ID | Test Description | Environment | Status | Evidence | Notes |
|---|---|---|---|---|---|
| REG-001 | New registration with valid email | | NOT RUN | | |
| REG-002 | Registration with existing email | | NOT RUN | | |
| REG-003 | Invalid email format | | NOT RUN | | |
| REG-004 | Missing required fields | | NOT RUN | | |
| REG-005 | Password below minimum length | | NOT RUN | | |
| REG-006 | Valid password | | NOT RUN | | |
| REG-007 | Repeated registration submission | | NOT RUN | | |
| REG-008 | Changed payload with same idempotency key | | NOT RUN | | |
| OTP-001 | Valid OTP verification | | NOT RUN | | |
| OTP-002 | Incorrect OTP | | NOT RUN | | |
| OTP-003 | Expired OTP | | NOT RUN | | |
| OTP-004 | Maximum OTP attempts | | NOT RUN | | |
| OTP-005 | OTP resend cooldown | | NOT RUN | | |
| OTP-006 | OTP reuse prevention | | NOT RUN | | |
| REC-001 | Recovery request for incomplete registration | | NOT RUN | | |
| REC-002 | Recovery OTP verification | | NOT RUN | | |
| REC-003 | Recovery with incorrect OTP | | NOT RUN | | |
| REC-004 | Recovery with expired OTP | | NOT RUN | | |
| REC-005 | Registration progress display | | NOT RUN | | |
| REC-006 | Continue original registration | | NOT RUN | | |
| REC-007 | Refresh during recovery | | NOT RUN | | |
| REC-008 | Recovery with unknown email | | NOT RUN | | |
| REC-009 | Repeated recovery requests | | NOT RUN | | |


## 6A. Method A Registration Verification Assistance Execution

Execution status for Bantuan Penyelesaian Pendaftaran Method A.

All cases remain NOT RUN until executed with recorded evidence.

| Test Case ID | Test Description | Environment | Status | Evidence | Notes |
|---|---|---|---|---|---|
| MAA-001 | Eligible Method A registration | | NOT RUN | | |
| MAA-002 | Method B registration excluded | | NOT RUN | | |
| MAA-003 | Ineligible registration status | | NOT RUN | | |
| MAA-004 | Active password credential exclusion | | NOT RUN | | |
| MAA-005 | Unauthorized Admin access | | NOT RUN | | |
| MAA-006 | Single active assistance case | | NOT RUN | | |
| MAA-007 | Correction required assessment | | NOT RUN | | |
| MAA-008 | No correction required assessment | | NOT RUN | | |
| MAA-009 | Ownership verification evidence | | NOT RUN | | |
| MAA-010 | Single Admin approval | | NOT RUN | | |
| MAA-011 | Default waiting period | | NOT RUN | | |
| MAA-012 | Waiting period extension | | NOT RUN | | |
| MAA-013 | Invalid waiting period extension | | NOT RUN | | |
| MAA-014 | Applicant information reminders | | NOT RUN | | |
| MAA-015 | Inactivity expiry | | NOT RUN | | |
| MAA-016 | Replacement email verification | | NOT RUN | | |
| MAA-017 | Unverified replacement email cannot complete verification | | NOT RUN | | |
| MAA-018 | Assistance approval does not activate account | | NOT RUN | | |
| MAA-019 | Conflicting email or identity claim | | NOT RUN | | |
| MAA-020 | Assistance case and registration status separation | | NOT RUN | | |
| MAA-021 | Separation from ODR-016 | | NOT RUN | | |
| MAA-022 | New case after rejected or expired case | | NOT RUN | | |
| MAA-023 | Case closure requires reason | | NOT RUN | | |
| MAA-024 | Assistance token binding and purpose restriction | | NOT RUN | | |
| MAA-025 | Replacement email identity and claim integrity | | NOT RUN | | |
| MAA-026 | OTP resend and replacement email change | | NOT RUN | | |
| MAA-027 | Case state transition enforcement | | NOT RUN | | |


**Execution note:** These test cases are newly defined. No implementation or test execution evidence is implied by their inclusion in this log.


## 7. Duplicate and Concurrency Execution

| Test Case ID | Test Description | Environment | Status | Evidence | Notes |
|---|---|---|---|---|---|
| DUP-001 | Repeated identical registration request | | NOT RUN | | |
| DUP-002 | Concurrent registration using same email | | NOT RUN | | |
| DUP-003 | Concurrent registration using same National ID fixture | | NOT RUN | | |
| DUP-004 | Concurrent registration using same WhatsApp fixture | | NOT RUN | | |
| DUP-005 | Concurrent idempotency key reuse | | NOT RUN | | |
| DUP-006 | Different payload using same idempotency key | | NOT RUN | | |

## 8. Lifecycle and Expiry Execution

| Test Case ID | Test Description | Environment | Status | Evidence | Notes |
|---|---|---|---|---|---|
| EXP-001 | Registration draft expiry | | NOT RUN | | |
| EXP-002 | Resume before expiry | | NOT RUN | | |
| EXP-003 | Resume after expiry | | NOT RUN | | |
| EXP-004 | Identity claims are not automatically released | | NOT RUN | | |
| EXP-005 | Unauthorized identity claim release | | NOT RUN | | |
| EXP-006 | Authorized identity claim release | | NOT RUN | | |
| EXP-007 | Historical registration retention | | NOT RUN | | |

## 9. Registration Method Execution

| Test Case ID | Test Description | Environment | Status | Evidence | Notes |
|---|---|---|---|---|---|
| METHOD-001 | Method A — Email-only initial registration | | BLOCKED | | Confirm approved policy and implementation consistency |
| METHOD-002 | Method B — National ID and password registration | | BLOCKED | | Confirm approved policy and implementation consistency |
| METHOD-003 | Registration method policy consistency | | BLOCKED | | Reconcile Auth Specification and Master Decision Register |

BLOCKED means the test cannot be accepted until the required policy or implementation dependency is resolved.

## 10. Profile and Access Execution

| Test Case ID | Test Description | Environment | Status | Evidence | Notes |
|---|---|---|---|---|---|
| PROF-001 | View own profile | | NOT RUN | | |
| PROF-002 | Update permitted profile fields | | NOT RUN | | |
| PROF-003 | Update another user's profile | | NOT RUN | | |
| PROF-004 | UNDER_REVIEW / LIMITED profile allowlist | | NOT RUN | | Related to Issue #13 |
| PROF-005 | Limited user updates restricted fields | | NOT RUN | | Related to Issue #13 |
| PROF-006 | Disabled account profile access | | NOT RUN | | |

## 11. Authentication and Session Execution

| Test Case ID | Test Description | Environment | Status | Evidence | Notes |
|---|---|---|---|---|---|
| AUTH-001 | Login with valid credentials | | NOT RUN | | |
| AUTH-002 | Login with incorrect password | | NOT RUN | | |
| AUTH-003 | Login with unknown email | | NOT RUN | | |
| AUTH-004 | Idle session timeout | | NOT RUN | | |
| AUTH-005 | Maximum session lifetime | | NOT RUN | | |
| AUTH-006 | Session revocation | | NOT RUN | | |

## 12. Role and Access Control Execution

| Test Case ID | Test Description | Environment | Status | Evidence | Notes |
|---|---|---|---|---|---|
| RBAC-001 | Super Admin global access | | NOT RUN | | |
| RBAC-002 | Country Admin country scope | | NOT RUN | | |
| RBAC-003 | Standard user administrative denial | | NOT RUN | | |
| RBAC-004 | Unauthorized role assignment | | NOT RUN | | |
| RBAC-005 | Access level enforcement | | NOT RUN | | |
| RBAC-006 | Ahbab relationship-based access | | NOT RUN | | |

## 13. Administrative Execution

| Test Case ID | Test Description | Environment | Status | Evidence | Notes |
|---|---|---|---|---|---|
| ADM-001 | Country Management | | NOT RUN | | |
| ADM-002 | Country Admin assignment | | NOT RUN | | |
| ADM-003 | Registration Management visibility | | NOT RUN | | Related to Issue #12 |
| ADM-004 | User Management visibility | | NOT RUN | | |
| ADM-005 | Administrative review action | | NOT RUN | | Verify supported actions |
| ADM-006 | Unauthorized administrative action | | NOT RUN | | |
| ADM-007 | Audit Trail visibility | | NOT RUN | | |

## 14. Account Lifecycle Execution

| Test Case ID | Test Description | Environment | Status | Evidence | Notes |
|---|---|---|---|---|---|
| ACC-001 | Disable account | | NOT RUN | | |
| ACC-002 | Disabled account login | | NOT RUN | | |
| ACC-003 | Account reactivation | | NOT RUN | | |
| ACC-004 | Account cancellation | | NOT RUN | | |

## 15. Audit and Notification Execution

| Test Case ID | Test Description | Environment | Status | Evidence | Notes |
|---|---|---|---|---|---|
| AUD-001 | Registration audit event | | NOT RUN | | |
| AUD-002 | Administrative action audit | | NOT RUN | | |
| AUD-003 | Unauthorized action audit | | NOT RUN | | |
| AUD-004 | Audit record integrity | | NOT RUN | | |
| NOTIF-001 | Registration email notification | | NOT RUN | | |
| NOTIF-002 | Account status notification | | NOT RUN | | |

## 16. Database and Migration Execution

| Test Case ID | Test Description | Environment | Status | Evidence | Notes |
|---|---|---|---|---|---|
| DB-001 | Migration sequence | | PASS (reported) | CI-002 | Reverify current migration range |
| DB-002 | Foreign key integrity | | PASS (reported) | CI-002 | Reverify workflow output |
| DB-003 | Unique identity constraints | | NOT RUN | | |
| DB-004 | Transaction atomicity | | NOT RUN | | |
| DB-005 | Trigger enforcement | | NOT RUN | | |
| DB-006 | Migration ledger verification | | NOT RUN | | |

## 17. Frontend and API Integration Execution

| Test Case ID | Test Description | Environment | Status | Evidence | Notes |
|---|---|---|---|---|---|
| UI-001 | Registration form validation | | NOT RUN | | |
| UI-002 | Navigation access restrictions | | NOT RUN | | |
| UI-003 | API error handling | | NOT RUN | | |
| UI-004 | Refresh and session persistence | | NOT RUN | | |

## 18. Defect and Retest Register

| Defect ID | Related Test Case | GitHub Issue | Severity | Fix Reference | Retest Status |
|---|---|---|---|---|---|
| | | | | | |

A defect is resolved only after the relevant test has been rerun successfully or an approved exception has been documented.

## 19. Release Verification Summary

| Verification Area | Status | Evidence / Notes |
|---|---|---|
| Build and automated tests | | |
| Registration workflow | | |
| Recovery workflow | | |
| Duplicate and concurrency safeguards | | |
| OTP security | | |
| User profile permissions | | |
| Role and access control | | |
| Administrative workflows | | |
| Database migrations | | |
| Audit and notification | | |
| Production smoke verification | | |
| Production end-to-end verification | | |

## 20. Execution Sign-Off

| Role | Name / Reference | Date | Decision |
|---|---|---|---|
| Developer | | | |
| QA Tester | | | |
| Release Reviewer | | | |
| Authorized Approver | | | |

Sign-off must be based on recorded evidence and approved acceptance criteria.

## 21. Maintenance

Update this log whenever:

- A test case is executed.
- A test result changes.
- A defect is discovered or retested.
- New CI evidence becomes available.
- An authorized production verification is completed.
- A release decision is made.
