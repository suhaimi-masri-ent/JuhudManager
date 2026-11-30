# 📋 JuhudManager V2 — Test Plan

> **Defines the QA testing strategy, scope, test environments, execution requirements, and verification approach for JuhudManager V2.**  
> *Common testing reference for Developers, QA Testers, and Release Reviewers.*

---

## 1. 🎯 Purpose

This document establishes the standardized quality assurance framework for **JuhudManager V2**, ensuring all releases meet functional, security, and data integrity standards before deployment.

---

## 2. 🏆 Testing Objectives

The core objectives of QA testing are to verify that:

1. **Requirement Alignment:** All implemented features behave according to approved requirements.
2. **Auth Reliability:** Registration and authentication workflows are reliable and resilient.
3. **Access Control:** Role-based and access-level restrictions are strictly enforced.
4. **API Hardening:** Backend validation cannot be bypassed through direct API requests.
5. **Data Integrity:** Database operations preserve relational and transactional integrity.
6. **Auditability:** Audit records are accurately generated for relevant security and administrative actions.
7. **Non-Regression:** Existing functionality is not broken by new changes.
8. **Controlled Production Verification:** Live verification is performed only after authorized deployment.

---

## 3. 🔍 Testing Scope

### 3.1 Functional Testing
* **Onboarding & Auth:** User registration, email verification & OTP, registration recovery, progress & status tracking, login & session management.
* **User & Role Management:** User profile management, role & permission management, account status management.
* **Administration & Governance:** Country management, Country Admin assignment, user management, registration management, administrative review workflows, and audit trail.

### 3.2 Security Testing
* **Access & Identity:** Authentication enforcement, authorization enforcement, Role-Based Access Control (RBAC), access-level restrictions, and user ownership validation.
* **Abuse & Replay Protection:** OTP expiry and attempt limits, rate limiting, duplicate registration prevention, and session revocation.
* **Data & Endpoint Protection:** Unauthorized API access, sensitive data exposure prevention, and identity claim protection.

### 3.3 Database Testing
* **Schema & Migrations:** Migration execution, migration ordering, foreign key integrity, and unique constraints.
* **Transactions & Logic:** Database triggers, transaction atomicity, data consistency, audit record integrity, and identity reservation/release safeguards.

### 3.4 Regression Testing
Existing functionality must be retested whenever a code change may affect:
- Authentication & Registration
- Authorization & User Profiles
- Administrative Functions
- Database Relationships
- API Contracts
- Frontend Navigation

---

## 4. 🌐 Test Environments

| Environment | Purpose | Required Evidence |
| :--- | :--- | :--- |
| **`Local`** | Developer unit & feature testing | Console / test runner output |
| **`CI`** | Automated regression testing | GitHub Actions workflow run URL |
| **`Staging`** | Integrated workflow testing *(if available)* | Screenshots and execution logs |
| **`Production`** | Authorized live smoke & sanity verification | Controlled live test evidence |

> [!CAUTION]
> **Production Safeguard:** Production tests must **never** introduce destructive changes or use uncontrolled test data.

---

## 5. 🧪 Test Types

| Test Type | Description |
| :--- | :--- |
| **Positive** | Valid inputs and authorized user/admin actions |
| **Negative** | Invalid inputs, error handling, and unauthorized actions |
| **Boundary** | Minimum, maximum, length, and expiry thresholds |
| **Validation** | Required fields, data formats, and business rule checks |
| **Security** | Authentication, RBAC, and backend authorization enforcement |
| **Integration** | End-to-end interaction across frontend, API, and database |
| **Regression** | Verification of previously working functionality after changes |
| **Concurrency** | Simultaneous requests, idempotency, and race conditions |
| **Migration** | Database schema upgrades and existing data integrity |
| **Smoke** | Basic live service health and critical path availability |

---

## 6. 📝 Test Case Requirements

Every test case in `TEST-CASE-CATALOG.md` must explicitly define:

- **Unique Test Case ID**
- **Feature or Module**
- **Test Objective**
- **Priority**
- **Preconditions**
- **Test Data**
- **User Role & Access Level**
- **User Actions**
- **Administrator Actions** *(where applicable)*
- **Input Conditions**
- **Expected Result**
- **Actual Result**
- **Execution Status**
- **Evidence Reference**

