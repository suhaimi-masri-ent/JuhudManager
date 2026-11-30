# JUHUDMANAGER V2 — AHBAB PROFILE & IDENTITY MANAGEMENT

| Attribute | Details |
|---|---|
| Document ID | JMV2-001 |
| Version | 1.3 — Consolidated Working Baseline |
| Status | REQUIREMENTS BASELINE — FOR REVIEW |
| Scope | Ahbab Profile, Residential Address, Contact Identity and Profile History |
| Repository Path | `v2/docs/JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md` |
| Last Updated | 1 December 2026 |

---

## 1. Purpose

This document defines the requirements for managing Ahbab personal profiles, residential addresses, contact identities and profile history in JuhudManager V2.

The system must allow Ahbab to maintain permitted personal information while ensuring that identity changes, address changes and profile updates are controlled, traceable and protected.

The document covers:

1. Ahbab personal profile.
2. Profile update permissions.
3. Residential address management.
4. Active address selection.
5. Mohallah identification and assignment dependencies.
6. Email identity changes.
7. Phone and WhatsApp identity changes.
8. National ID correction principles.
9. Identity and profile history.
10. Profile-related audit and privacy requirements.

Authentication, account lifecycle and authorization remain governed by their respective documents.

### 1.1 Core Principles

1. Each individual has one primary `user_id`.
2. Profile changes must not create a new user account.
3. Profile changes must not change the user's `user_id`.
4. Identity changes must preserve relevant historical records.
5. Profile updates must respect account status and access level.
6. Profile updates must not automatically grant roles or permissions.
7. Identity verification does not automatically grant organizational membership.
8. Residential address and organizational placement are related but separate records.
9. Admin actions must respect authorization and organizational scope.
10. Sensitive identity information must be protected.
11. Important changes must be auditable.
12. Backend enforcement is mandatory; frontend restrictions alone are insufficient.

---

## 2. Profile Management

### 2.1 Profile Information

The system should support the following profile information, subject to the applicable access and verification rules:

- Full Name.
- Date of Birth.
- Gender.
- Marital Status.
- Employment Status.
- Residential Address.
- Phone Number.
- WhatsApp Number, where separately supported.
- Email Address.
- Profile Photo.
- Other approved personal information.

The existence of a field does not mean every user is allowed to modify it.

Each field must have a defined update permission and, where applicable, a verification requirement.

### 2.2 Profile Update Eligibility

Profile update eligibility depends on:

- Account status.
- Access level.
- Authentication eligibility.
- Authorization.
- Field-level restrictions.
- Identity verification requirements.

The backend must evaluate the current account state before accepting a profile update.

### 2.3 LIMITED Profile Access

An eligible `ACTIVE + LIMITED` user may update only the following four fields:

1. Date of Birth.
2. Gender.
3. Marital Status.
4. Employment Status.

This is the complete LIMITED profile-editing allowlist.

A LIMITED user must not update:

- Full Name.
- Residential Address.
- Phone Number.
- WhatsApp Number.
- Email Address through ordinary profile update.
- Profile Photo.
- National ID.
- Other fields outside the four-field allowlist.

The same four-field restriction applies to a user with:

- Registration status `UNDER_REVIEW`;
- Account status `ACTIVE`; and
- Access level `LIMITED`.

This exception allows the user to complete permitted basic profile information while awaiting registration review.

The user must remain restricted from other operational modules and administrative functions.

### 2.4 FULL Profile Access

A user with `FULL` access may update permitted profile fields according to:

- Profile field rules.
- Identity verification requirements.
- Account status.
- Role and authorization.
- Relevant organizational policies.

FULL access does not override account restrictions.

A `DISABLED` or `SUSPENDED` account must not gain ordinary profile-editing or login access merely because its previous access level was FULL.

### 2.5 Backend Enforcement

The backend must enforce the same field restrictions as the frontend.

Requirements:

1. Validate the authenticated user.
2. Validate current account status.
3. Validate access level.
4. Validate field-level permissions.
5. Validate identity verification requirements.
6. Reject unauthorized fields.
7. Reject attempts to modify another user's profile without appropriate authorization.
8. Preserve the existing profile when an update fails.
9. Record successful changes in profile history.
10. Generate appropriate audit events.

Direct API requests must not bypass frontend restrictions.

### 2.6 Profile and Account Separation

