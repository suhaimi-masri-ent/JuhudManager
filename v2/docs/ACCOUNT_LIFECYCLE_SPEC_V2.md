
# JUHUDMANAGER V2 — ACCOUNT LIFECYCLE SPECIFICATION

| Attribute | Details |
|---|---|
| Document ID | JMV2-ACL-001 |
| Version | 1.0 — Working Draft |
| Status | POLICY CONSOLIDATION — Pending Review |
| Scope | Account Lifecycle, Status, Activation, Suspension, Recovery and Reactivation |
| Repository Path | `v2/docs/ACCOUNT_LIFECYCLE_SPEC_V2.md` |

---

## 1. Purpose

This document defines the lifecycle of a JuhudManager V2 user account from account creation through activation, normal operation, restriction, suspension, disabling, recovery and reactivation.

It establishes consistent rules across:

- Registration
- Authentication
- User Management
- Authorization and UAC
- Account recovery
- Audit and notifications
- Session and credential security

This document defines intended system behaviour. It does not confirm that every requirement has been implemented.

## 2. Core Principles

1. One individual must have one primary `user_id`.
2. Registration status, account status, access level and role are separate concepts.
3. Identity verification does not automatically grant operational access.
4. Registration approval does not automatically grant an administrative role.
5. Account activation does not automatically grant FULL access.
6. LIMITED is an access level, not a role.
7. Account status restrictions take precedence over access level.
8. Backend authorization is mandatory; frontend restrictions alone are insufficient.
9. Password recovery and account reactivation are separate processes.
10. No account may be automatically reactivated following expiry, recovery, appeal or identity verification.
11. Sensitive lifecycle actions must be audited.
12. Existing account and identity history must be preserved.

## 3. Independent Account Dimensions

The system must maintain these dimensions independently.

| Dimension | Purpose | Examples |
|---|---|---|
| Registration Status | Records registration progress and outcome | AWAITING_EMAIL_VERIFICATION, UNDER_REVIEW, APPROVED, REJECTED |
| Account Status | Determines whether the account may authenticate normally | ACTIVE, DISABLED, SUSPENDED |
| Access Level | Determines the permitted level of system access | PUBLIC, LIMITED, FULL |
| Role | Defines assigned system responsibilities | SUPER_ADMIN, ADMIN, AHBAB |
| Appointment / Scope | Defines delegated authority and organizational scope | Country Admin scope, Registration Officer appointment |

Changing one dimension must not silently modify another dimension.

For example:

- Changing a role must not reactivate an account.
- Changing access level must not approve a registration.
- Password reset must not change account status.
- Registration expiry must not automatically release identity claims.
- Account activation must not automatically assign an administrative role.

## 4. Account Creation and Activation

### 4.1 Method A — Email Registration

Method A applies to applicants who have an accessible and verifiable email address.

The email registration and activation sequence must follow the approved Method A workflow.

The precise Method A account activation sequence remains subject to ODR-017.

Until ODR-017 is resolved, implementation must not assume that Method A follows the Method B activation process.

### 4.2 Method B — Registration Without Verified Email

The approved Method B sequence is:

1. Applicant submits the registration.
2. Authorized personnel perform identity verification.
3. Verification may be face-to-face or remote.
4. A Registration Officer may conduct verification only within an officially approved appointment scope.
5. Registration approval is performed by an Admin with the appropriate authority.
6. After approval, the system creates the user account.
7. The system provides a one-time activation code through an approved delivery or handover method.
8. The applicant uses the activation code.
9. The applicant establishes their own permanent password privately.
10. Admin personnel must never see or set the applicant's permanent password.
11. Successful activation starts the account as `ACTIVE` with access level `LIMITED`.
12. A subsequent authorized Admin review determines the appropriate role and access level.

The initial `ACTIVE + LIMITED` state does not grant operational or administrative access.

### 4.3 Activation Security

The activation process must:

- Validate the activation code on the backend.
- Prevent code reuse.
- Apply expiry and attempt limits.
- Prevent activation by an unauthorized person.
- Record activation events.
- Avoid storing activation codes in plaintext.
- Provide a controlled reissue process.

