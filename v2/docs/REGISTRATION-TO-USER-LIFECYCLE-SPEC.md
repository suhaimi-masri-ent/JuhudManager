# JUHUDMANAGER V2 — REGISTRATION-TO-USER LIFECYCLE SPECIFICATION

| Attribute | Details |
|---|---|
| Document ID | JMV2-RUL-001 |
| Version | 1.1 — Consolidated Working Baseline |
| Status | POLICY AND WORKFLOW BASELINE — IMPLEMENTATION REQUIRES VERIFICATION |
| Scope | Registration Management, User Management and Account Lifecycle |
| Repository Path | `v2/docs/REGISTRATION-TO-USER-LIFECYCLE-SPEC.md` |
| Last Updated | 1 December 2026 |

---

## 1. Purpose

This specification defines the coordinated lifecycle of an individual from initial registration through identity verification, registration review, account creation, activation, user management and subsequent account lifecycle actions.

It consolidates the requirements previously maintained in:

- `REGISTRATION_MANAGEMENT_SPEC_V2.md`
- `USER_MANAGEMENT_SPEC_V2.md`
- `ACCOUNT_LIFECYCLE_SPEC_V2.md`

It also incorporates the approved policy decisions recorded in `MASTER_DECISION_REGISTER.md` and the unresolved matters maintained in `OPEN_DECISIONS_REGISTER.md`.

The objectives are to:

1. Maintain a consistent registration-to-account lifecycle.
2. Prevent duplicate user accounts and conflicting identity claims.
3. Separate registration records from provisioned user accounts.
4. Separate identity verification, registration approval, account activation and role assignment.
5. Enforce account status and access restrictions consistently across frontend and backend.
6. Preserve registration, identity, account and administrative history.
7. Provide a consistent administrative workflow within the actor's authorized scope.
8. Establish testable acceptance criteria for implementation and QA.

This document defines intended system behaviour. It does not prove that a feature has been implemented.

---

## 2. Scope and Document Authority

### 2.1 Scope

This specification covers:

- Registration Management.
- Registration Method A and Method B.
- Identity verification.
- Registration review and approval.
- Applicant status tracking.
- Account creation and activation.
- User Management.
- Account status and access level.
- Role and access assignment workflow.
- Profile update restrictions.
- Account disablement and suspension.
- Reactivation and appeal.
- Archive and Restore.
- Account recovery.
- Session and token lifecycle.
- Registration expiry and identity integrity.
- Audit and notification integration.
- Functional, security and workflow acceptance criteria.

### 2.2 Related Document Responsibilities

| Document | Authority |
|---|---|
| `MASTER-DECISION-REGISTER.md` | Approved and provisional policy decisions |
| `OPEN-DECISIONS-REGISTER.md` | Unresolved policy decisions |
| `AUTH.md` | Authentication, registration credentials, OTP, login and credential security |
| `UAC-MATRIX.md` | Roles, access levels, permissions, administrative scope and authorization |
| This document | Coordinated registration-to-user lifecycle |
| `JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md` | Profile, address, contact and identity maintenance |
| `AUDIT-NOTIFICATION-SPEC.md` | System-wide audit and notification controls |
| `DASHBOARD-NAVIGATION-SPEC.md` | Dashboard and navigation behaviour |
| `ISSUE-011-REGISTRATION-LIFECYCLE.md` | Issue #11 implementation scope |

Where detailed authentication or authorization rules are involved, the respective AUTH and UAC documents remain authoritative.

Where an approved policy decision conflicts with an older specification, the conflict must be recorded and reconciled. It must not be silently resolved by implementation.

### 2.3 Implementation Status Principle

This document describes requirements, not verified implementation.

Every implementation statement must be classified as one of:

- Implemented and verified.
- Implemented but not yet verified.
- Partially implemented.
- Not implemented.
- Requires investigation.
- Blocked by an unresolved decision.

A successful build does not prove that every workflow or acceptance criterion is satisfied.

---

## 3. Core Principles

1. Each individual must have one primary `user_id`.
2. Registration records and user accounts are separate entities.
3. One registration must not create duplicate user accounts.
4. Registration status, identity-verification status, account status, access level, role and appointment are independent dimensions.
5. Identity verification does not automatically approve registration.
6. Registration approval does not automatically grant FULL access.
7. Account activation does not automatically grant an administrative role.
8. Account activation and role assignment are separate processes.
9. Frontend restrictions must always be enforced by the backend.
10. Administrative actions must respect the actor's authorization and organizational scope.
11. Historical registration, identity and account records must not be silently deleted.
12. Sensitive identity evidence must only be accessible for an authorized purpose.
13. A failed data retrieval must never be represented as a successful empty result or zero count.
14. Repeated requests must not create duplicate records or repeat sensitive state transitions.
15. A documented requirement does not constitute proof of implementation.

---

## 4. Registration Management

### 4.1 Purpose

Registration Management provides authorized administrators with a centralized interface to review, verify, approve, reject and track registration records.

It must support both Method A and Method B.

Registration Management handles applicant registration records. User Management handles provisioned user accounts.

A registration record must remain identifiable and discoverable after its corresponding user account has been created.

### 4.2 Administrative Scope

Access must be restricted according to the applicable authorization and appointment.

| Actor | Intended Scope |
|---|---|
| SUPER_ADMIN | Global scope, subject to UAC |
| Country ADMIN | Authorized country scope |
| Appointed Registration Officer | Explicitly appointed verification scope |
| Ordinary user | No administrative registration-management access |

A Registration Officer appointment is a scoped verification responsibility.

It must not automatically grant general User Management, role assignment or account-administration permissions.

All listing, detail, search, filtering and action endpoints must enforce authorization on the backend.

Frontend filtering alone is insufficient.

### 4.3 Registration Listing

