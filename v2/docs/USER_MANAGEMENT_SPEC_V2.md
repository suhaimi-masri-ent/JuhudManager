# JuhudManager V2 — User Management Specification

| Atribut | Maklumat |
| :--- | :--- |
| **Status** | 📝 *Draft for Policy and Workflow Alignment* |
| **Scope** | User Management |

### 📄 Related Documents
* `MASTER_DECISION_REGISTER.md`
* `OPEN_DECISIONS_REGISTER.md`
* `AUTH.md`
* `UAC-MATRIX.md`
* `JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md`
* `REGISTRATION_MANAGEMENT_SPEC_V2.md`
* `DASHBOARD-NAVIGATION-SPEC-V2.md`

---


## 1. Purpose

User Management provides authorized administrators with a controlled interface to view and manage provisioned user accounts.

It covers:

- User account listing and search.
- Account details.
- Account and registration status visibility.
- Role and access assignment visibility.
- Country and organizational assignments.
- Profile and identity history.
- Account status administration.
- Account activity and audit history.
- Controlled account recovery and lifecycle actions where authorized.

User Management is separate from Registration Management.

Registration Management handles applicant registration workflows.

User Management handles provisioned user accounts and their lifecycle.

## 2. Core Principles

1. Every individual must retain one primary `user_id`.
2. Updating a profile must not create another user account.
3. Registration records and user accounts must remain correctly linked.
4. Account status, registration status, access level and role are separate concepts.
5. Profile management must not automatically grant roles or permissions.
6. Identity changes must preserve identity history.
7. Administrative actions must respect authorization and scope.
8. Sensitive actions must be auditable.
9. Account recovery must not automatically reactivate an account.
10. Account reactivation must not automatically restore terminated roles or organizational assignments.

## 3. Access and Administrative Scope

All User Management access must be enforced by the backend.

| Actor | Access scope |
|---|---|
| SUPER_ADMIN | Global user management within system authorization |
| Country ADMIN | Users within the authorized country scope, subject to approved permissions |
| Officially appointed Registration Officer | Only explicitly authorized registration-related functions within appointment scope |
| Other users | No administrative User Management access unless explicitly authorized |

Country ADMIN access to User Management must not be assumed to include global account administration.

A Registration Officer does not automatically receive general User Management or account-administration authority.

Exact permissions for listing users, viewing details, changing account status, assigning roles and reviewing audit history must follow the approved UAC Matrix.

The backend must validate the actor's actual assignments and scope for every request.

## 4. User Listing

The user list should display authorized user records with permitted information, including:

- User ID.
- Display name.
- Permitted contact information.
- Account status.
- Registration status, where applicable.
- Access level.
- Assigned roles.
- Country or organizational scope.
- Account creation date.
- Last updated date.

The list must:

- Support search.
- Support filtering.
- Support pagination.
- Avoid duplicate users when related registration or role records are joined.
- Preserve visibility of eligible accounts regardless of registration history.
- Distinguish loading, empty and retrieval-error states.
- Respect the viewer's administrative scope.

A user must not disappear from User Management merely because their registration is complete or because the associated registration record is displayed elsewhere.

## 5. Search and Filters

Search may use permitted fields such as:

- User ID.
- Name.
- Verified email, subject to permission.
- Other approved searchable identifiers.

Filters may include:

- Role.
- Account status.
- Registration status.
- Access level.
- Country.
- Creation date.
- Last updated date.

Search and filtering must not bypass authorization or country scope.

Full National ID, passwords, OTPs, activation codes and confidential identity evidence must not be exposed through ordinary search results.

## 6. User Detail View

An authorized administrator may open a user record to view permitted information.

The detail view should distinguish the following sections:

### 6.1 Account Information

- User ID.
- Account status.
- Access level.
- Registration status, where applicable.
- Account creation date.
- Last updated date.
- Relevant account lifecycle timestamps.

### 6.2 Profile Information

Display personal profile information according to the viewer's permissions.

Profile information must remain separate from authentication credentials and identity-verification evidence.

### 6.3 Registration Information

Where a registration record exists, display a controlled reference to the associated registration.

Registration history must remain accessible through Registration Management according to the viewer's authorization.

User Management must not duplicate or independently redefine registration approval workflows.

### 6.4 Role and Access Assignments

Display:

- Assigned roles.
- Assignment scope.
- Country assignments.
- Appointment information where applicable.
- Assignment status.
- Assignment history.

