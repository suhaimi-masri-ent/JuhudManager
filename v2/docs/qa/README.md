# 🧪 JuhudManager V2 — QA Documentation

> **Official Quality Assurance (QA), testing, verification, and acceptance documentation for JuhudManager V2.**

---

## 1. 🎯 Purpose

This directory serves as the central, shared reference for:
- **Developers**
- **QA Testers**
- **System Administrators** (involved in testing)
- **Release Reviewers**
- **Project Maintainers**

---

## 2. 📂 Documentation Structure

| Document | Purpose |
| :--- | :--- |
| [`README.md`](./README.md) | QA documentation overview and instructions |
| [`TEST-PLAN.md`](./TEST-PLAN.md) | Testing scope, strategy, environment, and prerequisites |
| [`TEST-CASE-CATALOG.md`](./TEST-CASE-CATALOG.md) | Detailed test cases, inputs, conditions, and expected results |
| [`TEST-EXECUTION-LOG.md`](./TEST-EXECUTION-LOG.md) | Actual test execution records and evidence |
| [`ACCEPTANCE-CRITERIA.md`](./ACCEPTANCE-CRITERIA.md) | Functional, security, and business acceptance criteria |

---

## 3. 📊 Test Result Definitions

| Status | Result | Meaning |
| :---: | :--- | :--- |
| 🟢 | **`PASS`** | Actual result matches the expected result |
| 🔴 | **`FAIL`** | Actual result differs from the expected result |
| 🟡 | **`BLOCKED`** | Test cannot proceed due to a dependency or environment issue |
| ⚪ | **`NOT RUN`** | Test has not yet been executed |
| ➖ | **`NOT APPLICABLE`** | Test does not apply to the current scope |

> [!IMPORTANT]
> **Verification Rule:** A test must **not** be marked `PASS` based solely on source-code inspection. Runtime execution evidence is strictly required where applicable.

---

## 4. ⚙️ Test Condition Definitions

Every test case in the catalog must explicitly define the following parameters:

* **Preconditions:** System state required before test execution.
* **Input Data:** Specific payloads, parameters, or test fixtures used.
* **User Actions:** Step-by-step interactions performed by the end user.
* **Administrator Actions:** Administrative steps required *(where applicable)*.
* **Positive Conditions:** Valid paths and expected happy-path flows.
* **Negative Conditions:** Invalid inputs, boundary cases, and error states.
* **Expected System Behaviour:** Defined outcome according to specifications.
* **Actual System Behaviour:** Observed outcome during test execution.
* **Evidence & Execution Result:** Supporting proof and final status tag.

> [!NOTE]
> **Boolean Conditions:** Any boolean condition must explicitly state what **`TRUE`** and **`FALSE`** mean within the specific context of that test case.

---

## 5. 🧾 Evidence Requirements

Where applicable, test execution logs must record:

- **Test Case ID**
- **Execution Date & Time**
- **Environment** (`local`, `CI`, `staging`, or `production`)
- **Tester Reference**
- **Actual Result**
- **Visual/Run Proof** *(Screenshot or GitHub Actions run URL)*
- **Relevant Audit Event ID**
- **Related GitHub Issue or Pull Request**

> [!CAUTION]
> **Security & Privacy Policy:** **NEVER** record passwords, OTP values, complete National ID numbers, or other sensitive authentication credentials in QA evidence or logs.

---

## 6. 🛡️ Testing Principles

1. **Data Integrity:** Production data must not be deleted or modified merely to create test conditions.
2. **Test Isolation:** Always use controlled test accounts and isolated fixtures.
3. **Privacy Compliance:** Never use another person's real identity information.
4. **Negative Coverage:** Negative and unauthorized-access scenarios must be explicitly tested.
5. **Backend Enforcement:** Security restrictions must be verified at the backend/API level, not only through the UI.
6. **Change Control:** Production deployments and database migrations require explicit approval.
7. **Holistic Acceptance:** Automated test success does not automatically establish complete business acceptance.
8. **Alignment:** Documentation and implementation must remain consistent with approved project decisions.

---

## 7. 🔗 Related Documentation

* **Technical Documentation:** [`v2/docs/`](../docs/)
* **Registration Lifecycle:** [`v2/docs/ISSUE-11-REGISTRATION-LIFECYCLE.md`](../docs/ISSUE-11-REGISTRATION-LIFECYCLE.md)
* **Defect & Audit Tracking:** GitHub Issues & Pull Requests

---

## 8. 🔄 Maintenance Policy

QA documentation must be reviewed and updated whenever:

- [ ] A new feature is introduced.
- [ ] Existing business rules change.
- [ ] A test case is added, modified, or retired.
- [ ] A defect is discovered or resolved.
- [ ] Acceptance criteria are revised.
- [ ] A release verification is completed.
