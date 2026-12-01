# JuhudManager V2 — Registration Management Specification

| Atribut | Maklumat |
| :--- | :--- |
| **Status** | 📝 *Draft for Policy and Workflow Alignment* |
| **Scope** | Registration Management |

### 📄 Related Documents
* `MASTER_DECISION_REGISTER.md`
* `OPEN_DECISIONS_REGISTER.md`
* `AUTH.md`
* `UAC-MATRIX.md`
* `DASHBOARD-NAVIGATION-SPEC-V2.md`
* `ISSUE-11-REGISTRATION-LIFECYCLE.md`

### 🐞 Related Issues
* **Issue #11** — Duplicate and abandoned registrations
* **Issue #12** — Pending registration visibility in Registration Management
* **Issue #13** — `UNDER_REVIEW` / `LIMITED` profile update restrictions

---

## 1. Purpose

Registration Management provides authorized administrators with a centralized interface to view, review, track and manage registration records throughout the approved registration lifecycle.

It must support both:

- Method A — Registration using a verifiable email address.
- Method B — Registration without a verifiable email address.

Registration Management must distinguish registration records from provisioned user accounts.

A registration record must not disappear merely because an account record has also been created.

## 2. Access and Administrative Scope

Access must be enforced by the backend.

| Actor | Permitted scope |
|---|---|
| SUPER_ADMIN | Global scope, subject to system authorization |
| Country ADMIN | Authorized country scope |
| Officially appointed Registration Officer | Documented appointment scope and permitted functions |
| Other users | No Registration Management access unless explicitly authorized |

A Registration Officer does not automatically receive general ADMIN privileges.

Registration verification authority and registration approval authority are separate.

A Registration Officer may perform identity verification only within the documented appointment scope. Registration approval remains with an authorized Admin.

## 3. Registration Listing

The registration list must:

- Display eligible registration records within the viewer's scope.
- Include both Method A and Method B records.
- Display the registration reference.
- Display the applicant's permitted identifying information.
- Display registration method.
- Display registration status.
- Display relevant identity-verification status.
- Display submission and last-update timestamps.
- Indicate whether an associated user account exists.
- Support pagination.
- Support search and filtering.
- Provide a clear loading, empty and error state.

A record must not be omitted merely because it has an associated user account.

The list must not expose full National ID numbers, passwords, OTPs, activation codes or confidential identity evidence.

## 4. Dashboard Counter Integration

Registration Management must support navigation from the three ADMIN Dashboard indicators:

1. Pending.
2. Require Attention.
3. Awaiting Identity Verification.

Selecting an indicator must open Registration Management with the corresponding filter applied.

The counter categories may overlap.

The precise category definitions must follow ODR-021. This specification must not invent independent category rules.

If a counter filter is unavailable or fails, the interface must show an appropriate error rather than silently presenting an empty result.

## 5. Registration Detail View

An authorized administrator may open a registration record to view its permitted details.

The detail view should distinguish:

- Applicant-submitted information.
- Registration method.
- Registration status.
- Identity-verification status.
- Account status, if an account exists.
- Access level, if assigned.
- Relevant registration history.
- Outstanding applicant actions.
- Outstanding administrative actions.
- Relevant audit history, subject to permission.

Sensitive identity values and evidence must follow the approved privacy and access-control rules.

Internal administrative notes must not be exposed to the applicant.

## 6. Method A — Email Registration

Method A supports applicants who have an email address that can be verified.

Registration Management must distinguish:

- Email verification.
- Identity verification.
- Registration review.
- Registration approval.
- Account activation.
- Role and access assignment.

Successful email OTP verification does not automatically mean that identity verification or registration approval is complete.

The Method A account activation sequence remains subject to ODR-017.

The system must not assume that Method A follows the Method B activation-code process.

## 7. Method B — Registration without Verifiable Email

Method B supports applicants who do not have an email address that can be verified.

A phone or WhatsApp number is optional and is not a mandatory condition for retaining an account.

The workflow must support:

- Face-to-face identity verification.
- Remote identity verification.
- Live video verification where required and approved.
- Submitted video or other evidence where required and approved.
- Manual Admin review.
- Alternative verification consideration where video cannot be provided.

Video evidence is not mandatory for every Method B registration.

The verification officer must record the reason when video evidence is required and inform the applicant of its purpose.

Video submission must never trigger automatic registration approval.

After minimum identity verification and Admin approval:

1. The account is created.
2. A one-time activation code is issued through an approved secure handover process.
3. The applicant establishes their own password privately.
4. The account becomes ACTIVE + LIMITED.
5. Subsequent role and access review is performed separately by an authorized Admin.