The listing should provide, where applicable:

- Registration reference.
- Applicant name.
- Registration method.
- Registration status.
- Identity-verification status.
- Country or authorized scope.
- Submission date.
- Last-updated date.
- Required follow-up action.
- Related user account reference, if provisioned.

The listing must distinguish registration records from provisioned user accounts.

A registration must not disappear from Registration Management merely because account provisioning has occurred.

### 4.4 Search and Filtering

Authorized administrators should be able to search and filter by:

- Registration reference.
- Applicant name.
- Registration method.
- Registration status.
- Identity-verification status.
- Country or authorized scope.
- Submission date.
- Last-updated date.
- Required action.
- Provisioning status.

Search and filtering must preserve authorization scope.

Pagination must not cause eligible records to become inaccessible.

Database joins must not create duplicate registration rows.

### 4.5 Dashboard Counter Integration

The Admin Dashboard should provide three registration indicators:

- Pending.
- Require Attention.
- Awaiting Identity Verification.

Counter rules:

1. The three categories may overlap.
2. They are not mutually exclusive.
3. They must not be added together as if they represent separate populations.
4. Each counter must open Registration Management with the relevant filter applied.
5. Counter results must respect the viewer's authorization scope.
6. SUPER_ADMIN may view global counts within authorized system scope.
7. Country ADMIN may view only the applicable country scope.
8. An appointed Registration Officer may view only the appointment scope.
9. Counts must be retrieved from actual database records.
10. Dummy or hardcoded counts are not acceptable.
11. A database or API retrieval failure must display an error state, not zero.
12. Counter values must update when relevant registration states change.

The exact category membership and calculation rules remain subject to ODR-021.

Applicant-facing status tracking is separate from these administrative dashboard counters.

### 4.6 Registration Detail View

An authorized administrator should be able to inspect:

- Registration reference and method.
- Applicant information permitted by authorization.
- Registration status and status history.
- Identity-verification status.
- Evidence references and permitted evidence details.
- Verification officer and appointment scope, where applicable.
- Review and approval history.
- Outstanding requirements.
- Required applicant actions.
- Related user account, if provisioned.
- Relevant audit references.
- Relevant notification history.

Sensitive identity documents and evidence must not be exposed beyond the authorized purpose.

Internal administrative notes must not be exposed through applicant-facing status tracking.

### 4.7 Empty, Loading and Error States

Registration Management must distinguish the following states:

| State | Expected Behaviour |
|---|---|
| Loading | Display a clear loading state |
| No registrations | Display a genuine empty state |
| No matching filter results | Explain that no records match the selected filter |
| Unauthorized | Display an access-denied state |
| Data retrieval failure | Display an error state and allow a safe retry |
| Partial data failure | Identify unavailable information without presenting incomplete data as complete |
| Action failure | Preserve the existing state and display the failure |
| Successful action | Display the confirmed result from the backend |

A failed API request must not be interpreted as an empty registration list.

An unavailable counter must not be displayed as zero.

---

## 5. Registration Methods

### 5.1 Method A — Verifiable Email Registration

Method A supports self-registration by an applicant who has an accessible email address that can be verified.

Confirmed baseline:

1. Email is the verification channel for Method A.
2. WhatsApp or phone number is not mandatory.
3. An applicant must not be rejected merely because they do not have a phone or WhatsApp number.
4. National ID may be collected or verified later according to the approved workflow.
5. Email verification does not itself constitute final registration approval.
6. Registration approval and account activation are separate decisions.
7. The precise Method A account-activation sequence remains subject to ODR-017.

Until ODR-017 is resolved, implementation must not assume that Method A follows the Method B activation process.

### 5.2 Method B — Registration Without Verifiable Email

Method B supports applicants who do not have an email address that can be verified.

Confirmed baseline:

1. An applicant may have a phone or WhatsApp number, but it is not mandatory.
2. An applicant may have neither email nor phone.
3. The absence of an email or phone must not automatically exclude an applicant from Method B.
4. Verification may be conducted face-to-face or remotely.
5. Verification may be performed by a Country ADMIN or an officially appointed Registration Officer acting within the appointment scope.
6. Final registration approval remains an administrative decision by an Admin with the appropriate authority.

### 5.3 Method B Identity Verification

Identity verification may be conducted through:

- Face-to-face verification.
- Remote live video verification.
- Submitted video or other approved evidence.
- An alternative verification method approved by an authorized Admin.

Video evidence is not mandatory for every Method B applicant.

Where video evidence is considered necessary:

1. The verification officer records why video evidence is required.
2. The applicant is informed of its purpose.
3. The requirement is subject to approval by an Admin with the appropriate authority.
4. Live video and submitted video are both permitted options.
5. If the applicant cannot provide video evidence, an Admin may consider an alternative verification method.
6. Video evidence does not automatically approve a registration.
7. Final approval remains a manual administrative decision.

Evidence handling, retention, access, secure storage and deletion must follow the approved privacy and evidence-governance requirements.

Related unresolved matters include ODR-020 and ODR-015.

### 5.4 Method B Approval and Activation Sequence

The approved Method B direction is:

1. Applicant submits registration information.
2. Authorized personnel conduct identity verification.
3. Verification outcome and evidence references are recorded.
4. Admin reviews the registration.
5. Admin approves the registration.
6. System creates the user account.
7. Applicant receives a one-time activation code through an approved secure handover method.
8. Where no contact channel exists, the activation code may be handed over in person.
9. Applicant uses the activation code to establish their own permanent password privately.
10. Admin personnel must not see or set the applicant's permanent password.
11. Successful activation starts the account as `ACTIVE + LIMITED`.
12. Admin subsequently reviews and assigns the appropriate role and access level.

`ACTIVE + LIMITED` does not grant FULL operational or administrative access.

