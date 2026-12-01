# JuhudManager V2 — Registration-to-User Lifecycle Specification

| Attribute | Details |
| :--- | :--- |
| **Document ID** | `JMV2-RUL-001` |
| **Version** | `v1.0` — *Consolidation Draft* |
| **Status** | 📝 *Draft — Policy and Workflow Review* |
| **Scope** | Registration Management, User Management and Account Lifecycle |
| **Repository Path** | `v2/docs/REGISTRATION_TO_USER_LIFECYCLE_SPEC_V2.md` |

---

## 1. Purpose

This specification defines the coordinated lifecycle of an individual from registration through identity verification, registration review, account creation, activation, user management and subsequent account lifecycle actions.

It consolidates the requirements previously maintained in:

* `REGISTRATION_MANAGEMENT_SPEC_V2.md`
* `USER_MANAGEMENT_SPEC_V2.md`
* `ACCOUNT_LIFECYCLE_SPEC_V2.md`

The purpose is to ensure that registration records, user accounts, authentication, authorization and account status remain consistent without treating them as the same entity or process.

> **Note:** This document defines intended system behaviour. It does not confirm that every requirement has been implemented.

---

## 2. Scope and Responsibilities

This specification covers:

1. Registration Management.
2. Registration Method A and Method B.
3. Identity verification and registration approval.
4. Account creation and activation.
5. User Management.
6. Account status and access level.
7. Role and access assignment workflow.
8. Disablement, suspension and reactivation.
9. Archive and Restore.
10. Account recovery.
11. Session and token lifecycle.
12. Registration expiry and identity integrity.
13. Audit and notification integration.
14. Functional and security acceptance criteria.

The following documents remain authoritative for their respective subjects:

| Document | Responsibility |
| :--- | :--- |
| `AUTH.md` | Authentication, registration credentials, OTP, login and credential security |
| `UAC_MATRIX.md` | Authorization, role, access level, scope, appointment and permissions |
| `MASTER_DECISION_REGISTER.md` | Approved and provisional policy decisions |
| `OPEN_DECISIONS_REGISTER.md` | Unresolved policy decisions |
| `AUDIT_NOTIFICATION_SPEC_V2.md` | System-wide audit and notification requirements |
| `JMV2001-Ahbab-Profile-Account-Management.md` | Ahbab profile, address, contact and identity maintenance |
| `DASHBOARD_NAVIGATION_SPEC_V2.md` | Dashboard and navigation behaviour |

Where this document describes an authorization rule, `UAC_MATRIX.md` remains the authority for the detailed permission model.

---

## 3. Core Principles

1. Every individual must have one primary `user_id`.
2. Registration records and user accounts are separate records.
3. One registration must not create duplicate user accounts.
4. Registration status, identity-verification status, account status, access level and role are independent dimensions.
5. Identity verification does not automatically grant operational access.
6. Registration approval does not automatically grant an administrative role.
7. Account activation does not automatically grant `FULL` access.
8. Administrative actions must respect the actor's authorization and organizational scope.
9. Frontend restrictions must always be enforced by the backend.
10. Historical registration, identity and account records must not be silently deleted.
11. A failed data retrieval must never be represented as an empty result or zero count.
12. A documented requirement does not constitute proof of implementation.

---

## 4. Registration Management

### 4.1 Purpose

Registration Management provides authorized administrators with a centralized interface to review, verify, approve, reject and track registration records.

* It must support both **Method A** and **Method B**.
* A registration record must remain discoverable after its corresponding user account has been created.
* Registration Management and User Management must not create duplicate records merely because they display related information.

### 4.2 Administrative Scope

Access must be restricted according to the applicable authorization.

| Actor | Intended Scope |
| :--- | :--- |
| `SUPER_ADMIN` | Global scope, subject to UAC |
| `Country ADMIN` | Authorized country scope |
| `Appointed Registration Officer` | Explicitly appointed verification scope |
| `Ordinary user` | No administrative registration-management access |

An appointment as **Registration Officer** is a scoped verification responsibility. It must not automatically grant general User Management or account-administration permissions.

All list, detail and action endpoints must enforce scope on the backend.

### 4.3 Registration Listing

The listing should provide, where applicable:

* Registration reference.
* Applicant name.
* Registration method.
* Registration status.
* Identity-verification status.
* Country or authorized scope.
* Submission date.
* Last-updated date.
* Related user account reference, if provisioned.
* Required follow-up action.

The interface must distinguish registration records from provisioned user accounts. A registration must not disappear from the listing merely because account provisioning has occurred.

### 4.4 Dashboard Counter Integration

The Admin Dashboard should provide three registration indicators:

* **Pending**
* **Require Attention**
* **Awaiting Identity Verification**

**Counter Rules:**
* These categories may overlap. They are not mutually exclusive and must not be added together as a total.
* Each indicator must open Registration Management with the appropriate filter applied.
* Counter results must respect the viewer's authorization scope.
* Counts must be retrieved from actual database records. Dummy or hardcoded counts are not acceptable.
* A database or API retrieval failure must display an error state, not zero.
* Exact counter membership and calculation rules remain subject to `ODR-021`.

### 4.5 Registration Detail View

An authorized administrator should be able to inspect:

* Registration reference and method.
* Applicant information permitted by authorization.
* Registration status and history.
* Identity-verification status and evidence references.
* Verification officer and appointment scope, where applicable.
* Review and approval history.
* Required actions and outstanding issues.
* Related user account, if provisioned.
* Relevant audit and notification history.

> **Security & Privacy Constraints:**
> * Sensitive identity documents and evidence must not be exposed beyond the authorized purpose.
> * Internal administrative notes must not be exposed through applicant-facing status tracking.

---

## 5. Registration Methods

### 5.1 Method A — Verifiable Email Registration

Method A supports self-registration using an email address that can be verified.

**Confirmed Baseline:**
1. Email is the verification channel for Method A.
2. WhatsApp or phone number is not mandatory.
3. National ID may be collected or verified later according to the approved workflow.
4. Email verification does not itself constitute final registration approval.
5. Registration approval and account activation must follow the approved Method A sequence.

The exact Method A account-activation sequence remains subject to `ODR-017`. No implementation assumption may treat Method A as identical to Method B without an explicit decision.

### 5.2 Method B — Registration Without Verifiable Email

Method B supports applicants who do not have an email address that can be verified.

* A phone or WhatsApp number may be available, but is not mandatory.
* A person must not be excluded from Method B solely because they have no email address or phone number.
* Verification may be conducted **face-to-face** or **remotely**.

**Authorized Verifiers:**
* `Country ADMIN`; or
* An officially appointed `Registration Officer` acting within the appointment scope.


### 5.3 Method B Identity Verification

Remote verification may use:

- Live video verification; or
- Submitted video or other approved evidence.

Video evidence is not mandatory for every Method B applicant.

Where video is considered necessary:

1. The verification officer records why video evidence is required.
2. The applicant is informed of its purpose.
3. The requirement is subject to approval by an Admin with the appropriate authority.
4. If the applicant cannot provide video evidence, an Admin may consider an alternative verification method.
5. Video evidence does not automatically approve a registration.
6. Final approval remains a manual administrative decision.

Evidence handling, retention, access and deletion rules must follow the approved privacy and evidence-governance requirements.

Detailed governance remains linked to ODR-020 and ODR-015.

### 5.4 Method B Approval and Activation Sequence

The approved direction is:

1. Applicant submits registration information.
2. Authorized officer conducts identity verification.
3. Verification outcome and evidence references are recorded.
4. Admin reviews the registration.
5. Admin approves the registration.
6. System creates the user account.
7. Applicant receives a one-time activation code through an approved secure handover method.
8. Where no contact channel exists, the activation code may be handed over in person.
9. Applicant uses the code to establish their own permanent password privately.
10. Admin must not see or set the applicant's permanent password.
11. Once activation is successfully completed, the account starts as `ACTIVE + LIMITED`.
12. Admin subsequently reviews and assigns the appropriate role and access level.

`ACTIVE + LIMITED` does not grant full operational access.

Activation-code expiry, reissue, attempt limits and detailed security controls remain subject to ODR-019.

### 5.5 Registration Status Tracking

Applicant-facing status tracking must be separate from normal account login.

The proposed mechanism uses:

- Registration Reference; and
- Status Access Code.

The applicant should be able to view permitted information such as:

- Registration reference.
- Submission date.
- Current registration status.
- Last update.
- Required applicant action.
- Relevant instructions.