Profile management, authentication, account status, access level and role assignment are separate concerns.

Examples:

- Updating a profile does not change `user_id`.
- Updating a profile does not assign a role.
- Updating an address does not automatically grant FULL access.
- Changing an email address does not automatically reactivate an account.
- Verifying a phone number does not automatically approve registration.
- Updating a profile does not automatically create organizational membership.
- A LIMITED user cannot bypass the four-field allowlist by using another profile endpoint.

Refer to:

- `AUTH.md`
- `UAC-MATRIX.md`
- `REGISTRATION-TO-USER-LIFECYCLE-SPEC.md`

---

## 3. Residential Address Management

### 3.1 Purpose

The system must support multiple residential address records for one Ahbab.

Residential address information may be used to determine or support organizational placement, including Mohallah and Halqah.

Address records and organizational membership records must remain separate.

### 3.2 Address Registration

An Ahbab may register multiple residential addresses.

Requirements:

1. Each address record must be associated with the same primary `user_id`.
2. Only one address may be designated as the active residential address at a time.
3. The Ahbab may select which address should be active, subject to applicable validation.
4. Other addresses remain as inactive or historical records.
5. Previous addresses must remain traceable.
6. Registering an address must not create a new user account.
7. Address records must have appropriate creation and update timestamps.
8. Address changes must be auditable.

### 3.3 Address Information

The address structure should support the fields required for reliable identification and organizational placement, where applicable:

- Address Line 1.
- Address Line 2.
- Residential Area or Locality.
- Postcode.
- City or District.
- State.
- Country.
- Additional location details.
- Address status.
- Active-address indicator.

The exact database field structure must be reconciled with the existing schema before implementation.

### 3.4 Active Address Selection

An Ahbab may request to make another registered address the active residential address.

The intended workflow is:

1. User selects the new address.
2. System validates the address information.
3. System identifies the relevant locality.
4. System attempts to identify the corresponding Mohallah.
5. If the Mohallah can be identified reliably, the system proceeds according to the approved organizational placement workflow.
6. The previous active address becomes inactive or historical.
7. The new address becomes the active residential address.
8. Relevant address and placement history is preserved.
9. Appropriate notifications are generated.

Only one address may be active at a time.

The system must not silently delete the previous active address.

### 3.5 Mohallah Identification

The system may identify a Mohallah based on the active residential address and approved organizational mapping.

If the Mohallah can be identified reliably, the system may initiate the corresponding placement workflow.

However:

1. The system must not guess a Mohallah.
2. The system must not create an invalid organizational relationship.
3. Address activation and organizational membership must remain separate operations.
4. Organizational placement must follow the approved Organization Structure and Governance rules.
5. Any automatic placement behaviour must be supported by an approved policy and verified implementation.

### 3.6 Mohallah Not Identified

If the system cannot reliably identify a Mohallah:

- The user may retain or activate the residential address, subject to validation.
- The address may remain the active residential address.
- Placement status may be recorded as `PENDING MOHALLAH ASSIGNMENT`.
- Relevant administrators may be notified for follow-up.
- The system must not assign a Mohallah by guessing.
- Subsequent assignment must preserve the previous address and placement history.

`PENDING MOHALLAH ASSIGNMENT` is a placement-related status, not an account status.

It must not automatically change:

- Account status.
- Access level.
- Role.
- Login eligibility.
- Registration status.

### 3.7 Address Change and Organizational Membership

A residential address change may affect Mohallah or Halqah placement.

However, address changes must not silently alter organizational membership.

Where a change requires membership or placement action:

1. Identify the previous organizational relationship.
2. Identify the proposed new relationship.
3. Apply the approved organizational transfer or placement process.
4. Preserve previous membership history.
5. Record the responsible actor or system process.
6. Generate required notifications.
7. Record relevant audit events.

The Organization Structure and Governance specification remains authoritative for organizational placement and membership rules.

### 3.8 Address Removal

An Ahbab may request removal of an inactive address from the current address list.

Requirements:

1. An active address must first be replaced before it can be removed from the current address list.
2. Historical address records must not be physically deleted when required for audit or historical purposes.
3. Removed records may be marked as historical or archived.
4. Address removal must not delete related organizational membership history.
5. Address removal must not change account status.
6. Address removal must not automatically terminate organizational membership.
7. Relevant changes must be auditable.

---

## 4. Contact Identity Management