The exact activation-code expiry, reissue and recovery rules remain subject to ODR-019.

## 5. Account Status

### 5.1 ACTIVE

An account with status `ACTIVE` may authenticate normally, subject to:

- Valid credentials.
- Applicable access level.
- Assigned role and permissions.
- Organizational scope.
- Other authorization conditions.

`ACTIVE` does not imply `FULL`.

An `ACTIVE + LIMITED` account remains restricted.

### 5.2 DISABLED

A DISABLED account must not authenticate through normal login.

Requirements:

- Block normal login.
- Reject protected API requests.
- Revoke active sessions and refresh tokens.
- Prevent existing tokens from continuing to authorize protected operations.
- Record the responsible actor and reason.
- Notify the affected user through an available approved channel.
- Preserve account, registration and identity history.
- Support an authorized review or appeal process.

A DISABLED account must not become ACTIVE automatically.

### 5.3 SUSPENDED

A SUSPENDED account must not authenticate through normal login.

Requirements:

- Block normal login and protected API access.
- Revoke active sessions and tokens.
- Record the suspension reason and responsible actor.
- Record the suspension timestamp.
- Record any review date or conditions where applicable.
- Notify the affected user where appropriate.
- Preserve relevant evidence and audit history.

A SUSPENDED account must not become ACTIVE automatically when a review date passes.

### 5.4 Status Precedence

The backend must enforce account status before applying role or access-level permissions.

| Account Status | Access Level | Normal Login |
|---|---|---|
| ACTIVE | LIMITED | Allowed, subject to LIMITED restrictions |
| ACTIVE | FULL | Allowed, subject to role and scope |
| DISABLED | LIMITED | Denied |
| DISABLED | FULL | Denied |
| SUSPENDED | LIMITED | Denied |
| SUSPENDED | FULL | Denied |

No role or access level can override DISABLED or SUSPENDED.

## 6. LIMITED Account Behaviour

### 6.1 Permitted Access

An eligible `ACTIVE + LIMITED` user may:

- View their own account status.
- View their own permitted profile information.
- View relevant notifications.
- Update only the following profile fields:
  - Date of Birth
  - Gender
  - Marital Status
  - Employment Status

### 6.2 Restricted Access

A LIMITED user must not:

- Access operational modules.
- Access administrative functions.
- View another user's private information.
- Assign or modify roles.
- Modify access levels.
- Perform actions outside their own permitted profile.

### 6.3 UNDER_REVIEW + ACTIVE + LIMITED

A user with registration status `UNDER_REVIEW`, account status `ACTIVE` and access level `LIMITED` may update only the four approved profile fields.

The backend must independently validate:

- Account status is ACTIVE.
- Access level is LIMITED.
- Registration status permits this exception.
- The requested fields are within the approved allowlist.
- The user is updating their own profile.

Frontend controls must match backend authorization.

This exception must not grant access to other modules or administrative operations.

### 6.4 Disabled or Suspended Users

A DISABLED or SUSPENDED user must not use LIMITED access as a login bypass.

A separate secure status-check or appeal route may be provided, subject to an approved design.

## 7. Role and Access Assignment

Role assignment and access-level assignment are separate administrative decisions.

Requirements:

1. Account activation must not automatically assign SUPER_ADMIN or ADMIN.
2. Role assignment requires an authorized Admin.
3. The actor must have authority within the relevant organizational scope.
4. Country ADMIN authority must be limited to the approved country scope.
5. SUPER_ADMIN authority follows the approved global scope.
6. Registration Officer appointment does not automatically grant general User Management authority.
7. Role and access changes must be audited.
8. The system must prevent unauthorized self-escalation.
9. Role removal must not automatically change account status.
10. Role assignment must not override account restrictions.

The automatic assignment of AHBAB following registration approval remains subject to the applicable open decision and must not be assumed.

## 8. Account Disablement and Suspension Workflow

Every disablement or suspension action must:

1. Authenticate the acting administrator.
2. Validate the administrator's authority and scope.
3. Validate the target account and current state.
4. Require an appropriate reason.
5. Apply the approved state transition.
6. Revoke active sessions and tokens.
7. Record the audit event.
8. Send the appropriate notification.
9. Preserve relevant account and identity history.
10. Provide an appropriate review or appeal route.