Activation-code expiry, reissue, attempt limits and detailed security controls remain subject to ODR-019.

### 5.5 Registration Status Tracking

Applicant-facing status tracking must be separate from normal account login.

The proposed mechanism uses:

- Registration Reference.
- Status Access Code.

The applicant should be able to view permitted information such as:

- Registration reference.
- Submission date.
- Current registration status.
- Last update.
- Required applicant action.
- Relevant instructions.

The portal must not disclose:

- Full National ID.
- Full identity documents.
- Private identity evidence.
- Internal administrative notes.
- Sensitive information about other applicants.
- Administrative investigation details.

Security requirements:

1. Status Access Codes must be stored using a secure hash.
2. Access attempts must be rate-limited.
3. Repeated invalid attempts must be controlled.
4. Access and relevant administrative actions must be audited.
5. Codes must support controlled revocation and regeneration.
6. A lost code must not be reissued solely on the basis of an unverified request.
7. Identity verification is required before an authorized officer reissues access credentials.

Applicants without email or phone access must have a safe way to retain their Registration Reference and Status Access Code, including an appropriate printed or physical handover option.

This design remains subject to ODR-022.

### 5.6 Registration Status and Account Provisioning

Registration status and account provisioning status must be separately represented.

The system must distinguish:

- Registration submitted.
- Email verification pending.
- Identity verification pending.
- Identity verification completed.
- Registration under review.
- Additional information requested.
- Registration approved.
- Registration rejected.
- Applicant withdrawn.
- Registration expired.
- Account created.
- Account activation pending.
- Account activated.

The exact database enum values and permitted transitions must be reconciled with the existing implementation before any migration.

---

## 6. Registration Review and Administrative Actions

### 6.1 Permitted Actions

Authorized administrators may perform actions permitted by their scope, including:

- Review registration.
- Record identity-verification results.
- Request additional information.
- Record a reason for further verification.
- Approve registration.
- Reject registration.
- Record applicant withdrawal.
- Manage duplicate registration cases.
- Manage abandoned registration cases.
- Record relevant decisions and supporting evidence references.

### 6.2 Action Validation

Every administrative action must validate:

1. Actor authentication.
2. Actor authorization.
3. Country or appointment scope.
4. Current registration state.
5. Permitted state transition.
6. Required evidence or reason.
7. Concurrency and idempotency conditions.
8. Audit persistence requirements.

A submitted request must not be displayed as an approved decision until the backend has successfully recorded the decision.

### 6.3 Duplicate and Abandoned Registrations

Issue #11 is specifically limited to duplicate and abandoned registrations.

Its supporting technical scope includes:

- Detecting duplicate or conflicting registration attempts.
- Identifying existing incomplete or abandoned registrations.
- Allowing applicants to resume an existing registration where appropriate.
- Preventing duplicate records caused by repeated submissions, retries or OTP requests.
- Applying appropriate expiry and retention safeguards to incomplete registrations and temporary identity reservations.
- Preserving required registration and audit history.
- Controlling the release of identity claims through an authorized process.

These controls are supporting measures for preventing and managing duplicate and abandoned registrations. They do not expand Issue #11 into a general Registration Management, User Management, UAC or Account Lifecycle issue.

The following remain separately tracked and cross-linked:

- Registration Management.
- User Management.
- UAC and authorization.
- Account lifecycle.
- Audit and notification.
- Functional and UI/UX QA.

Related GitHub issues must retain their own objectives, scope and acceptance criteria.


---

## 7. User Management

### 7.1 Purpose

User Management provides authorized administrators with a controlled interface to view and manage provisioned user accounts.

It is distinct from Registration Management.

- Registration Management handles applicant registration records.
- User Management handles provisioned user accounts and their lifecycle.

### 7.2 User Listing

The interface should support the display of:

- User ID.
- Name and permitted profile information.
- Account status.
- Registration status.
- Access level.
- Assigned role.
- Country or organizational assignment.
- Registration reference.
- Last-updated information.
- Relevant account activity.

Account status, registration status, access level and role must be displayed separately.

### 7.3 Search and Filters

Search and filtering may include:

- User ID.
- User name.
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

An authorized administrator should be able to view information permitted by their scope, including:

- Account information.
- Profile information.
- Registration information.
- Account status and access level.
- Role assignments.
- Country and organizational assignments.
- Identity history.
- Account activity.
- Relevant audit references.
- Archive and Restore history, where applicable.

Sensitive credentials, password hashes, OTPs, activation codes and session tokens must never be displayed.

### 7.5 Registration and User Management Relationship

1. A registration record remains identifiable after account provisioning.
2. A provisioned user retains a link to the originating registration where applicable.
3. Registration approval must not create multiple user accounts.
4. Registration status and account status remain independent.
5. User Management must not silently modify historical registration decisions.
6. Registration Management must not be treated as a replacement for User Management.
7. A user account must not be created merely because a registration row appears in a listing.
8. Account provisioning must be idempotent.

---

## 8. Account Dimensions and Status

### 8.1 Independent Dimensions

The system must distinguish:

| Dimension | Meaning |
|---|---|
| Registration status | Progress and outcome of an applicant's registration |
| Identity-verification status | Whether identity checks have been completed |
| Account status | Whether the account is operationally eligible |
| Access level | General permitted level of system access |
| Role | Assigned system responsibility |
| Appointment | Scoped operational responsibility |
| Organizational scope | Country, Markaz or other authorized scope |
| Resource permission | Permission over a specific resource |

A change in one dimension must not silently change another dimension.

### 8.2 ACTIVE

`ACTIVE` means the account is active and may be eligible to authenticate, subject to:

- Valid credentials.
- Access level.
- Assigned role.
- Organizational scope.
- Appointment and delegation.
- Other authorization conditions.

`ACTIVE` alone does not imply FULL access.