The one-time activation code security requirements remain subject to ODR-019.

The Method B login identifier and authentication rules remain subject to ODR-018.

## 8. Review and Administrative Actions

The interface may display actions only when:

- The actor has the required permission.
- The actor is within the applicable administrative scope.
- The registration is in an eligible state.
- The requested transition is supported by the approved lifecycle.
- Required verification and approval conditions are satisfied.

Actions must not be inferred solely from the presence of a button in the interface.

Any supported review action must:

- Validate eligibility on the backend.
- Preserve registration history.
- Record the acting administrator.
- Record the action and timestamp.
- Record a mandatory reason where required.
- Trigger relevant notifications where required.
- Prevent unauthorized or invalid state transitions.

Approval, rejection, identity verification, account activation and role assignment are separate operations.

## 9. Relationship with User Management

Registration Management and User Management serve different purposes.

Registration Management focuses on the registration lifecycle.

User Management focuses on provisioned user accounts and their account, role and access administration.

Where a registration has an associated user account, the interface may provide a controlled link to the corresponding User Management record.

The relationship must use the correct underlying user and registration identifiers.

The system must not create a duplicate user merely because an administrator opens or reviews a registration record.

A registration must remain traceable after account provisioning.

## 10. Status and History Integrity

The interface must distinguish:

- Registration status.
- Identity-verification status.
- Account status.
- Access level.
- Role and appointment status.

These states must not be treated as interchangeable.

The interface must display the authoritative status returned by the backend.

Historical transitions must remain traceable.

A rejected, expired, withdrawn or otherwise closed registration must not be silently converted into an active registration.

Re-registration and recovery must follow their respective approved workflows.

## 11. Search, Filtering and Pagination

The interface should support search and filtering using permitted fields, including:

- Registration reference.
- Applicant name.
- Registration method.
- Registration status.
- Identity-verification status.
- Country or authorized organizational scope.
- Submission date range.
- Last-updated date range.

Search and filtering must not bypass administrative scope.

Pagination must not cause eligible records to become inaccessible.

The system must avoid duplicate rows when joining registration and user-account data.

## 12. Error and Empty States

The interface must distinguish:

- No matching registrations.
- No registrations within the viewer's authorized scope.
- Loading in progress.
- Data retrieval failure.
- Unauthorized access.
- Expired or unavailable registration record.

A backend failure must never be represented as a genuine zero count.

The interface must provide a safe retry or recovery path where appropriate.

## 13. Audit and Notifications

Relevant administrative actions must be auditable.

Audit information should identify:

- Registration reference.
- Actor.
- Action.
- Previous state, where applicable.
- New state, where applicable.
- Reason, where required.
- Timestamp.
- Related verification or approval record.

Notifications must follow the approved notification policy.

Sensitive identity information, OTPs, passwords and activation codes must not be included in ordinary notification content or audit descriptions.

## 14. Security Requirements

The implementation must enforce:

- Backend authorization for every list, detail and action endpoint.
- Country and appointment scope restrictions.
- Applicant and registration ownership rules.
- Protection against unauthorized identity-data disclosure.
- Protection against invalid lifecycle transitions.
- Audit integrity.
- Rate limiting where applicable.
- Safe handling of concurrent administrative actions.

Frontend visibility is not a substitute for backend authorization.

## 15. Acceptance Criteria

Registration Management is acceptable when:

1. Authorized administrators can view eligible registrations within their scope.
2. Both Method A and Method B records are represented.
3. Registrations remain discoverable after account provisioning.
4. Registration status and account status are displayed separately.
5. Dashboard indicators open the appropriate filtered list.
6. Search, filtering and pagination preserve record visibility.
7. Unauthorized users cannot access records outside their scope.
8. Sensitive identity information is protected.
9. Administrative actions follow approved lifecycle rules.
10. Relevant actions are auditable.
11. Data retrieval errors are not represented as zero records.
12. Registration Management and User Management remain correctly linked without creating duplicate accounts.

## 16. Open Dependencies

The following must remain governed by the relevant decisions and specifications:

- ODR-017 — Method A Account Activation Sequence.
- ODR-018 — Method B Login Identifier and Authentication.
- ODR-019 — Method B One-Time Activation Code Security.
- ODR-020 — Remote Identity Verification Evidence Governance.
- ODR-021 — Registration Dashboard Counter Definitions.
- ODR-022 — Applicant Registration Status Tracking Portal.

No unresolved policy may be silently converted into an implementation assumption.