The portal must not disclose full National ID, identity documents or internal administrative notes.

Security controls should include hashed access codes, rate limits, attempt limits, audit records and controlled revocation or regeneration.

Applicants without email or phone access must have a safe way to retain their reference and access code. Lost credentials must require identity verification before reissue.

This remains subject to ODR-022.

## 6. Registration Review and Administrative Actions

Authorized administrators may perform actions permitted by their scope, including:

- Review registration.
- Record identity-verification results.
- Request additional information.
- Record a reason for further verification.
- Approve registration.
- Reject registration.
- Record applicant withdrawal.
- Manage duplicate or abandoned registration cases according to approved rules.

Every action must validate:

1. Actor authorization.
2. Country or appointment scope.
3. Current registration state.
4. Permitted state transition.
5. Required evidence or reason.
6. Concurrency and idempotency conditions.

A submitted request must not be displayed as an approved decision until the backend has successfully recorded the decision.

## 7. User Management

### 7.1 Purpose

User Management provides authorized administrators with a controlled interface to view and manage provisioned user accounts.

It is distinct from Registration Management.

Registration Management handles applicant registration records.

User Management handles provisioned user accounts and their lifecycle.

### 7.2 User Listing

The interface should support:

- User ID.
- Name and permitted profile information.
- Account status.
- Registration status.
- Access level.
- Assigned role.
- Country or organizational assignment.
- Registration reference.
- Relevant account activity.
- Last-updated information.

Account status, registration status, access level and role must be displayed separately.

### 7.3 Search and Filters

Search and filtering may include:

- User ID.
- Applicant or user name.
- Registration reference.
- Country.
- Account status.
- Registration status.
- Access level.
- Role.
- Creation date.
- Last-updated date.

All search and filter operations must preserve authorization scope.

Pagination must not cause eligible records to become inaccessible.

Joins between registration, user, role and identity records must not create duplicate user rows.

### 7.4 User Detail View

An authorized administrator should be able to view the information permitted by their scope, including:

- Account information.
- Profile information.
- Registration information.
- Account status and access level.
- Role assignments.
- Country and organizational assignments.
- Identity history.
- Relevant account activity.
- Relevant audit references.

Sensitive credentials, password hashes, OTPs and session tokens must never be displayed.

### 7.5 Relationship Between Registration and User Management

Registration Management and User Management must maintain a consistent relationship.

1. A registration record remains identifiable after account provisioning.
2. A provisioned user must retain a link to the originating registration where applicable.
3. Registration approval must not create multiple user accounts.
4. Registration status and account status must remain independent.
5. User Management must not silently modify historical registration decisions.
6. Registration Management must not be treated as a replacement for User Management.

## 8. Account Dimensions and Status

### 8.1 Independent Dimensions

The system must distinguish:

| Dimension | Meaning |
|---|---|
| Registration status | Progress of an applicant's registration |
| Identity-verification status | Whether identity checks have been completed |
| Account status | Whether the account is operationally eligible |
| Access level | The permitted general level of access |
| Role | Assigned system responsibility |
| Appointment | Scoped operational responsibility |
| Resource permission | Permission over a specific resource |

A change in one dimension must not silently change another dimension.

### 8.2 ACTIVE

`ACTIVE` means the account is active and may be eligible to authenticate, subject to access level, role, scope and other authorization conditions.

`ACTIVE` alone does not imply FULL access.

### 8.3 ACTIVE + LIMITED

`ACTIVE + LIMITED` is an active account with restricted access.

A permitted LIMITED user may:

- Log in when account eligibility allows.
- View their own profile.
- View permitted account and registration status information.
- View relevant notifications.
- Update Date of Birth.
- Update Gender.
- Update Marital Status.
- Update Employment Status.

A LIMITED user must not:

- Access normal operational modules.
- Access administrative functions.
- View other users' data.
- Manage roles or access assignments.
- Update profile fields outside the approved four-field allowlist.

For `UNDER_REVIEW` + `ACTIVE` + `LIMITED`, the same four-field allowlist applies while the applicant awaits review.

Backend enforcement must match frontend restrictions.

### 8.4 FULL Access

FULL access is subject to:

- Account eligibility.
- Assigned role.
- Organizational scope.
- Appointment and delegation.
- Resource-level permissions.
- Applicable profile and identity rules.