### 8.3 ACTIVE + LIMITED

`ACTIVE + LIMITED` is an active account with restricted access.

An eligible LIMITED user may:

- Log in when account eligibility allows.
- View their own permitted profile.
- View permitted account and registration status information.
- View relevant notifications.
- Update Date of Birth.
- Update Gender.
- Update Marital Status.
- Update Employment Status.

The four permitted profile fields are the complete LIMITED profile-editing allowlist.

A LIMITED user must not:

- Access normal operational modules.
- Access administrative functions.
- View other users' private data.
- Manage roles or access assignments.
- Update profile fields outside the approved four-field allowlist.
- Perform actions that require FULL access.

### 8.4 UNDER_REVIEW + ACTIVE + LIMITED

A user with:

- Registration status `UNDER_REVIEW`;
- Account status `ACTIVE`; and
- Access level `LIMITED`;

may update only:

1. Date of Birth.
2. Gender.
3. Marital Status.
4. Employment Status.

This is a specific permitted exception while the user awaits registration review.

The user must remain restricted from all other operational modules and administrative functions.

The backend must independently validate:

- Account status is ACTIVE.
- Access level is LIMITED.
- Registration status permits this exception.
- The requested fields are within the four-field allowlist.
- The user is updating their own profile.

Frontend controls must match backend authorization.

This exception must not grant access to other users' data or administrative operations.

### 8.5 FULL Access

FULL access is subject to:

- Account eligibility.
- Assigned role.
- Organizational scope.
- Appointment and delegation.
- Resource-level permissions.
- Applicable profile and identity rules.

FULL access must not be inferred merely from successful registration or account activation.

### 8.6 DISABLED

A `DISABLED` account must not be able to log in through normal login.

Disablement must:

1. Terminate active sessions.
2. Revoke applicable authentication tokens.
3. Preserve user and historical records.
4. Record actor, reason and timestamp.
5. Notify the user through an approved available channel.
6. Provide the applicable appeal or review process.
7. Prevent automatic reactivation through OTP, password reset, identity verification or contact changes.

`DISABLED` is not equivalent to `LIMITED`.

### 8.7 SUSPENDED

`SUSPENDED` is a separate account state.

A suspended account must be restricted from normal login and protected access according to the approved security policy.

Password Reset, OTP verification and identity changes must not automatically remove suspension.

The suspension reason, actor, timestamp and decision must be recorded.

Suspension review and appeal details remain subject to the applicable policy decisions.

### 8.8 Status Precedence

Account restrictions take precedence over access-level permissions.

| Account Status | Access Level | Normal Login |
|---|---|---|
| ACTIVE | LIMITED | Allowed, subject to LIMITED restrictions |
| ACTIVE | FULL | Allowed, subject to role and scope |
| DISABLED | LIMITED | Denied |
| DISABLED | FULL | Denied |
| SUSPENDED | LIMITED | Denied |
| SUSPENDED | FULL | Denied |

A previous LIMITED or FULL access level must not bypass DISABLED or SUSPENDED.

The backend must reject invalid state combinations and transitions.

### 8.9 Registration Status and Account Status Must Not Be Confused

The system must not use registration status as a substitute for account status.

For example:

- `UNDER_REVIEW` does not itself mean DISABLED.
- `APPROVED` does not itself mean ACTIVE.
- `ACTIVE` does not itself mean registration APPROVED.
- `LIMITED` is an access level, not a registration status.
- `DISABLED` does not mean REJECTED.
- `SUSPENDED` does not mean registration EXPIRED.

---

## 9. Role and Access Assignment

Account activation and role assignment are separate processes.

For Method B, successful activation starts at `ACTIVE + LIMITED`.

Subsequent role and access review must be performed by an authorized administrator.

Role assignment must follow `UAC-MATRIX.md`.

The system must distinguish:

- SUPER_ADMIN global responsibility.
- Country ADMIN responsibility within the authorized country scope.
- Relationship-based Ahbab access.
- Scoped appointments and delegations.
- Resource-level permissions.

Requirements:

1. Registration approval must not automatically grant an administrative role.
2. Identity verification must not automatically grant an administrative role.
3. Account activation must not automatically grant FULL access.
4. Role assignment requires an authorized actor.
5. The actor must have authority within the relevant organizational scope.
6. Registration Officer appointment does not automatically grant general User Management authority.
7. Role and access changes must be audited.
8. Unauthorized self-escalation must be prevented.
9. Role removal must not automatically change account status.
10. Role assignment must not override account restrictions.

Whether every approved registration automatically receives an AHBAB role remains subject to the applicable decision record.

---

## 10. Profile and Identity Maintenance

### 10.1 Ordinary Profile Changes

Ordinary profile changes must be distinguished from changes to verified identity information.

Profile fields must follow the applicable access-level and role restrictions.

For LIMITED users, only the four approved fields may be edited:

- Date of Birth.
- Gender.
- Marital Status.
- Employment Status.

Other profile fields must follow the FULL access and profile-management rules.

### 10.2 Verified Identity Changes

Changes to verified contact or identity information must follow the appropriate verification process.

Examples include:

- Email address change.
- Phone or WhatsApp number change.
- Residential address change.
- Other identity-linked information.

The system must retain relevant history, including:

- Previous value or protected reference.
- New value or protected reference.
- Requesting user.
- Verification outcome.
- Approving actor, where required.
- Timestamp.
- Relevant audit reference.

### 10.3 National ID Correction

National ID correction must be treated as a protected identity operation.

It must not be handled as an ordinary profile edit.

Requirements:

1. Verify the requester's identity.
2. Record the reason for correction.
3. Require appropriate administrative authorization.
4. Preserve the previous identity reference in protected history.
5. Prevent conflicting active identity claims.
6. Record the actor and timestamp.
7. Audit the before-and-after reference without unnecessarily exposing the full National ID.
8. Apply the approved uniqueness and identity-integrity rules.