The operation must be atomic or safely recoverable.

A partial failure must not leave the account apparently disabled while old sessions remain authorized.

## 9. Reactivation

Reactivation is a separate authorized workflow.

Requirements:

- The account must be reviewed by an authorized Admin.
- The decision must comply with the applicable authority and scope.
- The reason for reactivation must be recorded.
- The previous account status must be preserved in history.
- The reactivation actor and timestamp must be recorded.
- Relevant notifications must be sent.
- Existing revoked sessions and tokens must not be restored.
- The user must authenticate again.
- The resulting access level and role must be checked independently.

The following do not automatically reactivate an account:

- Password Reset.
- OTP verification.
- Email change.
- Identity verification.
- Registration approval.
- Appeal submission.
- Passage of time.
- Expiry of a suspension review date.

Appeal approval does not itself reactivate the account unless the authorized decision explicitly includes reactivation.

No automatic reactivation is permitted.


## 10. Archive and Restore

Archive and Restore are record-management operations and must remain distinct from account lifecycle transitions.

They must not be treated as aliases for:

- `DISABLED`
- `SUSPENDED`
- `REACTIVATED`

The exact mapping between existing Archive/Restore UI actions and canonical account lifecycle states has not been approved.

### 10.1 Core Principles

Until the Archive/Restore policy is approved:

- Do not treat Archive as an alias for `DISABLED`.
- Do not treat Archive as an alias for `SUSPENDED`.
- Do not treat Restore as an alias for `REACTIVATED`.
- Do not allow Restore to bypass an existing account restriction.
- Do not physically delete account, identity, assignment or audit history merely because a record is archived.
- Do not automatically restore roles, appointments or organizational participation.

Archive and Restore must not replace or bypass the authorized Disable, Suspend or Reactivate workflows.

### 10.2 Account Eligibility and Authentication

The approved Archive/Restore policy must explicitly define whether Archive affects:

- Account eligibility.
- Login availability.
- Active sessions.
- Refresh tokens.
- Other authentication tokens.
- Access to protected resources.

The policy must also define the effect of Restore on these elements.

Until that policy is approved:

1. Archive must not be assumed to block login.
2. Archive must not be assumed to revoke sessions or tokens.
3. Restore must not be assumed to permit login.
4. Restore must not restore previously revoked sessions or tokens.
5. All authentication requests must continue to enforce the user's actual account status and eligibility.

An archived record with an account status of `DISABLED` or `SUSPENDED` must remain subject to the applicable restriction.

Restore must not change the account status unless a separate, explicitly authorized lifecycle transition is performed.

### 10.3 Roles, Access and Organizational Relationships

Archive and Restore must not silently change:

- Role assignments.
- Access levels.
- Country assignments.
- Organizational appointments.
- Membership records.
- Organizational participation.
- Historical assignment records.

The approved policy must define whether these records remain active, become restricted, or require separate administrative action.

Restore must not automatically reinstate any role, appointment, membership or participation that has expired, been terminated or been revoked.

Any required reinstatement must follow its own authorization and approval process.

### 10.4 Authority, Reasons and Audit

The Archive/Restore policy must define:

- Which Admin roles may perform Archive.
- Which Admin roles may perform Restore.
- Applicable country and organizational authorization scopes.
- Whether additional approval is required.
- Mandatory reasons or justifications.
- Required audit events.
- Required user and Admin notifications.
- Historical record retention and retrieval requirements.

Every retained Archive or Restore operation must be traceable to its actor, target, timestamp and relevant state change.

Audit records must not be physically deleted merely because the associated user record is archived.

### 10.5 Restore Safeguards

Restore is not account reactivation.

Restore must not:

- Change `DISABLED` to `ACTIVE`.
- Change `SUSPENDED` to `ACTIVE`.
- Reverse a Disable or Suspend decision.
- Restore revoked authentication sessions or tokens.
- Reinstate revoked roles or access assignments.
- Reinstate terminated organizational participation.
- Bypass required credential or identity verification.
- Bypass the approved Reactivation workflow.