> [!NOTE]
> **Boolean Condition Rule:** `TRUE` and `FALSE` conditions—along with expected system behaviour for both—must be explicitly defined.
>
> | Condition | Meaning |
> | :---: | :--- |
> | **`TRUE`** | Email already exists in the system |
> | **`FALSE`** | Email does not exist in the system |

---

## 7. 📏 Test Execution Rules

1. Execute tests using controlled test accounts and approved fixtures.
2. Record actual observed results, never assumptions.
3. Do not mark a test `PASS` based solely on source-code inspection.
4. Document failed tests with clear, reproducible steps.
5. Mark blocked tests accurately and explain the blocking dependency.
6. Retest all failed cases after fixes are applied.
7. Perform relevant regression tests after any code or schema change.
8. Preserve verifiable evidence for significant test results.
9. **Never** expose passwords, OTP values, or complete identity numbers in evidence.
10. Do not perform unauthorized changes in production.

---

## 8. 📊 Test Result Status

| Status | Result | Definition |
| :---: | :--- | :--- |
| 🟢 | **`PASS`** | Actual result matches the expected result |
| 🔴 | **`FAIL`** | Actual result does not match the expected result |
| 🟡 | **`BLOCKED`** | Test cannot proceed because of a dependency or environment issue |
| ⚪ | **`NOT RUN`** | Test has not yet been executed |
| ➖ | **`NOT APPLICABLE`** | Test does not apply to the current scope |

---

## 9. 🚨 Severity Classification

| Level | Severity | Description |
| :---: | :--- | :--- |
| 🔥 | **`Critical`** | Major security breach, data loss, or complete system failure |
| 🟠 | **`High`** | Important feature failure or unauthorized access |
| 🟡 | **`Medium`** | Functional failure with limited impact or available workaround |
| 🔵 | **`Low`** | Minor defect, cosmetic flaw, or usability issue |
| ℹ️ | **`Informational`** | Observation, edge-case note, or improvement suggestion |

---

## 10. 🚦 Entry & Exit Criteria

### 📥 Entry Criteria (Testing May Begin When)
- [ ] The relevant implementation is available in the target environment.
- [ ] Required test data and fixtures are prepared.
- [ ] Required environment is accessible and stable.
- [ ] Upstream/downstream dependencies are available.
- [ ] Expected system behaviour is documented.
- [ ] Relevant acceptance criteria are defined.

### 📤 Exit Criteria (Testing Scope Is Complete When)
- [ ] All mandatory test cases have been executed.
- [ ] All `Critical` and `High` severity failures are resolved or formally accepted.
- [ ] All previously failed cases have been retested and verified.
- [ ] Required regression tests pass.
- [ ] Execution evidence is recorded in `TEST-EXECUTION-LOG.md`.
- [ ] Any outstanding limitations are documented.
- [ ] Acceptance criteria in `ACCEPTANCE-CRITERIA.md` are satisfied.

> [!IMPORTANT]
> **Release Gate:** A successful automated CI run alone does **not** establish complete feature acceptance.

---

## 11. 🚀 Production Verification Protocol

Production verification requires **explicit prior approval**. Before executing any verification in production:

1. **Target Confirmation:** Confirm the exact target production environment.
2. **Account Verification:** Confirm the designated, controlled test account.
3. **Non-Destructive Check:** Confirm the test does not modify or delete protected live data.
4. **Deployment Authorization:** Confirm any required deployment or migration has been formally authorized.
5. **Rollback Readiness:** Prepare rollback or recovery procedures where applicable.

> Record the **production verification date**, **executed test case IDs**, **final results**, and **sanitized evidence** in `TEST-EXECUTION-LOG.md`.

---

## 12. 🔗 Related Documents

* [`README.md`](./README.md) — QA documentation overview and instructions
* [`TEST-CASE-CATALOG.md`](./TEST-CASE-CATALOG.md) — Detailed test cases, inputs, and expected results
* [`TEST-EXECUTION-LOG.md`](./TEST-EXECUTION-LOG.md) — Actual test execution records and evidence
* [`ACCEPTANCE-CRITERIA.md`](./ACCEPTANCE-CRITERIA.md) — Functional, security, and business acceptance criteria

---

## 13. 🔄 Maintenance

This Test Plan must be reviewed and updated whenever **testing scope**, **system architecture**, **security requirements**, or **approved business rules** change.