Detailed identity correction procedures must be reconciled with AUTH and the Ahbab Profile and Account Management specification.

### 10.4 Profile and Identity History

The system must distinguish:

- Ordinary profile update history.
- Verified contact identity history.
- National ID correction history.
- Registration identity evidence history.
- Administrative account history.

These histories must not be silently overwritten by a new value.

Sensitive values must be protected according to the applicable privacy and access rules.

---

## 11. Account Disablement, Suspension and Reactivation

### 11.1 Disablement Workflow

A disablement action must:

1. Validate the actor's authorization and scope.
2. Validate the target account and current state.
3. Require an appropriate reason and justification.
4. Record the decision.
5. Update the account state.
6. Terminate active sessions.
7. Revoke applicable tokens.
8. Create the required audit event.
9. Send the appropriate notification.
10. Preserve historical role and organizational records unless a separate authorized action changes them.

The operation must be transactionally safe or have a defined recovery mechanism.

### 11.2 Suspension Workflow

Suspension is a separate administrative decision.

The system must validate:

- Actor authority.
- Organizational scope.
- Reason.
- Target account state.
- Permitted transition.
- Required evidence or review information.

Suspension must not be implemented as an undocumented alias for disablement.

### 11.3 Reactivation

Reactivation requires an authorized administrative decision.

The process must:

- Validate authorization and scope.
- Record the reason and decision.
- Preserve previous status history.
- Notify the user through an available approved channel.
- Keep old sessions and revoked tokens invalid.
- Apply any required credential-security procedure.
- Review role and access eligibility independently.

Reactivation must not automatically restore roles or organizational relationships that have been separately terminated.

Password Reset does not constitute reactivation.

### 11.4 Appeal

An account-disable appeal must remain separate from account recovery.

The current policy baseline provides:

1. One appeal per disablement action.
2. Review by an appropriately higher-level Admin.
3. The original disabling Admin must not decide the appeal.
4. Appeal submission does not reactivate the account.
5. An approved appeal permits the authorized reactivation process to proceed.
6. A rejected appeal leaves the account disabled.
7. The appeal and decision must be audited and communicated.

Suspension appeal rules must not automatically be assumed to be identical to disablement appeal rules.

### 11.5 No Automatic Reactivation

The following must not automatically reactivate an account:

- Password Reset.
- OTP verification.
- Email change.
- Phone or WhatsApp change.
- Identity verification.
- Registration approval.
- Appeal submission.
- Passage of time.
- Expiry of a suspension review date.

Reactivation requires the appropriate authorized decision.

---

## 12. Archive and Restore

Archive and Restore must remain separate from:

- DISABLED.
- SUSPENDED.
- REACTIVATE.

The system must not assume that:

- Archive automatically disables an account.
- Archive automatically suspends an account.
- Restore automatically reactivates an account.
- Restore automatically reinstates previous roles or appointments.

Until the mapping between existing Archive/Restore UI actions and account lifecycle states is formally approved:

1. Preserve archive history.
2. Do not physically delete account history merely because an account is archived.
3. Do not allow Restore to bypass DISABLED or SUSPENDED.
4. Do not treat Restore as an account reactivation action.
5. Record the actor, reason and timestamp for archive and restore operations.

The detailed Archive and Restore mapping remains an open reconciliation item.

---

## 13. Password and Account Recovery

### 13.1 Password Reset

Password Reset / Forgot Password is a required feature but remains documented as NOT IMPLEMENTED until verified.

The approved email OTP baseline is:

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
- Restore revoked sessions.

### 13.2 Admin-Assisted Recovery

Admin-assisted account recovery for users without a verified email remains unresolved under ODR-016.

It must not be treated as an existing implemented feature.

Any future process must include:

- Identity verification.
- Actor authorization.
- Scope validation.
- Audit records.
- Protection against unauthorized credential replacement.
- Secure credential establishment by the account owner.


### 13.2A Method A Registration Verification Assistance

Bantuan Penyelesaian Pendaftaran Method A is a separate administrative process for applicants who cannot complete email verification during their original Method A registration.

It is not the same as Admin-Assisted Account Recovery under ODR-016.

#### Eligibility

The process is limited to registrations satisfying all of the following:

- `registration_method` is `METHOD_A` or `LEGACY`.
- `registration_status` is `AWAITING_EMAIL_VERIFICATION`.
- `account_status` is `DISABLED`.
- The original registration record remains available.
- No active password credential exists.
- The Admin has the required authorization and scope.

Method B, `PENDING_REVIEW`, `ACTIVE` and `SUSPENDED` accounts are outside this process.

#### Assistance Workflow

1. The applicant contacts an authorized Admin through an approved channel when normal email verification cannot be completed.
2. The Admin checks eligibility and opens an assistance case linked to the original registration.
3. The Admin selects one assessment path:
   - `CORRECTION_REQUIRED`
   - `NO_CORRECTION_REQUIRED`
4. Any identity correction must be recorded through an authorized function. Corrected identity data remains `UNVERIFIED`.
5. Applicant ownership verification must be performed and recorded separately from identity correction.
6. The Admin records the verification method, reason and assessment outcome.
7. The Admin may approve, reject or request additional information.

For the current phase, Single Admin Approval is permitted: the same authorized Admin may open, assess and decide the case. All actions must be audited.

#### Waiting for Applicant Information

The default waiting period is 14 days and must be configurable.

An Admin may extend the period while the case is awaiting information, provided a reason is recorded.

Reminders should be sent before expiry. If the applicant does not respond by the deadline, the assistance case becomes `EXPIRED`.

Expiry must not delete the original registration.

#### Email Replacement

After approval, the applicant may proceed to the controlled replacement-email process.