### 4.1 General Requirements

Contact identities include:

- Email address.
- Phone number.
- WhatsApp number, where supported.

A new contact identity must be verified before it is used as a verified login or account-recovery identity.

The system must distinguish:

- Contact information supplied by a user.
- Contact information verified by the system.
- Contact information currently designated as an active identity.
- Historical contact identities.

A contact value must not be treated as verified merely because it has been entered into a profile.

### 4.2 General Change Workflow

The intended contact-change workflow is:

1. User submits a new contact value.
2. System validates its format.
3. System checks uniqueness and existing claims.
4. System creates a pending change transaction.
5. System initiates the applicable verification process.
6. User completes verification.
7. System validates the verification result.
8. New contact identity becomes active only after successful verification.
9. Previous identity history is preserved.
10. Relevant audit and notification events are generated.

The previous verified identity remains active until the new identity is successfully verified, unless an approved security process requires otherwise.

### 4.3 Email Change

Email changes must follow the authentication and identity rules in `AUTH.md`.

Requirements:

1. New email must be normalized.
2. New email must be unique globally.
3. A new email must be verified using the approved OTP process.
4. An email already assigned to another account must not be claimed without an approved identity-resolution process.
5. The previous email remains active until the new email is successfully verified.
6. Email change must not change `user_id`.
7. Email change must not automatically change account status.
8. Email change must not automatically grant FULL access.
9. Email change must not assign a role.
10. Email change must be recorded in identity history and audit.

The email-change OTP must be bound to its specific email-change transaction.

An OTP issued for registration or Password Reset must not be accepted as an email-change OTP.

### 4.4 Email Change Eligibility

Email-change eligibility must follow the approved identity-change policy.

The current policy baseline permits the process for:

- `ACTIVE` accounts with eligible access levels, including FULL and LIMITED.
- `DISABLED` accounts through a specifically authorized identity-change process.

Eligibility checks must include the applicable verified identity requirements, including the relevant `PASSWORD_NATIONAL_ID_WHATSAPP` checks.

A `DISABLED` account may be allowed to update its contact identity through the dedicated process, but:

- It must not gain normal login access.
- It must not gain operational access.
- It must not become ACTIVE automatically.
- It must not regain roles or permissions automatically.

A `SUSPENDED` account is not included in this eligibility baseline unless a separate policy decision explicitly permits it.

### 4.5 Phone and WhatsApp Change

Requirements:

1. A new number must be validated.
2. Phone numbers must be normalized to international E.164 format where applicable.
3. A number already claimed by another account must not be assigned without an approved identity-resolution process.
4. Verification must use the approved method for the relevant identity type.
5. The verification transaction must be bound to the specific number-change request.
6. An OTP from another transaction must not be reused.
7. Phone or WhatsApp change must not change `user_id`.
8. Phone or WhatsApp change must not automatically change account status.
9. Phone or WhatsApp change must not assign a role or access level.
10. Relevant history and audit events must be preserved.

WhatsApp notifications and WhatsApp OTP authentication are separate capabilities.

The existence of a WhatsApp notification integration does not prove that WhatsApp OTP authentication has been implemented.

### 4.6 Contact Identity Uniqueness

The system must prevent conflicting active identity claims.

Requirements:

- Normalize contact values before uniqueness checks.
- Enforce the applicable uniqueness constraints in the backend and database.
- Handle concurrent change requests safely.
- Prevent one identity from being actively assigned to multiple users where global uniqueness is required.
- Preserve historical identity records.
- Require an authorized resolution process for disputed claims.
- Avoid exposing another user's identity information during conflict resolution.

---

## 5. National ID and Protected Identity Changes

### 5.1 General Principle

National ID is a protected identity attribute.

It must not be treated as an ordinary profile field.

National ID and issuing-country information must not be modified through ordinary profile update operations.

### 5.2 National ID Correction

A National ID correction must follow a dedicated identity-correction process.

The process must include:

1. Identification of the affected user account.
2. Verification of the requester's identity.
3. A documented reason for the correction.
4. Appropriate administrative authorization.
5. Verification of the corrected identity information.
6. Uniqueness and conflict checks.
7. Preservation of the previous identity reference.
8. Audit of the correction decision.
9. Controlled update of the current identity record.
10. Protection against unauthorized identity reassignment.

### 5.3 Identity Conflict

If the proposed National ID is already associated with another account:

- The system must not silently overwrite the existing identity.
- The system must not automatically merge accounts.
- The system must not delete the conflicting identity claim.
- The case must be referred to an authorized identity-resolution process.
- The decision and supporting evidence references must be recorded.

### 5.4 Sensitive Identity Data

National ID values and identity evidence must be protected.

Requirements:

- Do not expose full National ID values in ordinary profile listings.
- Mask sensitive identity values where display is necessary.
- Restrict access to authorized personnel.
- Do not include unnecessary full identity values in audit logs.
- Do not expose identity evidence through applicant-facing status pages.
- Apply approved storage, retention and access controls.

Detailed identity-verification and evidence-retention requirements must be reconciled with AUTH and the Open Decisions Register.

---

## 6. Profile and Identity History

### 6.1 Profile Change History

The system must preserve relevant profile changes.

History should identify:

- User ID.
- Profile field changed.
- Previous value or protected reference.
- New value or protected reference.
- Actor who initiated the change.
- Actor who approved the change, where applicable.
- Timestamp.
- Verification status, where applicable.
- Change outcome.
- Relevant audit reference.

Sensitive values must be masked or protected according to the applicable authorization rules.

### 6.2 Address History

Address history must preserve:

- Address record reference.
- Previous address status.
- New address status.
- Active-address selection changes.
- Change initiator.
- Relevant approval or administrative action.
- Timestamp.
- Related Mohallah or placement reference, where applicable.

Previous addresses must remain traceable when they are no longer active.

### 6.3 Identity History

Identity history must preserve relevant changes to:

- Email.
- Phone.
- WhatsApp.
- National ID.
- Other protected identity attributes.

History should identify:

- Previous identity reference.
- New identity reference.
- Identity type.
- Requesting user.
- Verifying or approving actor, where applicable.
- Verification result.
- Timestamp.
- Transaction outcome.
- Relevant audit reference.

The system must not expose unnecessary sensitive identity values in ordinary history views.

### 6.4 User Access to History

An Ahbab may view permitted profile and identity-change history belonging to their own account.

An Ahbab must not:

- View another user's private history.
- Modify historical records.
- Delete historical records.
- View passwords, OTPs or authentication tokens.
- View internal administrative investigation notes.

Authorized administrators may access relevant history according to their UAC scope.

### 6.5 Profile Activity Display

The user-facing profile history may include:

- Profile changes.
- Address changes.
- Active address selection.
- Relevant placement changes.
- Email verification and change.
- Phone or WhatsApp verification and change.
- National ID correction status, where disclosure is permitted.

Account lifecycle events such as Disable, Suspend, Reactivate, Appeal, Password Reset and Session Management remain governed by:

`REGISTRATION-TO-USER-LIFECYCLE-SPEC.md`

This document must not duplicate their detailed workflows.

---

## 7. Security and Privacy Requirements

### 7.1 Access Control

All profile and identity operations must validate:

- Authentication.
- Account eligibility.
- Access level.
- Role and permission.
- Organizational scope.
- Field-level authorization.
- Identity verification requirements.

Frontend restrictions must be backed by server-side enforcement.

### 7.2 Sensitive Information

The system must never expose the following through ordinary profile or history interfaces:

- Plaintext passwords.
- Password hashes.
- Plaintext OTP values.
- Activation codes.
- Session tokens.
- Refresh tokens.
- Other secret authentication credentials.

Sensitive identity evidence must be accessible only for an authorized purpose.

### 7.3 Audit

Profile and identity changes must generate appropriate audit events.

Relevant events include:

- Profile update.
- Address creation.
- Address change.
- Active address selection.
- Address removal from current records.
- Contact identity change request.
- Contact identity verification.
- Contact identity activation.
- National ID correction request.
- National ID correction decision.
- Identity conflict detection.
- Administrative identity resolution.

Audit records should include:

- Actor.
- Action.
- Target user.
- Relevant record reference.
- Previous and new state, where appropriate.
- Timestamp.
- Reason or decision reference, where applicable.
- Organizational scope, where applicable.
- Correlation or request reference, where available.

Passwords, OTPs, activation codes and session tokens must never be written to audit logs.

Detailed audit architecture, retention, access and notification requirements remain under `AUDIT-NOTIFICATION-SPEC.md`.

### 7.4 Notifications

Relevant profile and identity events may generate notifications, including:

- Email change requested.
- Email change completed.
- Phone or WhatsApp change requested.
- Phone or WhatsApp change completed.
- Address change completed.
- Address placement requires administrative attention.
- National ID correction decision.

Notification content must not expose unnecessary sensitive identity information.

Notification delivery rules and alternate channels are governed by `AUDIT-NOTIFICATION-SPEC.md`.

---

## 8. Error Handling and Data Integrity

The system must handle:

- Invalid profile values.
- Unauthorized field updates.
- Duplicate email addresses.
- Duplicate phone or WhatsApp claims.
- Conflicting National ID claims.
- Invalid address information.
- Unidentified Mohallah.
- Concurrent address changes.
- Concurrent identity-change requests.
- Expired verification transactions.
- Invalid or reused OTPs.
- Failed database operations.
- Failed audit persistence.
- Failed notification delivery.

Requirements:

1. Failed updates must not be displayed as successful.
2. Existing valid profile information must remain intact after a failed update.
3. Concurrent updates must not create inconsistent identity records.
4. Duplicate active identity claims must be prevented.
5. Historical records must remain traceable.
6. A failed address-placement lookup must not result in a guessed Mohallah.
7. A failed database read must not be represented as an empty profile.
8. A failed verification must not activate the new identity.
9. Repeated requests must not create duplicate address or identity records.
10. Sensitive operations must be safely retryable or have a defined recovery procedure.

---

## 9. Acceptance Criteria

Implementation is acceptable only when the relevant tests demonstrate the following.

### 9.1 Profile Management

- [ ] Each individual retains one primary `user_id`.
- [ ] Profile updates do not create duplicate user accounts.
- [ ] Profile updates do not change `user_id`.
- [ ] Profile fields follow the approved update permissions.
- [ ] LIMITED users can update only the four approved fields.
- [ ] UNDER_REVIEW + ACTIVE + LIMITED users can update the same four fields.
- [ ] LIMITED users cannot update Full Name, Address, Email, Phone or Profile Photo.
- [ ] Backend independently enforces the field allowlist.
- [ ] Direct API requests cannot bypass field restrictions.
- [ ] Profile updates do not assign roles or permissions.

### 9.2 Address Management

- [ ] One user can maintain multiple residential address records.
- [ ] Only one address can be active at a time.
- [ ] Selecting a new active address preserves previous address history.
- [ ] Address changes do not create another user account.
- [ ] Address removal does not silently delete required history.
- [ ] Address changes do not automatically change account status.
- [ ] Mohallah is not assigned by guessing.
- [ ] Unidentified Mohallah is handled through a pending-placement process.
- [ ] Address and organizational membership records remain separate.
- [ ] Relevant address changes are auditable.

### 9.3 Contact Identity

- [ ] New email addresses are normalized and checked for uniqueness.
- [ ] New email addresses require the approved verification process.
- [ ] Previous email remains active until successful verification.
- [ ] Email-change OTP is transaction-specific.
- [ ] New phone or WhatsApp values are validated.
- [ ] Phone numbers use the approved normalization rules.
- [ ] Conflicting identity claims are not silently overwritten.
- [ ] Contact changes do not change `user_id`.
- [ ] Contact changes do not automatically reactivate accounts.
- [ ] Contact identity history is preserved.

### 9.4 National ID

- [ ] National ID cannot be changed through ordinary profile update.
- [ ] National ID correction requires the dedicated process.
- [ ] Identity conflicts are detected and controlled.
- [ ] Previous identity references remain traceable.
- [ ] Full National ID is not exposed unnecessarily.
- [ ] Sensitive identity evidence follows access restrictions.

### 9.5 History and Security

- [ ] Profile history records relevant changes.
- [ ] Address history records active-address changes.
- [ ] Identity history records verification outcomes.
- [ ] Users can access only their own permitted history.
- [ ] Admin history access respects UAC.
- [ ] Passwords, OTPs and tokens are never exposed.
- [ ] Relevant changes generate audit events.
- [ ] Failed operations are not reported as successful.
- [ ] Historical records are not silently deleted.

---

## 10. Implementation Status

All statuses below require verification against actual code, database schema, API behaviour and test evidence.