If the account remains `DISABLED` or `SUSPENDED` after Restore, the account must remain subject to that status.

### 10.6 Pending Resolution and Cross-Document Alignment

The exact Archive/Restore mapping remains unresolved.

No implementation assumption may be treated as an approved business rule.

Before Archive and Restore become canonical operations, the following documents must be reconciled:

- `USER_MANAGEMENT_SPEC_V2.md` — Section 11.
- `UAC-MATRIX.md` — authorization boundaries.
- `AUDIT-NOTIFICATION-SPEC-V2.md` — audit and notification events.
- `MASTER_DECISION_REGISTER.md` — approved policy decisions.

The implementation must be reviewed against the approved policy, including existing UI actions, backend state changes, session and token handling, role assignments and organizational relationships.

Until resolution, Archive and Restore must not bypass or weaken the established account lifecycle controls.


## 11. Password and Account Recovery

### 11.1 Password Reset

Password Reset / Forgot Password is a required feature but is currently documented as NOT IMPLEMENTED.

The intended email-based reset baseline includes:

- Six-digit OTP.
- Five-minute validity.
- Maximum five verification attempts.
- Sixty-second resend cooldown.
- Minimum password length of twelve characters.

A successful password reset must not:

- Change DISABLED to ACTIVE.
- Change SUSPENDED to ACTIVE.
- Change registration status.
- Assign a role.
- Grant FULL access.

### 11.2 Admin-Assisted Recovery

Admin-assisted account recovery for users without a verified email remains an unresolved workflow under ODR-016.

It must not be treated as an existing implemented feature.

Any future process must include identity verification, authority checks, audit records and protection against unauthorized credential replacement.

### 11.3 Recovery and Reactivation Separation

Credential recovery restores the ability to establish or replace credentials.

Account reactivation restores account eligibility.

These are separate decisions and must use separate authorization controls.

## 12. Session and Token Lifecycle

The approved session baseline is:

- Idle timeout: 30 minutes.
- Maximum session lifetime: 12 hours.

Requirements:

1. Login creates a session only after authentication and account eligibility checks.
2. Protected API requests validate the session and current account status.
3. Logout invalidates the relevant session.
4. Password or credential security events must follow the approved session invalidation policy.
5. DISABLED and SUSPENDED actions revoke active sessions and refresh tokens.
6. Expired or revoked tokens must not authorize protected requests.
7. Reactivation must not restore previously revoked sessions.
8. Session and token security events must be auditable.

Backend checks must not rely exclusively on token expiry when an account has been disabled or suspended.

## 13. Registration Expiry and Account Lifecycle

Registration expiry and account lifecycle are separate.

Requirements:

- An expired draft must not automatically create an account.
- Registration expiry must not automatically disable an existing valid account.
- Registration expiry must not automatically release National ID or WhatsApp claims.
- Identity claims must follow their own controlled release and investigation process.
- Registration history must be retained according to the approved retention policy.
- Cleanup must not remove audit records required for accountability.

Draft expiry and retention controls are governed by the Registration Lifecycle specification and ODR-015.

## 14. Audit Requirements

The system must audit, at minimum:

- Account creation.
- Account activation.
- Activation-code issuance and use.
- Password establishment event, without recording the password.
- Account status changes.
- Access-level changes.
- Role assignment and removal.
- Suspension and disablement.
- Reactivation.
- Password recovery.
- Session revocation.
- Archive and Restore actions, if retained.
- Appeal and review decisions.

Audit records should contain:

- Target user ID.
- Acting user ID or system actor.
- Action.
- Previous state.
- New state.
- Reason or decision reference, where applicable.
- Timestamp.
- Relevant correlation or request identifier.

Passwords, OTP values, activation codes and unnecessary sensitive identity data must never be written to audit logs.

Audit history must not be silently overwritten or deleted.

## 15. Notification Requirements

Relevant lifecycle events should generate appropriate notifications.

Examples:

| Event | Intended Recipient |
|---|---|
| Account created | Applicant |
| Account activated | User |
| Account disabled | Affected user |
| Account suspended | Affected user |
| Account reactivated | Affected user |
| Role or access changed | Affected user, where appropriate |
| Recovery completed | User |
| Appeal decision | Affected user |