The proposed token purpose is `METHOD_A_EMAIL_CHANGE`. The existing token implementation must be reviewed before reuse or extension is approved.

The token must be linked to the applicant and assistance case, single-use, time-limited and restricted to email replacement and verification.

The applicant must verify the new email through OTP. The new email becomes `VERIFIED` only after successful OTP verification.

Assistance approval alone does not verify an email, activate an account, set a password, assign a role or grant access.

After successful email verification, the registration continues through the applicable Method A lifecycle. The exact registration status transition must be confirmed against the existing implementation and approved lifecycle rules.

#### Case Lifecycle

Assistance case status is separate from `registration_status` and `account_status`.

Proposed case statuses:

- `OPEN`
- `UNDER_ASSESSMENT`
- `AWAITING_INFORMATION`
- `APPROVED`
- `REJECTED`
- `EXPIRED`
- `COMPLETED`
- `CLOSED`

The assessment path is stored separately as `CORRECTION_REQUIRED` or `NO_CORRECTION_REQUIRED`.

A case becomes `COMPLETED` only after the replacement email has been successfully verified.

Only one active assistance case may exist for a registration. Reopening or creating another case after rejection or expiry requires Admin review of the previous case history.

#### Conflict and Security Controls

- Conflicting email, National ID or WhatsApp records must not be transferred automatically between accounts.
- Unresolved identity conflicts prevent approval.
- All Admin actions and case status transitions must be audited.
- OTPs and tokens must never be exposed in audit logs or notifications.
- Backend authorization and eligibility checks are mandatory.
- This process must not bypass account status, identity verification or role/access controls.

The detailed requirements are maintained in:

`METHOD-A-REGISTRATION-VERIFICATION-ASSISTANCE-SPEC.md`

ODR-016 remains a separate unresolved decision covering recovery of existing user accounts without access to a verified email.


### 13.3 Recovery and Reactivation Separation

Credential recovery restores the ability to establish or replace credentials.

Account reactivation restores account eligibility.

These are separate decisions and must use separate authorization controls.

### 13.4 No Password Disclosure

Administrators must not:

- View a user's permanent password.
- Set a user's permanent password on their behalf.
- Retrieve a stored password.
- Access plaintext credentials.

Password establishment and replacement must be performed privately by the account owner through an approved secure process.

---

## 14. Session and Token Lifecycle

The approved session baseline is:

- Idle timeout: 30 minutes.
- Maximum session lifetime: 12 hours.

Requirements:

1. Login creates a session only after authentication and account eligibility checks.
2. Protected API requests validate the session and current account status.
3. Logout invalidates the relevant session.
4. Password or credential security events follow the approved session invalidation policy.
5. DISABLED and SUSPENDED actions revoke active sessions and refresh tokens.
6. Expired or revoked tokens must not authorize protected requests.
7. Reactivation must not restore previously revoked sessions.
8. Session and token security events must be auditable.
9. Backend checks must not rely exclusively on token expiry when an account has been disabled or suspended.

A previously issued token must not bypass a later account restriction.

---

## 15. Registration Expiry and Identity Integrity

Registration expiry and account lifecycle are separate.

Requirements:

1. An expired draft must not automatically create an account.
2. Registration expiry must not automatically disable an existing valid account.
3. Registration expiry must not automatically release National ID claims.
4. Registration expiry must not automatically release WhatsApp or phone identity claims.
5. Identity claims must follow their own controlled release and investigation process.
6. Registration history must be retained according to the approved retention policy.
7. Cleanup must not remove audit records required for accountability.
8. Repeated submissions must not create duplicate registrations.
9. Concurrent registration attempts must be handled safely.
10. A conflicting identity claim must be investigated rather than silently overwritten.

The current registration draft expiry baseline is 30 days.

A configurable period of 1–365 days has been proposed for new drafts.

The exact retention and cleanup periods remain subject to ODR-015.

Expiry must not be treated as authorization to release identity claims.

---

## 16. Audit Integration

The system must audit, at minimum:

### 16.1 Registration Events

- Registration submitted.
- Email verification completed.
- Identity verification started.
- Identity verification completed.
- Additional evidence requested.
- Registration approved.
- Registration rejected.
- Registration withdrawn.
- Registration expired.
- Duplicate registration detected.
- Registration resumed.
- Account provisioned from registration.

### 16.2 Account Events

- Account created.
- Account activated.
- Activation-code issuance and use.
- Account status changes.
- Access-level changes.
- Role assignment and removal.
- Disablement.
- Suspension.
- Reactivation.
- Appeal submission and decision.
- Archive and Restore actions.
- Password recovery.
- Session revocation.

### 16.3 Audit Data

Audit records should contain, where applicable:

- Target user ID.
- Registration reference.
- Acting user ID or system actor.
- Action.
- Previous state.
- New state.
- Reason or decision reference.
- Timestamp.
- Relevant correlation or request identifier.
- Relevant scope.
- Relevant evidence reference.

Passwords, OTP values, activation codes, session tokens and unnecessary sensitive identity data must never be written to audit logs.

Audit history must not be silently overwritten or deleted.

Detailed audit event classification, retention, access and delivery requirements remain under `AUDIT-NOTIFICATION-SPEC.md`.

---

## 17. Notification Integration

Relevant lifecycle events should generate appropriate notifications.

| Event | Intended Recipient |
|---|---|
| Registration received | Applicant |
| Email verification required | Applicant |
| Additional information requested | Applicant |
| Identity verification scheduled or required | Applicant |
| Registration approved | Applicant |
| Registration rejected | Applicant |
| Account created | Applicant |
| Account activation required | Applicant |
| Account activated | User |
| Role or access changed | User, where appropriate |
| Account disabled | Affected user |
| Account suspended | Affected user |
| Account reactivated | Affected user |
| Appeal decision | Affected user |
| Recovery completed | User |