FULL access must not be inferred merely from successful registration or account activation.

### 8.5 DISABLED

A `DISABLED` account must not be able to log in through normal login.

Disablement must:

1. Terminate active sessions.
2. Revoke applicable authentication tokens.
3. Preserve user and historical records.
4. Record the actor, reason and timestamp.
5. Notify the user through an approved channel.
6. Provide the applicable appeal or review process.
7. Prevent automatic reactivation through OTP, password reset or identity changes.

`DISABLED` is not equivalent to `LIMITED`.

### 8.6 SUSPENDED

`SUSPENDED` is a separate account state.

A suspended account must be restricted from normal login and access according to the approved security policy.

Password Reset, OTP verification and identity changes must not automatically remove suspension.

The suspension reason, actor, timestamp and decision must be recorded.

Suspension duration, review and appeal details remain subject to the relevant policy decisions.

### 8.7 Status Precedence

Account restrictions must take precedence over access-level permissions.

A previous `LIMITED` or `FULL` access level must not bypass a `DISABLED` or `SUSPENDED` state.

The backend must reject invalid combinations and transitions.

## 9. Role and Access Assignment

Account activation and role assignment are separate processes.

For Method B, successful activation starts at `ACTIVE + LIMITED`.

Subsequent role and access review must be performed by an authorized administrator.

Role assignment must follow `UAC_MATRIX.md`.

The system must distinguish:

- Global SUPER_ADMIN responsibility.
- Country ADMIN responsibility.
- Relationship-based Ahbab access.
- Scoped appointments and delegations.
- Resource-level permissions.

No registration approval, identity verification or account activation may automatically grant an administrative role unless explicitly authorized by an approved policy.

The rule governing whether every approved registration receives an AHBAB role remains subject to the relevant decision record.

## 10. Account Disablement, Suspension and Reactivation

### 10.1 Disablement Workflow

A disablement action must:

1. Validate the actor's authorization and scope.
2. Validate the target account and current state.
3. Require the appropriate reason and justification.
4. Record the decision.
5. Update the account state.
6. Terminate active sessions.
7. Revoke applicable tokens.
8. Create the required audit event.
9. Send the appropriate notification.
10. Preserve historical role and organizational records unless a separate authorized action changes them.

### 10.2 Suspension Workflow

Suspension must be treated as a separate administrative decision.

The system must validate authority, reason, scope and permitted transition.

Suspension must not be implemented as an undocumented alias for disablement.

### 10.3 Reactivation

Reactivation requires an authorized administrative decision.

The process must:

- Validate authorization and scope.
- Record the reason and decision.
- Preserve previous status history.
- Notify the user.
- Keep old sessions and revoked tokens invalid.
- Apply any required credential-security procedure.

Reactivation must not automatically restore roles or organizational relationships that have been separately terminated.

Password Reset does not constitute reactivation.

### 10.4 Appeal

An account-disable appeal must remain separate from account recovery.

The existing policy baseline provides:

- One appeal per disablement action.
- Review by an appropriately higher-level Admin.
- The original disabling Admin must not decide the appeal.
- Appeal submission does not reactivate the account.
- An approved appeal permits the authorized reactivation process to proceed.
- A rejected appeal leaves the account disabled.
- The appeal and decision must be audited and communicated.

Suspension appeal rules must not automatically be assumed to be identical to disablement appeal rules.

## 11. Archive and Restore

Archive and Restore must remain separate from:

- DISABLED.
- SUSPENDED.
- REACTIVATE.

The system must not assume that:

- Archive automatically disables an account.
- Archive automatically suspends an account.
- Restore automatically reactivates an account.

Before these operations are treated as finalized lifecycle actions, the specification and implementation must establish:

1. Record changes.
2. Login and session effects.
3. Role and access effects.
4. Country and organizational assignment effects.
5. Required authority.
6. Required reason and justification.
7. Notification requirements.
8. Audit events.

Until the mapping is approved, Archive and Restore remain separate operations requiring policy and implementation verification.

## 12. Password and Account Recovery

### 12.1 Password Reset

Password Reset is a required V2 capability but has not been confirmed as implemented.

The baseline requirements are:

| Setting | Requirement |
|---|---|
| Verification method | Verified email OTP |
| OTP length | 6 digits |
| OTP expiry | 5 minutes |
| Maximum attempts | 5 |
| Resend cooldown | 60 seconds |
| Minimum password length | 12 characters |

A successful reset must only be reported after the new password hash has been securely stored.

Following successful reset:

- Revoke all applicable active sessions.
- Revoke refresh tokens and related tokens.
- Record the audit event.
- Send a security notification.
- Do not expose OTP or password values in logs or notifications.

### 12.2 Admin-Assisted Account Recovery

Admin-Assisted Account Recovery is separate from self-service Password Reset.

Where a user cannot access the registered email:

- An authorized Admin may conduct identity verification.
- The process must not expose or allow the Admin to know the user's permanent password.
- Credential establishment must use a secure process.
- Relevant sessions and tokens must be revoked where required.
- All actions must be audited.
- Recovery must not automatically reactivate a DISABLED or SUSPENDED account.

Detailed recovery rules remain subject to ODR-016.

### 12.3 Recovery and Reactivation Separation

Password Reset and account recovery must not:

- Change DISABLED to ACTIVE.
- Change SUSPENDED to ACTIVE.
- Restore terminated roles.
- Grant additional access.
- Approve a pending registration.
- Restore terminated organizational membership.
- Bypass an appeal or administrative review.

## 13. Session and Token Lifecycle

The current session policy baseline is:

| Setting | Value |
|---|---|
| Idle timeout | 30 minutes |
| Maximum session lifetime | 12 hours |

Session and token controls must respond to security-sensitive lifecycle events.

At minimum:

- Disablement terminates active sessions and applicable tokens.
- Suspension terminates access according to the approved security policy.
- Password Reset revokes all applicable sessions and tokens.
- Reactivation does not restore old sessions.
- Users may manage their own sessions where supported.
- Administrative session inspection must be explicitly authorized and audited.

No secret token or credential may be displayed in account activity history or audit records.

## 14. Registration Expiry and Identity Integrity

Registration expiry must not silently release identity claims.

The current baseline provides:

- A 30-day draft registration expiry.
- Configurable expiry of 1–365 days for new drafts.
- Identity claims must not automatically become available merely because a draft expires.
- Duplicate and abandoned registration handling must preserve identity integrity.
- Re-registration and recovery must follow their respective approved workflows.

Retention and cleanup periods remain subject to ODR-015.

The system must preserve:

- Registration history.
- Identity-claim history.
- Relevant verification and approval records.
- User-account linkage.
- Audit history.

Duplicate handling must be safe under concurrent requests and repeated submissions.

## 15. Audit and Notification Integration

This specification defines lifecycle events that must be integrated with the system-wide audit and notification controls.

Relevant events include:

- Registration submission and update.
- Identity verification.
- Registration approval or rejection.
- Account creation and activation.
- Role and access assignment.
- Disablement and suspension.
- Reactivation.
- Appeal submission and decision.
- Password Reset and account recovery.
- Session and token revocation.
- Archive and Restore, if retained.

Audit records should identify the actor, target record, action, previous and new state where applicable, reason, timestamp and relevant reference.

Audit and notification implementation details remain governed by `AUDIT_NOTIFICATION_SPEC_V2.md`.

Sensitive credentials, OTPs, activation codes and session tokens must not appear in ordinary audit descriptions or notifications.

## 16. Error Handling and Data Integrity

The system must distinguish:

- No matching records.
- No records within authorized scope.
- Loading state.
- Data retrieval failure.
- Unauthorized access.
- Expired or unavailable record.
- Invalid lifecycle transition.
- Concurrent modification.
- Repeated request.
- Notification delivery failure.
- Audit persistence failure.

A failed database read must not be presented as zero records.

A failed administrative action must not be displayed as successful.

Security-sensitive transitions must be transactionally safe or have a documented recovery mechanism.

The backend must reject invalid transitions rather than silently forcing a new state.

## 17. Functional and Security Acceptance Criteria

The consolidated lifecycle is acceptable only when tests demonstrate:

### Registration

1. Method A and Method B are represented correctly.
2. Method A does not require phone or WhatsApp.
3. Method B does not require email or phone.
4. Method B verification is restricted to authorized officers and Admins.
5. Remote video evidence does not automatically approve registration.
6. Method B follows the approved activation sequence.
7. Registration records remain visible after account provisioning.
8. Duplicate and abandoned registrations are handled without corrupting identity claims.
9. Registration expiry does not automatically release identity claims.
10. Applicant status tracking does not expose sensitive internal information.