| Component | Status |
|---|---|
| Ahbab Profile foundation | NEEDS VERIFICATION |
| Profile display | NEEDS VERIFICATION |
| Profile update | NEEDS VERIFICATION |
| LIMITED four-field restriction | REQUIRED — NEEDS VERIFICATION |
| UNDER_REVIEW + LIMITED profile update | REQUIRED — NEEDS VERIFICATION |
| Backend field allowlist enforcement | REQUIRED — NEEDS VERIFICATION |
| Multiple residential addresses | NEEDS VERIFICATION |
| Active address selection | NEEDS VERIFICATION |
| Address history | NEEDS VERIFICATION |
| Mohallah identification | NEEDS VERIFICATION |
| Pending Mohallah assignment | NEEDS VERIFICATION |
| Email change | NEEDS VERIFICATION |
| Email uniqueness enforcement | NEEDS VERIFICATION |
| Phone / WhatsApp change | NEEDS VERIFICATION |
| Phone / WhatsApp OTP | NEEDS VERIFICATION |
| National ID correction workflow | NEEDS VERIFICATION |
| Identity history | NEEDS VERIFICATION |
| Profile activity history | NEEDS VERIFICATION |
| Profile audit events | NEEDS VERIFICATION |
| Profile-related notifications | NEEDS VERIFICATION |

The status of a feature must not be upgraded to IMPLEMENTED merely because:

- A specification exists.
- A frontend control exists.
- An API endpoint exists.
- A database table exists.
- A build succeeds.

Verification requires relevant code inspection, database inspection, API tests, authorization tests, security tests and workflow evidence.

The authoritative project implementation status is maintained in:

`PROJECT-IMPLEMENTATION-STATUS.md`

---

## 11. Related Documents

This document must be maintained consistently with:

1. `MASTER-DECISION-REGISTER.md`
2. `OPEN-DECISIONS-REGISTER.md`
3. `AUTH.md`
4. `UAC-MATRIX.md`
5. `REGISTRATION-TO-USER-LIFECYCLE-SPEC.md`
6. `JMV2-002-ORGANIZATION-STRUCTURE-GOVERNANCE.md`
7. `AUDIT-NOTIFICATION-SPEC.md`
8. `DASHBOARD-NAVIGATION-SPEC.md`
9. QA documents under `qa/`

Document responsibilities:

| Document | Responsibility |
|---|---|
| AUTH | Authentication, credentials, OTP and identity verification |
| UAC Matrix | Roles, access levels, permissions and scope |
| Registration-to-User Lifecycle | Registration, account activation, account status and recovery |
| JMV2-001 | Personal profile, residential address and contact identity |
| JMV2-002 | Organizational structure and placement governance |
| Audit-Notification | Audit and notification architecture |
| Dashboard-Navigation | Dashboard and navigation behaviour |

Where a conflict exists, the approved decision record and relevant authoritative specification must be consulted.

Unresolved policy matters must remain open in `OPEN-DECISIONS-REGISTER.md`.

---

## 12. Working Rules

1. Do not create a new user account for an ordinary profile update.
2. Do not change `user_id` through profile or identity maintenance.
3. Do not treat every profile field as editable by every access level.
4. Do not expand the LIMITED allowlist beyond the four approved fields.
5. Do not allow frontend-only enforcement.
6. Do not treat an unverified email or phone as a verified identity.
7. Do not reuse OTPs across unrelated transactions.
8. Do not assign a Mohallah by guessing.
9. Do not treat residential address as organizational membership.
10. Do not delete historical address or identity records without an approved retention process.
11. Do not change National ID through ordinary profile update.
12. Do not expose full identity information unnecessarily.
13. Do not allow profile changes to reactivate DISABLED or SUSPENDED accounts.
14. Do not allow profile changes to assign roles or grant FULL access.
15. Do not treat WhatsApp notifications as proof that WhatsApp OTP authentication is implemented.
16. Do not mark a feature IMPLEMENTED without verification evidence.
17. Do not duplicate detailed account lifecycle rules already maintained in the Lifecycle specification.
18. All sensitive profile and identity changes must be auditable.
19. V1 must remain unaffected by V2 profile requirements.
20. Unresolved matters must remain explicitly recorded as pending.

---

## Document Control

**Document ID:** JMV2-001  
**Version:** 1.3  
**Status:** Requirements Baseline — For Review  
**Repository Path:** `v2/docs/JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md`

**Implementation Notice:**

This document does not authorize code changes, database migrations, production deployment or automatic modification of existing user records.

**End of Document**