### 17.1 Recipient and Channel Resolution

Notification recipients and channels must be determined by the event and the verified contact identities available to the user.

A Method B user without email or phone must not be blocked from owning an account solely because no electronic notification channel exists.

Where no electronic channel is available, the system must support an appropriate administrative or physical handover process.

### 17.2 Delivery Integrity

1. Notification delivery failure must not silently reverse a valid account state transition.
2. Notification delivery must be safely retryable.
3. Duplicate notifications caused by repeated requests must be controlled.
4. Sensitive information must not be exposed in notification content.
5. Passwords, OTP values and activation codes must not be included in ordinary notifications.
6. Internal administrative notes must not be disclosed to applicants.

Detailed delivery, retry, outbox and notification-centre requirements remain under `AUDIT-NOTIFICATION-SPEC.md`.

---

## 18. Status Naming and Implementation Reconciliation

The specifications and existing implementation have previously used both:

- `UNDER_REVIEW`
- `PENDING_REVIEW`

These values must not be treated as interchangeable without verification.

Before implementation or migration:

1. Inventory database status values and constraints.
2. Inventory backend state-transition logic.
3. Inventory frontend filters and status labels.
4. Inventory API request and response values.
5. Inventory tests and fixtures.
6. Identify existing records using either value.
7. Define a safe compatibility or migration plan.
8. Update relevant documentation consistently.
9. Verify that old records remain readable.
10. Verify that new transitions use the approved canonical status.

No database migration or status rename is authorized by this specification alone.

The implementation must not silently change existing production data.

---

## 19. Error Handling, Concurrency and Data Integrity

The system must safely handle:

- Invalid state transitions.
- Unauthorized administrative actions.
- Out-of-scope administrative actions.
- Concurrent registration submissions.
- Concurrent review decisions.
- Repeated requests.
- Duplicate identity claims.
- Expired credentials.
- Revoked sessions.
- Notification delivery failure.
- Audit persistence failure.
- Partial external-service failure.
- Database read and write failure.
- Account provisioning failure.

Requirements:

1. The backend must reject invalid transitions.
2. Repeated requests must be idempotent where appropriate.
3. Concurrent actions must not create inconsistent account or registration states.
4. A failed operation must not be displayed as successful.
5. Security-sensitive state changes must be transactionally safe or have a defined recovery mechanism.
6. A failed database read must not be presented as an empty account or registration.
7. A failed database read must not be presented as zero dashboard counts.
8. A partial failure must not leave an account apparently disabled while old sessions remain authorized.
9. A failed notification must not silently corrupt a registration or account state.
10. Historical records must remain consistent and traceable.

---

## 20. Functional and Security Acceptance Criteria

Implementation is acceptable only when tests demonstrate the following.

### 20.1 Registration

- [ ] Method A does not require WhatsApp or phone.
- [ ] Method A activation follows the separately approved ODR-017 sequence.
- [ ] Method B supports applicants without verifiable email.
- [ ] Method B does not require a phone or WhatsApp number.
- [ ] Method B verification supports face-to-face and remote methods.
- [ ] Video evidence is not mandatory for every Method B registration.
- [ ] Video requirement records a reason and appropriate approval.
- [ ] Video evidence does not automatically approve registration.
- [ ] Registration approval is a manual authorized decision.
- [ ] Registration records remain visible after account provisioning.
- [ ] Duplicate registrations are safely detected and handled.
- [ ] Repeated requests do not create duplicate accounts.
- [ ] Registration expiry does not automatically release identity claims.

### 20.2 Registration Management

- [ ] SUPER_ADMIN can access authorized global registration scope.
- [ ] Country ADMIN is restricted to authorized country scope.
- [ ] Registration Officer is restricted to appointment scope.
- [ ] Unauthorized users cannot access administrative registration data.
- [ ] Listing, search, filters and pagination preserve scope.
- [ ] Registration detail shows permitted information only.
- [ ] Empty, loading, unauthorized and error states are distinct.
- [ ] A failed data retrieval is not displayed as an empty list.
- [ ] Dashboard counters use actual database data.
- [ ] Counter categories may overlap and are not treated as additive.
- [ ] Counter clicks open the correct filtered Registration Management view.
- [ ] Counter retrieval failure is not displayed as zero.

### 20.3 Method B Activation

- [ ] Identity verification and registration approval are separate.
- [ ] Account creation occurs only after approval.
- [ ] Activation uses a one-time activation code.
- [ ] Activation code cannot be reused.
- [ ] Activation code security follows ODR-019.
- [ ] Applicant establishes their own permanent password privately.
- [ ] Admin cannot view or set the permanent password.
- [ ] Successful activation starts as ACTIVE + LIMITED.
- [ ] Role and access assignment occur separately after activation.
- [ ] Activation does not grant FULL access automatically.

### 20.4 User Management

- [ ] User listing displays account status, registration status, access level and role separately.
- [ ] Search and filters preserve authorization scope.
- [ ] Pagination does not hide eligible users.
- [ ] Joins do not create duplicate user rows.
- [ ] User detail displays only authorized information.
- [ ] Passwords, OTPs, activation codes and tokens are never displayed.
- [ ] Registration and user records remain correctly linked.

### 20.5 LIMITED Access

- [ ] ACTIVE + LIMITED users can access only permitted functions.
- [ ] LIMITED users cannot access operational modules.
- [ ] LIMITED users cannot access administrative functions.
- [ ] LIMITED users cannot view other users' private data.
- [ ] LIMITED users can update only Date of Birth, Gender, Marital Status and Employment Status.
- [ ] UNDER_REVIEW + ACTIVE + LIMITED users can update the same four fields.
- [ ] Backend field allowlist enforcement is tested independently of the frontend.
- [ ] Attempts to update any other field are rejected.