A role is not the same as an access level.

An access level does not independently grant a role or appointment.

### 6.5 Identity History

Display permitted identity metadata and verification history.

Full National ID, OTPs, passwords, activation codes and other authentication secrets must never be displayed.

Sensitive identity values must remain masked or hidden according to the approved privacy policy.

### 6.6 Account Activity

Display relevant account activity and administrative actions according to the viewer's audit permissions.

Users must not be able to alter or delete their own audit history.

## 7. Account Status and Access Level

The system must distinguish:

- Account status.
- Registration status.
- Access level.
- Role.
- Appointment.
- Organizational membership or participation status.

These values must not be treated as interchangeable.

### 7.1 ACTIVE + LIMITED

An account may be `ACTIVE` while its access level is `LIMITED`.

This means:

- The account may authenticate if all account eligibility conditions are satisfied.
- The user may view their own permitted basic profile.
- The user may update only the approved LIMITED fields.
- The user must not access operational modules or administrative functions.

The confirmed LIMITED profile update allowlist is:

1. Date of Birth.
2. Gender.
3. Marital Status.
4. Employment Status.

The backend must enforce the same allowlist as the user interface.

LIMITED access does not permit editing other profile fields through ordinary profile-update operations.

LIMITED access must never override `DISABLED` or `SUSPENDED` account status.

### 7.2 FULL Access

FULL is an access level, not a role.

FULL access does not automatically grant every system permission.

The user must still have the relevant role, appointment, organizational scope and resource permission.

### 7.3 DISABLED and SUSPENDED

A `DISABLED` or `SUSPENDED` account must not obtain normal login or operational access.

Password Reset, email change or identity correction must not automatically reactivate such an account.

Reactivation requires a separate authorized process.

## 8. Profile Management

Profile updates must preserve the user's primary `user_id`.

Profile management must distinguish:

- Ordinary profile changes.
- Restricted profile changes.
- Authentication identity changes.
- National ID correction.
- Administrative corrections.
- Registration-stage profile completion.

Changes must follow the applicable account state, access level and authorization.

### 8.1 LIMITED Profile Updates

Only the four confirmed fields are permitted:

- Date of Birth.
- Gender.
- Marital Status.
- Employment Status.

All other ordinary profile updates must be rejected for LIMITED accounts.

Both frontend and backend must enforce the restriction.

### 8.2 FULL Profile Updates

FULL users may update profile fields permitted by the approved profile specification.

Fields that represent authentication identities or protected identity information must follow their separate verification and correction workflows.

A profile update must not silently modify:

- User ID.
- Account status.
- Access level.
- Role.
- Country assignment.
- Appointment.
- Organizational membership.
- Registration approval status.

## 9. Role and Access Administration

Role assignment and access-level administration are separate operations.

The interface must:

- Display current assignments.
- Display assignment scope.
- Display relevant assignment history.
- Permit changes only to authorized actors.
- Enforce separation of duties where required.
- Record the actor, reason, timestamp and resulting assignment.
- Prevent unauthorized self-escalation.
- Prevent assignment outside the actor's authority.

SUPER_ADMIN is global.

Country ADMIN is restricted to its authorized country scope.

Ahbab access follows the approved relationship and organizational rules.

A user must not receive FULL access merely because an administrator assigns a role.

The detailed role and permission matrix remains governed by `UAC-MATRIX.md`.

## 10. Account Status Administration

Account status actions must be separate from profile editing and credential recovery.

Any supported status action must:

- Validate the actor's authority.
- Validate the target account.
- Validate applicable restrictions.
- Require a reason where specified.
- Preserve previous and resulting states.
- Terminate or revoke sessions and tokens when required.
- Trigger required notifications.
- Record an audit event.
- Prevent automatic reactivation.

### 10.1 Disable

When an account is disabled:

- Normal login must be blocked.
- Active sessions and relevant tokens must be terminated or revoked.
- User data and required history must be preserved.
- The user must receive the required notification.
- The action and reason must be auditable.
- Appeal and review must follow the approved process.
- No OTP or password reset may automatically reactivate the account.

### 10.2 Suspend

SUSPENDED is a distinct account status.

Its restrictions, authority, duration and review process must follow the approved account lifecycle policy.

It must not be silently treated as an ordinary archive or profile state.

### 10.3 Reactivate

Reactivation requires an authorized process.