### User Management

11. Administrators can view only records within their authorized scope.
12. Registration and account records remain correctly linked.
13. Search, filters and pagination preserve authorization.
14. Registration status and account status are displayed separately.
15. Access level and role are displayed separately.
16. No duplicate user rows are created by record joins.
17. Administrative actions are validated by the backend.

### Account Lifecycle

18. Method B activation starts as `ACTIVE + LIMITED`.
19. Role assignment is separate from account activation.
20. LIMITED users can update only the four approved fields.
21. `UNDER_REVIEW` + `ACTIVE` + `LIMITED` permits only the four approved profile updates.
22. Backend field restrictions match frontend restrictions.
23. DISABLED accounts cannot log in.
24. SUSPENDED accounts cannot log in.
25. Disablement and suspension enforce the required session and token restrictions.
26. Password Reset does not reactivate an account.
27. OTP and identity changes do not reactivate an account.
28. Reactivation requires an authorized and audited decision.
29. Reactivation does not restore revoked sessions.
30. Archive and Restore cannot bypass canonical account restrictions.
31. Appeal and account recovery remain separate processes.

### Audit, Notification and Integrity

32. Relevant lifecycle transitions are auditable.
33. Sensitive credentials are not exposed in logs or notifications.
34. Notification failure does not silently corrupt account state.
35. Retrieval failures are not represented as empty results.
36. Concurrent and repeated actions do not create duplicate or invalid transitions.
37. Unresolved policy decisions remain unresolved until formally approved.
38. Implementation status is supported by code, tests and operational evidence.

## 18. Related GitHub Issues

The following issues remain separate and must be cross-linked where relevant.

| Issue | Scope |
|---|---|
| #11 | Duplicate and abandoned registrations only |
| #12 | Pending registration visibility in Registration Management |
| #13 | Backend enforcement for `UNDER_REVIEW` / `LIMITED` profile updates |

These issues must not be expanded into a single omnibus issue.

## 19. Open Policy Dependencies

The following decisions must remain governed by `OPEN_DECISIONS_REGISTER.md`:

| ODR | Subject |
|---|---|
| ODR-015 | Retention and cleanup periods |
| ODR-016 | Admin-assisted recovery without verified email |
| ODR-017 | Method A account activation sequence |
| ODR-018 | Method B login identifier and authentication |
| ODR-019 | Method B one-time activation-code security |
| ODR-020 | Remote identity verification evidence governance |
| ODR-021 | Registration Dashboard counter definitions |
| ODR-022 | Applicant Registration Status Tracking Portal |

Other unresolved matters, including Archive/Restore mapping, suspension policy and role-assignment details, must remain open in the relevant decision records.

This specification does not resolve an ODR merely by describing a proposed workflow.

## 20. Related Documents and Precedence

This specification must be read together with:

- `AUTH.md`
- `UAC_MATRIX.md`
- `MASTER_DECISION_REGISTER.md`
- `OPEN_DECISIONS_REGISTER.md`
- `AUDIT_NOTIFICATION_SPEC_V2.md`
- `DASHBOARD_NAVIGATION_SPEC_V2.md`
- `JMV2001-Ahbab-Profile-Account-Management.md`
- `ISSUE-11-REGISTRATION-LIFECYCLE.md`

Subject authority:

1. `MASTER_DECISION_REGISTER.md` — approved and provisional policy decisions.
2. `OPEN_DECISIONS_REGISTER.md` — unresolved decisions.
3. `AUTH.md` — authentication and credential policy.
4. `UAC_MATRIX.md` — authorization and permission rules.
5. This document — coordinated registration-to-user lifecycle.
6. `JMV2001-Ahbab-Profile-Account-Management.md` — profile, address and identity maintenance.
7. `AUDIT_NOTIFICATION_SPEC_V2.md` — system-wide audit and notification controls.

A conflict must be recorded and reconciled. It must not be silently resolved by implementation.

---

**Document Status: DRAFT — POLICY AND WORKFLOW REVIEW**

**No implementation, migration or production deployment is authorized by this draft.**