### 20.6 Account Lifecycle

- [ ] DISABLED accounts cannot log in.
- [ ] SUSPENDED accounts cannot log in.
- [ ] DISABLED and SUSPENDED protected API access is rejected.
- [ ] DISABLED and SUSPENDED sessions and tokens are revoked.
- [ ] Password Reset does not reactivate an account.
- [ ] OTP verification does not reactivate an account.
- [ ] Email or phone change does not reactivate an account.
- [ ] Reactivation requires an authorized and audited decision.
- [ ] Reactivation does not restore revoked sessions.
- [ ] Appeal submission does not reactivate an account.
- [ ] Archive and Restore cannot bypass account restrictions.
- [ ] Role and access changes do not override account restrictions.

### 20.7 Audit and Notification

- [ ] Registration and account lifecycle events are audited.
- [ ] Audit records include actor, action, timestamp and relevant state changes.
- [ ] Correlation or request identifiers are recorded where applicable.
- [ ] Sensitive credentials and codes are excluded from audit records.
- [ ] Relevant lifecycle events trigger the correct notification workflow.
- [ ] Notification failure does not corrupt the underlying state transition.
- [ ] Users without electronic contact channels have an alternative handover process.

### 20.8 Data Integrity and Scope

- [ ] Country ADMIN actions remain within authorized country scope.
- [ ] Registration Officer actions remain within appointment scope.
- [ ] SUPER_ADMIN global authority follows UAC.
- [ ] Concurrent actions do not create inconsistent states.
- [ ] Repeated requests do not duplicate sensitive operations.
- [ ] Status naming is consistent with verified database and API implementation.
- [ ] Historical registration and identity records remain preserved.

---

## 21. Related GitHub Issues

The coordinated workstream must keep related GitHub issues separate and cross-linked.

| Issue | Scope |
|---|---|
| #11 | Duplicate and abandoned registrations only |
| #12 | Pending registration visibility in Registration Management |
| #13 | Backend enforcement of LIMITED profile updates |

### Issue History and Current Policy

The observed account states recorded in the original descriptions of Issues #12 and #13 represent the behaviour observed when those issues were reported.

They must not override the current approved policy in this specification.

The current policy baseline for an eligible user awaiting registration review is:

- Registration status: `UNDER_REVIEW`
- Account status: `ACTIVE`
- Access level: `LIMITED`

Such users may update only Date of Birth, Gender, Marital Status and Employment Status.

Issue implementation and acceptance criteria must be reconciled with this current policy before implementation is considered complete.

These issues must not be expanded into one omnibus issue.

The broader Registration-to-User Lifecycle Enhancement Workstream coordinates their requirements, dependencies and QA.

---

## 22. Open Policy and Technical Dependencies

The following matters remain unresolved or require verification.

| Reference | Subject | Status |
|---|---|---|
| ODR-010 | Reactivation and rejoining edge cases | Open |
| ODR-015 | Registration data retention and cleanup periods | Open |
| ODR-016 | Admin-assisted account recovery without verified email | Open |
| ODR-017 | Method A account activation sequence | Open |
| ODR-018 | Method B login identifier and authentication | Open |
| ODR-019 | Method B one-time activation code security | Open |
| ODR-020 | Remote identity verification evidence governance | Open |
| ODR-021 | Registration Dashboard counter definitions | Open |
| ODR-022 | Applicant Registration Status Tracking Portal | Open |
| Existing implementation reconciliation | UNDER_REVIEW versus PENDING_REVIEW | Requires verification |
| Existing UI/spec reconciliation | Archive and Restore mapping | Requires decision |
| Identity governance | National ID correction and evidence retention | Requires reconciliation |
| Notification governance | Recipient and alternate-channel rules | Requires detailed reconciliation |

Unresolved matters must remain open in `OPEN-DECISIONS-REGISTER.md`.

No implementation assumption may silently resolve an open decision.

---

## 23. Related Documents and Precedence

This specification must be maintained consistently with:

1. `MASTER-DECISION-REGISTER.md`
2. `OPEN-DECISIONS-REGISTER.md`
3. `AUTH.md`
4. `UAC-MATRIX.md`
5. `JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md`
6. `AUDIT-NOTIFICATION-SPEC.md`
7. `DASHBOARD-NAVIGATION-SPEC.md`
8. `ISSUE-011-REGISTRATION-LIFECYCLE.md`
9. QA documents under `qa/`

A change to an approved decision must trigger an impact review of all affected specifications, implementation requirements and tests.

A conflict must be recorded and reconciled. It must not be silently resolved.

---

## 24. Change Control and Maintenance

Whenever a relevant policy or workflow changes:

1. Record the decision in the Master Decision Register or Open Decisions Register.
2. Identify the affected lifecycle sections.
3. Identify affected AUTH and UAC rules.
4. Identify affected profile and identity rules.
5. Identify affected Dashboard and Navigation behaviour.
6. Identify affected audit and notification events.
7. Identify affected GitHub issues.
8. Identify required database, API, backend and frontend changes.
9. Identify affected tests and acceptance criteria.
10. Preserve previous decision and implementation history.
11. Obtain the appropriate approval before implementation.
12. Verify that V1 remains unaffected.

This document must not become a duplicate of AUTH, UAC, Dashboard or Audit specifications.

It defines the coordinated lifecycle and references those documents for detailed subject-specific rules.

---

## Document Control

**Document ID:** JMV2-RUL-001  
**Version:** 1.1  
**Status:** Consolidated Working Baseline — Requires Review  
**Repository Path:** `v2/docs/REGISTRATION-TO-USER-LIFECYCLE-SPEC.md`

**Implementation Notice:**

This specification does not authorize code changes, database migrations, production deployment or automatic modification of existing user records.

**End of Document**