Notification delivery failure must not silently reverse a valid account state transition.

Notification content must not expose passwords, OTP values, activation codes or internal investigation notes.

Available notification channels depend on the user's verified contact identities.

A Method B user without email or phone must not be blocked from owning an account solely because no electronic notification channel exists.

## 16. Status Naming and Migration Reconciliation

The specifications and existing implementation have previously used both:

- `UNDER_REVIEW`
- `PENDING_REVIEW`

These values must not be treated as interchangeable without verification.

Before implementation:

1. Inventory database status values and constraints.
2. Inventory backend transition logic.
3. Inventory frontend filters and status labels.
4. Inventory tests and fixtures.
5. Identify existing production records using either value.
6. Define a safe compatibility or migration plan.
7. Update the relevant documentation consistently.

No database migration or status rename is authorized by this specification alone.

## 17. Error Handling and Integrity

The system must handle:

- Invalid state transitions.
- Unauthorized administrative actions.
- Concurrent status changes.
- Repeated requests.
- Expired credentials.
- Revoked sessions.
- Notification delivery failure.
- Audit persistence failure.
- Partial external-service failure.

The backend must reject invalid transitions rather than silently forcing a new state.

Security-sensitive state changes must be transactionally safe or have a defined recovery mechanism.

A failed database read must not be presented as an empty account or successful state transition.

## 18. Acceptance Criteria

The implementation is acceptable only when tests demonstrate:

1. Registration and account status remain independent.
2. Method B follows the approved activation sequence.
3. Method B activation starts as ACTIVE + LIMITED.
4. Role assignment is separate from activation.
5. ACTIVE + LIMITED cannot access operational or administrative modules.
6. UNDER_REVIEW + ACTIVE + LIMITED can update only the four approved profile fields.
7. DISABLED accounts cannot log in.
8. SUSPENDED accounts cannot log in.
9. DISABLED and SUSPENDED sessions and tokens are revoked.
10. Password Reset does not reactivate an account.
11. OTP verification does not reactivate an account.
12. Email change does not reactivate an account.
13. Reactivation requires an authorized and audited decision.
14. Reactivation does not restore revoked sessions.
15. Archive and Restore cannot bypass account restrictions.
16. Registration expiry does not automatically release identity claims.
17. Unauthorized users cannot change account status, role or access level.
18. Country Admin actions remain within approved country scope.
19. Audit records preserve lifecycle transitions.
20. Notification failure does not silently corrupt account state.
21. Frontend and backend eligibility rules are consistent.
22. Status naming is consistent with the verified database and API implementation.

## 19. Related Documents and Issues

This specification must be reconciled with:

- `AUTH.md`
- `UAC-MATRIX.md`
- `MASTER_DECISION_REGISTER.md`
- `OPEN_DECISIONS_REGISTER.md`
- `REGISTRATION_MANAGEMENT_SPEC_V2.md`
- `USER_MANAGEMENT_SPEC_V2.md`
- `JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md`
- `ISSUE-11-REGISTRATION-LIFECYCLE.md`
- `DASHBOARD-NAVIGATION-SPEC-V2.md`

Related GitHub issues:

- Issue #11 — Duplicate and abandoned registrations only.
- Issue #12 — Pending registration visibility in Registration Management.
- Issue #13 — LIMITED profile update backend enforcement.

These issues remain separate and must not be expanded into a single omnibus implementation issue.

## 20. Open Dependencies

The following remain unresolved or require reconciliation:

| Reference | Subject |
|---|---|
| ODR-010 | Remaining reactivation and rejoining edge cases |
| ODR-016 | Admin-assisted recovery without verified email |
| ODR-017 | Method A account activation sequence |
| ODR-018 | Method B login identifier and authentication |
| ODR-019 | Method B activation-code security |
| ODR-015 | Retention and cleanup periods |
| Existing UI/spec conflict | Archive and Restore mapping |
| Implementation reconciliation | UNDER_REVIEW versus PENDING_REVIEW |

No unresolved item may be silently treated as an approved rule.

---

**End of Specification**
