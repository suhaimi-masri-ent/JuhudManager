# JuhudManager V2 — Test Plan

> **QA Testing Strategy, Scope, Environments, Execution Requirements, and Verification Approach**  
> *Target Audience: Developers, QA Testers, and Release Reviewers*

---

## 1. Purpose

This document defines the QA testing strategy, scope, test environments, execution requirements, and verification approach for **JuhudManager V2**. It serves as the common testing reference for Developers, QA Testers, and Release Reviewers.

---

## 2. Testing Objectives

The objectives of this test plan are to verify that:

1. All implemented features behave according to approved requirements.
2. Registration and authentication workflows are reliable.
3. Role-based and access-level restrictions are enforced.
4. Backend validation cannot be bypassed through direct API requests.
5. Database operations preserve data integrity.
6. Audit records are generated for relevant security and administrative actions.
7. Existing functionality is not broken by new changes.
8. Production verification is performed only after authorized deployment.

---

## 3. Testing Scope

### 3.1 Functional Testing
- User registration
- Email verification and OTP
- Registration recovery
- Registration progress and status
- User profile management
- Login and session management
- Role and permission management
- Country management
- Country Admin assignment
- User management
- Registration management
- Administrative review workflows
- Audit trail
- Account status management

### 3.2 Security Testing
- Authentication enforcement
- Authorization enforcement
- Role-based access control (RBAC)
- Access-level restrictions
- User ownership validation
- OTP expiry and attempt limits
- Rate limiting
- Duplicate registration prevention
- Session revocation
- Unauthorized API access
- Sensitive data exposure
- Identity claim protection

### 3.3 Database Testing
- Migration execution
- Migration ordering
- Foreign key integrity
- Unique constraints
- Database triggers
- Transaction atomicity
- Data consistency
- Audit record integrity
- Identity reservation and release safeguards

### 3.4 Regression Testing
Existing functionality must be retested whenever a code change may affect:
- Authentication
- Registration
- Authorization
- User profiles
- Administrative functions
- Database relationships
- API contracts
- Frontend navigation

---

## 4. Test Environments

| Environment | Purpose | Required Evidence |
| :--- | :--- | :--- |
| **Local** | Developer testing | Test output |
| **CI** | Automated regression testing | GitHub Actions run |
| **Staging** | Integrated workflow testing *(if available)* | Screenshots and logs |
| **Production** | Authorized live verification | Live test evidence |

> [!CAUTION]
> Production tests must **not** introduce destructive changes or use uncontrolled test data.

---

## 5. Test Types

| Test Type | Description |
| :--- | :--- |
| **Positive** | Valid input and authorized actions |
| **Negative** | Invalid input or unauthorized actions |
| **Boundary** | Minimum, maximum, and expiry conditions |
| **Validation** | Required fields, formats, and business rules |
| **Security** | Authentication and authorization enforcement |
| **Integration** | Interaction between frontend, API, and database |
| **Regression** | Previously working functionality |
| **Concurrency** | Simultaneous requests and race conditions |
| **Migration** | Database schema and data integrity |
| **Smoke** | Basic live service availability |

---

## 6. Test Case Requirements

Every test case must explicitly define:

- **Unique Test Case ID**
- **Feature or Module**
- **Test Objective**
- **Priority**
- **Preconditions**
- **Test Data**
- **User Role and Access Level**
- **User Actions**
- **Administrator Actions** *(where applicable)*
- **Input Conditions**
- **Expected Result**
- **Actual Result**
- **Execution Status**
- **Evidence Reference**

> [!NOTE]
> **`TRUE` and `FALSE` Conditions:** Boolean conditions and expected system behaviour for both states must be explicitly described.
>
> | Condition | Meaning |
> | :--- | :--- |

| **`TRUE`** | Email already exists |
| **`FALSE`** | Email does not exist |

---

## 7. Test Execution Rules

1. Execute tests using controlled test accounts and approved fixtures.
2. Record actual results, not assumptions.
3. Do not mark a test `PASS` based only on code inspection.
4. Record failed tests with reproducible steps.
5. Record blocked tests and explain the dependency.
6. Retest failed cases after fixes.
7. Perform relevant regression tests after changes.
8. Preserve evidence for significant test results.
9. Do not expose passwords, OTP values, or complete identity numbers in evidence.
10. Do not perform unauthorized production changes.

---

## 8. Test Result Status

| Status | Definition |
| :--- | :--- |
| **`PASS`** | Actual result matches expected result |
| **`FAIL`** | Actual result does not match expected result |
| **`BLOCKED`** | Test cannot proceed because of a dependency |
| **`NOT RUN`** | Test has not been executed |
| **`NOT APPLICABLE`** | Test does not apply to the current scope |

---

## 9. Severity Classification

| Severity | Description |
| :--- | :--- |
| **`Critical`** | Major security breach, data loss, or complete system failure |
| **`High`** | Important feature failure or unauthorized access |
| **`Medium`** | Functional failure with limited impact |
| **`Low`** | Minor defect or usability issue |
| **`Informational`** | Observation or improvement suggestion |

---

## 10. Entry Criteria

Testing may begin when:

- [ ] The relevant implementation is available.
- [ ] Required test data is prepared.
- [ ] Required environment is accessible.
- [ ] Dependencies are available.
- [ ] Expected behaviour is documented.
- [ ] Relevant acceptance criteria are defined.

---

## 11. Exit Criteria

A testing scope may be considered complete when:

- [ ] All mandatory test cases have been executed.
- [ ] `Critical` and `High` severity failures are resolved or formally accepted.
- [ ] Failed cases have been retested.
- [ ] Required regression tests pass.
- [ ] Evidence is recorded.
- [ ] Outstanding limitations are documented.
- [ ] Acceptance criteria are satisfied.

> [!IMPORTANT]
> A successful CI run alone does **not** establish complete feature acceptance.

---

## 12. Production Verification

Production verification requires explicit approval. Before production verification:

1. Confirm the target environment.
2. Confirm the intended test account.
3. Confirm the test does not modify or delete protected data.
4. Confirm any required deployment or migration has been authorized.
5. Prepare rollback or recovery considerations where applicable.

> Record the **production verification date**, **test case IDs**, **results**, and **evidence**.

---

## 13. Related Documents

- [`README.md`](./README.md)
- [`TEST-CASE-CATALOG.md`](./TEST-CASE-CATALOG.md)
- [`TEST-EXECUTION-LOG.md`](./TEST-EXECUTION-LOG.md)
- [`ACCEPTANCE-CRITERIA.md`](./ACCEPTANCE-CRITERIA.md)

---

## 14. Maintenance

This plan must be reviewed whenever testing scope, architecture, security requirements, or approved business rules change.