It must not:

- Delete the original disablement or suspension history.
- Automatically restore terminated roles.
- Automatically restore expired appointments.
- Automatically restore terminated organizational participation.
- Bypass required credential security steps.

The user must receive the required notification.


## 11. Archive and Restore

The current User Management interface contains Archive and Restore actions.

Archive and Restore are record-management operations. They must remain distinct from account status transitions such as `DISABLED`, `SUSPENDED` and `REACTIVATED`.

Archive must not automatically mean `DISABLED` or `SUSPENDED`.

Restore must not automatically mean account reactivation.

### 11.1 Archive Behaviour and Scope

Before Archive is used as a canonical operation, its exact behaviour and scope must be explicitly defined.

The specification and implementation must determine:

1. Which record or records are affected by Archive:
   - User account record.
   - User profile record.
   - Administrative listing or visibility.
   - Related country or organizational assignments.
   - Other related records, if applicable.
2. Whether Archive changes account eligibility or login availability.
3. Whether active sessions, refresh tokens and other authentication tokens must be revoked.
4. Whether existing roles and access assignments remain valid, are suspended, or require separate handling.
5. Whether country assignments, organizational appointments and participation records remain active.
6. Whether the archived record remains visible to authorized Admins and in which views.
7. Whether the archived record can be searched, reviewed or retrieved.
8. Whether Archive requires a reason or justification.
9. Which Admin roles and authorization scopes may perform Archive.
10. Whether additional approval is required for specified cases.

Archive must not silently terminate, suspend or delete organizational relationships.

### 11.2 Restore Behaviour and Scope

Before Restore is used as a canonical operation, its exact behaviour and scope must be explicitly defined.

The specification and implementation must determine:

1. Which archived record or records are restored.
2. Whether Restore changes only record visibility or also changes another record state.
3. Whether login eligibility is affected.
4. Whether new authentication sessions may be established after Restore.
5. Whether previously revoked sessions or tokens remain invalid.
6. Whether roles and access assignments remain unchanged or require a separate review.
7. Whether country assignments, appointments and organizational participation remain unchanged or require separate review.
8. Whether Restore requires a reason or justification.
9. Which Admin roles and authorization scopes may perform Restore.
10. Whether additional approval is required for specified cases.

Restore must not automatically:

- Change `DISABLED` to `ACTIVE`.
- Change `SUSPENDED` to `ACTIVE`.
- Reactivate an account.
- Restore revoked sessions or tokens.
- Reinstate expired or terminated appointments.
- Reinstate terminated organizational participation.
- Restore roles or access assignments that were separately revoked.
- Bypass registration, identity verification or credential requirements.

### 11.3 Audit, History and Notifications

Archive and Restore actions must be auditable if these operations are retained.

The audit requirements must define:

- Actor and target user.
- Operation performed.
- Previous and resulting record state, where applicable.
- Reason or justification, where required.
- Timestamp.
- Authorization scope used.
- Related approval or review reference, where applicable.

The notification requirements must define:

- Whether the affected user must be notified.
- Which Admins or organizational authorities must be notified.
- The appropriate notification channel and content.
- Whether notification delivery failure affects operation completion.

Historical account, identity, assignment and audit records must remain traceable.

Archiving a record must not be treated as permission to physically delete its historical records.

### 11.4 Lifecycle and Authorization Safeguards

Archive and Restore must not bypass the approved workflows for:

- Disable.
- Suspend.
- Reactivate.
- Role and access assignment.
- Organizational appointment and participation management.
- Registration approval and identity verification.

A Restore operation must not override an existing `DISABLED` or `SUSPENDED` restriction.

An archived record may only regain the operational eligibility explicitly permitted by the approved Archive/Restore policy and all applicable account, authentication and authorization checks.

The backend must enforce these restrictions independently of frontend visibility or button availability.

### 11.5 Pending Specification and Implementation

The exact Archive/Restore state mapping and operational behaviour remain unresolved.

Until the required behaviour, authorization, session handling, relationship handling, audit and notification requirements are approved:

- Archive and Restore must not be treated as canonical account lifecycle transitions.
- Developers must not invent state mappings.
- Existing UI actions must not be assumed to be safe or complete merely because they are present.
- Any existing implementation must be reviewed for unintended effects on account eligibility, sessions, roles and organizational participation.

Related specifications:

- `ACCOUNT_LIFECYCLE_SPEC_V2.md` — Section 10.
- `UAC-MATRIX.md` — authorization requirements.
- `AUDIT-NOTIFICATION-SPEC-V2.md` — audit and notification requirements.
- `MASTER_DECISION_REGISTER.md` — approved decisions.



## 12. Registration and User Management Relationship

Registration Management and User Management must remain linked without becoming duplicate sources of truth.

Rules:

1. A registration may exist before a user account is provisioned.
2. An approved registration may become associated with a user account according to its registration method.
3. One individual must not receive duplicate user accounts through repeated registration review.
4. User Management must show the authoritative account status.
5. Registration Management must show the authoritative registration status.
6. Changes to one lifecycle must not silently overwrite the other.
7. Historical registration records must remain traceable after account provisioning.

For Method B, an approved and activated account may initially be `ACTIVE + LIMITED`.

Subsequent role and access review must occur separately.

## 13. Account Recovery

The following processes must remain separate:

- Password Reset.
- Admin-Assisted Account Recovery.
- Registration Recovery.
- Account Reactivation.

Admin-assisted recovery must not allow an administrator to see or choose the user's permanent password.

Credential recovery must not automatically:

- Approve a registration.
- Change account status.
- Assign a role.
- Grant FULL access.
- Restore organizational membership.

The recovery process must follow `AUTH.md` and the approved recovery specification.

## 14. Account Activity and Audit History

Relevant activity must be recorded and displayed according to permission.

Examples include:

- Profile changes.
- Identity changes.
- Role assignment and removal.
- Country assignment changes.
- Access-level changes.
- Account disablement.
- Suspension.
- Reactivation.
- Archive or Restore, if retained as separate operations.
- Registration linkage changes.
- Password and account recovery events.
- Session termination.
- Administrative review decisions.

Audit records should identify:

- Actor.
- Target user.
- Action.
- Previous state, where applicable.
- New state, where applicable.
- Reason, where required.
- Timestamp.
- Related registration or assignment reference, where applicable.

Audit records must not expose plaintext credentials or unnecessary sensitive identity values.

## 15. Error and Empty States

The interface must distinguish:

- No matching users.
- No users within authorized scope.
- Loading.
- Data retrieval failure.
- Unauthorized access.
- Record unavailable.
- Action rejected by backend validation.

A retrieval failure must not be presented as zero users.

A failed action must not be displayed as successful.

The interface must provide a safe retry path where appropriate.

## 16. Security Requirements

The implementation must enforce:

- Backend authorization for list, detail and action endpoints.
- Country and appointment scope.
- User ownership for self-service profile operations.
- LIMITED field restrictions.
- Protection of authentication secrets.
- Protection of identity information.
- Separation of role and access-level administration.
- Prevention of unauthorized privilege escalation.
- Session and token revocation when required.
- Audit integrity.
- Safe concurrent administrative updates.

Frontend visibility is not a substitute for backend authorization.

## 17. Acceptance Criteria

User Management is acceptable when:

1. Authorized administrators can view users within their scope.
2. Search, filters and pagination work without bypassing authorization.
3. User records are not duplicated by registration or role joins.
4. Account status and registration status are displayed separately.
5. Access level and role are displayed separately.
6. LIMITED users can update only the four approved fields.
7. Backend authorization matches frontend restrictions.
8. Sensitive identity and authentication data remain protected.
9. Role and access changes follow UAC rules.
10. Disable, Suspend and Reactivate follow the approved lifecycle.
11. Archive and Restore do not bypass canonical account lifecycle controls.
12. Registration records remain linked to their provisioned user accounts.
13. Account recovery does not automatically reactivate accounts.
14. Relevant administrative actions are auditable.
15. Retrieval failures are not represented as empty results.
16. User Management and Registration Management remain consistent.

## 18. Open Dependencies

The following require alignment with existing decisions and specifications:

- Exact Country ADMIN User Management permissions.
- Registration Officer access restrictions.
- Role assignment and access-level approval rules.
- Canonical relationship between Archive/Restore and account statuses.
- SUSPENDED duration and review policy.
- Profile-field permissions for FULL accounts.
- Admin-assisted recovery and reactivation workflow details.
- Audit visibility by administrative scope.

Unresolved matters must remain open in the Open Decisions Register.

No implementation assumption may silently resolve them.

---

**Document Status:** DRAFT — FOR POLICY AND WORKFLOW ALIGNMENT
