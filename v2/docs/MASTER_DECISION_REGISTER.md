# JuhudManager V2 — Master Decision Register

| Atribut | Maklumat |
| :--- | :--- |
| **Document ID** | `JMV2-MDR-001` |
| **Version** | `v4.2` |
| **Date** | 29 November 2026 |
| **Status** | 🟡 *Working Baseline — Consolidated for Review* |

---


## 1. Purpose

This document is the central register of approved and provisional decisions for JuhudManager V2.

It establishes a consistent reference for:

- Functional requirements.
- Account and access governance.
- Organization structure.
- Syukbah management.
- Jemaah and Takaza management.
- KAWAIF and TAFAKUT.
- Amer and Supervisor appointments.
- Participation, withdrawal, removal, appeal and transfer.
- Percha, Kharguzari and operational activities.
- Reporting and Annual Archive.
- Audit and notification requirements.

This register must be read together with the Open Decisions Register and relevant module specifications.

A requirement being documented does not mean it has already been implemented.

Implementation status must be supported by verified source code, tests and deployment evidence.

## 2. Decision Status

| Status | Meaning |
|---|---|
| CONFIRMED | Agreed decision and usable as a V2 requirement |
| PROVISIONAL | Temporary agreed direction with limitations |
| PENDING | Decision has not been finalized |
| TBD | Details have not yet been specified |
| ON HOLD | Implementation or workflow is deferred |
| NOT IMPLEMENTED | Requirement exists but implementation is incomplete |
| NEEDS VERIFICATION | Implementation or deployment evidence is insufficient |

Only decisions recorded as CONFIRMED may be treated as approved requirements without additional qualification.

PROVISIONAL decisions must retain their limitations.

PENDING, TBD and ON HOLD matters must not be treated as settled requirements.

---


## 3. Account, Identity and Authentication

### 3.1 Separation of Concepts

The following must remain separate:

- User identity.
- Ahbab profile.
- Login credentials.
- Registration status.
- Account status.
- Access level.
- User role.
- Jemaah membership.
- Takaza participation.
- Appointment and delegated responsibility.

One concept must not automatically determine another.

Registration status, account status, access level and role must be evaluated independently.

### 3.2 Account Status and Access Level

Confirmed account statuses:

- `ACTIVE`
- `DISABLED`
- `SUSPENDED`

Confirmed access levels:

- `PUBLIC`
- `LIMITED`
- `FULL`

Rules:

- Registration status is separate from account status.
- Access level is separate from account status.
- Role is separate from access level.
- A `DISABLED` or `SUSPENDED` account must not receive access merely because its stored access level is `LIMITED` or `FULL`.
- `LIMITED` must not override account disablement or suspension.
- Access authorization must be enforced by the backend.


### 3.3 Registration Methods

**Decision: CONFIRMED — TWO REGISTRATION METHODS**

V2 supports two registration methods. The method is determined by whether the applicant has an email address that can be verified.

#### Method A — Email-Based Self-Registration

Method A is for an applicant who has an email address that can be verified.

Rules:

- The applicant may self-register using email.
- Email ownership must be verified through OTP.
- WhatsApp or phone number is not mandatory.
- National ID may be collected and verified later through the applicable identity-verification workflow.
- Successful email OTP verification does not automatically establish the applicant's full identity.
- Successful email verification does not automatically grant FULL access.
- Identity verification, registration approval, account activation and role/access assignment are separate decisions and processes.
- The exact account activation sequence for Method A remains PENDING and must not be assumed to be identical to Method B.

#### Method B — Registration without a Verifiable Email

Method B is for an applicant who does not have an email address that can be verified.

Rules:

- National ID is used as the principal registration identity.
- A phone number or WhatsApp account is optional.
- An applicant is not required to provide an email address or phone number to retain an account.
- The applicant's identity must be verified before registration approval.
- A submitted National ID value alone does not establish rightful identity ownership.
- Method B supports face-to-face and remote identity verification.
- Verification may be conducted by a Country Admin or an officially appointed Registration Officer.
- A Registration Officer may act only within the documented appointment scope.
- Registration approval remains with an Admin who has the appropriate authority.
- Identity verification and registration approval must be recorded as separate steps.

**Remote Verification and Video Evidence**

Remote verification may use live video or submitted video/evidence.

Rules:

- Video is not mandatory for every Method B applicant.
- The verification officer assesses whether video evidence is necessary.
- The officer must record the reason why video evidence is required.
- The applicant must be informed of the purpose.
- The requirement for video evidence is subject to approval by an Admin with the appropriate authority.
- If the applicant cannot provide video evidence, the Admin may consider an alternative verification method.
- Video evidence must not automatically approve an applicant or establish account activation.
- Video evidence handling, access, security and retention remain subject to the applicable privacy and evidence policy.

**Method B Approval and Activation Sequence**

After the minimum identity verification requirements are satisfied and an authorized Admin approves the registration:

1. The system creates the applicant's account.
2. The user receives a one-time activation code.
3. Where the applicant has no usable contact channel, the activation code may be handed over securely in person.
4. The user uses the activation code to activate the account and privately establish their own password.
5. Admin must not see, choose or set the user's permanent password.
6. After successful activation, the account starts with account status `ACTIVE` and access level `LIMITED`.
7. Admin subsequently reviews and assigns the appropriate role and access level through the applicable authorization process.

`ACTIVE + LIMITED` is a restricted starting state. It does not grant FULL or operational access.

The one-time activation code's expiry, retry limits, secure reissue and delivery controls remain subject to detailed specification.

#### Separation of Registration Decisions

The following are separate and must not be treated as one automatic action:

- Identity verification.
- Registration approval.
- Account creation.
- Account activation.
- Password establishment.
- Role assignment.
- Access-level assignment.

No single successful step automatically completes the remaining steps unless an explicitly approved workflow states otherwise.

#### Common Registration Requirements

Both methods must:

- Detect an existing eligible incomplete registration before creating another.
- Guide the applicant to resume an existing registration where appropriate.
- Avoid silently creating duplicate accounts or identity records.
- Display registration progress and the next required action.
- Mask sensitive identity information.
- Handle repeated submissions and network retries safely.
- Preserve registration and identity history.
- Apply rate limits to registration and applicable verification operations.
- Avoid revealing another person's registration or identity information.
- Support an authorized process for correcting identity information and resolving conflicting claims.

The applicant must not be required to provide an email address or phone number merely to retain an account under Method B.


### 3.4 Duplicate Identity and Identity Ownership

**Decision: CONFIRMED — NO FIRST-REGISTRATION PRIORITY**

The system must detect identity conflicts involving National ID, email and WhatsApp.

The earliest registration timestamp must not automatically determine rightful identity ownership.

Rules:

- Conflicting claims must be flagged for authorized Admin investigation.
- Ownership must be determined through evidence-based verification.
- The system must not automatically transfer an identity claim between accounts.
- The system must not disclose another claimant's personal information.
- Original identity claims and relevant history must be preserved.
- Investigation, decision, actor, reason and timestamp must be recorded.
- Duplicate submission by the same user must be distinguished from a conflict involving different claimants.

No automatic ownership decision may be inferred from registration order.

### 3.5 OTP, Reservation and Password Baseline

Confirmed authentication requirements:

| Item | Requirement |
|---|---|
| OTP length | 6 digits |
| OTP validity | 5 minutes |
| Maximum verification attempts | 5 |
| Resend cooldown | 60 seconds |
| Email identity reservation | 15 minutes |
| Minimum password length | 12 characters |
| Session idle timeout | 30 minutes |
| Maximum session lifetime | 12 hours |

OTP must be bound to its intended transaction and purpose.

An OTP issued for registration must not be accepted for Password Reset or another unrelated operation.

Email identity reservation and registration draft expiry are separate controls.

The configured registration draft expiry currently has a default of 30 days and a permitted configuration range of 1–365 days. The setting applies to new drafts; existing drafts retain their original expiry.

This configuration baseline must not be interpreted as approval to release every identity claim when a draft expires.

### 3.6 Registration Resume, Expiry and Identity Release

**Decision: CONFIRMED — EXPIRY DOES NOT AUTOMATICALLY RELEASE NATIONAL ID OR WHATSAPP**

The system must support safe resumption of eligible incomplete registrations.

The user should be able to understand:

- Whether an incomplete registration exists.
- Which stages have been completed.
- Which information remains outstanding.
- The next permitted action.
- Applicable expiry information.

Sensitive information must be masked.

#### Registration Expiry

Registration draft expiry and identity reservation expiry are separate lifecycle events.

The system must:

- Prevent expired drafts from being resumed as active drafts.
- Process expiry safely and idempotently.
- Preserve required registration and audit history.
- Record relevant expiry and cleanup events.
- Apply the configured expiry policy without silently changing existing draft expiry.

#### Identity Release

Expiry must not automatically release National ID or WhatsApp claims.

Such claims remain protected until released through an authorized workflow.

Any authorized release must record:

- Identity claim and associated account.
- Previous claim or verification status.
- Actor performing the release.
- Date and time.
- Reason and supporting basis.
- Related approval or investigation, where applicable.

Email reservation expiry follows its own lifecycle rules. It must not cause unrelated National ID or WhatsApp claims to be released.

#### Cleanup and Retention

Cleanup must distinguish:

- Expired registration drafts.
- Expired OTP requests.
- Expired email reservations.
- National ID and WhatsApp claims.
- Idempotency records.
- Audit and security history.

Production registration and identity records must not be bulk-deleted during initial investigation or routine expiry processing.

Permanent user-record removal is a separate restricted process and must not be treated as ordinary cancellation or expiry cleanup.

**Retention periods requiring further approval remain PENDING/TBD.** No unapproved retention duration may be invented or treated as confirmed.


### 3.7 LIMITED Access

**Decision: CONFIRMED — RESTRICTED BASIC-PROFILE ACCESS**

LIMITED is a restricted access level. It may be used for an eligible authenticated user whose account is active but whose registration, identity verification, review or access assignment is not yet complete.

`LIMITED` does not override account status. A `DISABLED` or `SUSPENDED` account must not obtain access through LIMITED.

#### Permitted Actions

An eligible user with `ACTIVE + LIMITED` may:

- View their own basic profile.
- Update only the following basic profile fields:
  - Date of Birth.
  - Gender.
  - Marital Status.
  - Employment Status.
- View their own applicable account or registration status.
- View relevant notifications concerning their own account or registration.

The four fields above are the complete ordinary LIMITED profile-editing allowlist.

#### Prohibited Actions

Ordinary LIMITED access does not permit:

- Full Name editing.
- Residential Address editing.
- Profile Photo editing.
- National ID or Passport editing.
- Ordinary email editing.
- Ordinary phone or WhatsApp editing.
- Password or credential management, except through a separately authorized authentication workflow.
- Session or token management.
- Operational module access.
- Access to another user's profile or records.
- Administrative functions.
- Registration-management actions reserved for Admin.
- Takaza, Jemaah, Syukbah, KAWAIF or TAFAKUT operations.
- Role or access-level assignment.

Email and phone/WhatsApp changes require their respective identity verification workflows.

National ID corrections require an authorized identity-verification process.

#### Backend Enforcement

Backend enforcement is mandatory:

- Authenticate the requesting user.
- Confirm that the account status permits access.
- Confirm the user's current registration status and LIMITED eligibility.
- Confirm ownership of the target profile.
- Enforce the four-field allowlist.
- Reject unauthorized changes to identity, credentials, role, access level and account status.
- Record relevant profile changes and audit information.

Frontend menu hiding alone is insufficient.

The backend eligibility rules and frontend controls must be consistent.

#### Under Review and Limited

An eligible account with registration status `UNDER_REVIEW`, account status `ACTIVE` and access level `LIMITED` may update only the four approved fields while awaiting review.

This permission does not grant access to operational modules or administrative functions.

An account that is `DISABLED` or `SUSPENDED` must not use this exception.

#### Method B Initial Access

After successful Method B activation, the account starts as:

- Account status: `ACTIVE`.
- Access level: `LIMITED`.

The subsequent role and access review is a separate Admin process.

`ACTIVE + LIMITED` must not be interpreted as FULL access or automatic assignment of an operational role.


### 3.8 Login and Sessions

Confirmed session requirements:

- Idle timeout: 30 minutes.
- Maximum session lifetime: 12 hours.

Rules:

- Every authenticated request must evaluate current account status, access level, role and applicable administrative scope.
- Authentication success does not automatically authorize operational access.
- Backend authorization is mandatory.
- Revoked sessions and tokens must not be reusable.
- Account disablement or suspension must trigger the applicable session and token termination controls.

### 3.9 Password Reset

**Decision: REQUIRED — NOT YET IMPLEMENTED**

Password Reset / Forgot Password is a required V2 feature.

Approved direction:

1. User requests Password Reset using the registered and verified email.
2. System sends a six-digit OTP.
3. OTP follows the existing five-minute validity, five-attempt maximum and sixty-second resend cooldown.
4. OTP must be bound to the Password Reset transaction.
5. User verifies the OTP.
6. User establishes a new password of at least twelve characters.
7. All existing sessions and authentication tokens are revoked.
8. System records an audit event.
9. System sends a security notification.

If the user no longer has access to the verified email, recovery must use a separate Admin-assisted recovery process.

Password Reset must not:

- Reactivate a `DISABLED` account.
- Reactivate a `SUSPENDED` account.
- Change account status.
- Change access level or roles.
- Restore revoked sessions or tokens.
- Bypass identity verification or account review.

Admin-assisted recovery is a separate controlled process and must not be treated as ordinary Password Reset.

Until implementation and testing are complete, the feature status remains `NOT IMPLEMENTED`.

Password Reset is required for V2 but is outside the implementation scope of Issue #11.

### 3.10 Email Change

Email change requires verification of the new email address through OTP.

Rules:

- Email change uses a separate identity-change workflow.
- Ownership of the new email must be verified.
- Previous identity history must be preserved.
- Unauthorized identity replacement must be prevented.
- Actor, verification result and relevant timestamps must be recorded.
- Email change must not automatically reactivate an account.

Email change eligibility may include `ACTIVE`, `LIMITED` and `DISABLED` accounts, subject to the applicable verification requirements.

Email change is not ordinary LIMITED profile editing.


### 3.10A Method A Registration Verification Assistance

**Decision: CONFIRMED — SEPARATE ADMINISTRATIVE REGISTRATION ASSISTANCE PROCESS**

JuhudManager V2 shall provide a controlled administrative assistance process for eligible Method A / LEGACY applicants who cannot complete their original email verification.

This process is named **Bantuan Penyelesaian Pendaftaran Method A**.

It is separate from Admin-Assisted Account Recovery under ODR-016.

#### Eligibility

The current approved scope is limited to:

- Registration method `METHOD_A` or `LEGACY`.
- Registration status `AWAITING_EMAIL_VERIFICATION`.
- Account status `DISABLED`.
- No active password credential.
- Admin authorization and applicable country or organizational scope.

Method B, `PENDING_REVIEW`, `ACTIVE` and `SUSPENDED` accounts are excluded.

#### Assessment

The Admin must record one of two assessment paths:

- `CORRECTION_REQUIRED`
- `NO_CORRECTION_REQUIRED`

Identity correction and applicant ownership verification are separate actions.

Corrected identity records must remain `UNVERIFIED` until verified through the applicable identity-verification process.

The Admin must record the verification method, reason and outcome.

#### Approval

The current policy permits Single Admin Approval.

The same authorized Admin may open, assess, verify ownership and approve or reject the assistance case.

All actions must be audited.

Risk-Based Second Admin Approval may be considered as a future security enhancement. It is not mandatory for the current phase.

#### Waiting Period

The default waiting period for applicant-provided information is 14 days.

The period must be configurable. An authorized Admin may extend it with a recorded reason while the case is awaiting information.

Reminders should be sent before expiry. Inactivity results in case expiry without deleting the original registration.

#### Replacement Email

After approval, the applicant may proceed to replacement-email verification.

The proposed token purpose is `METHOD_A_EMAIL_CHANGE`, subject to technical verification of the existing token mechanism.

The new email must be verified through OTP before it becomes `VERIFIED`.

Assistance approval must not automatically:

- Verify the new email.
- Verify National ID or WhatsApp.
- Activate the account.
- Set or replace a password.
- Assign a role or access level.
- Reactivate a disabled or suspended account.

After successful email verification, the registration continues through the applicable Method A lifecycle. The exact status transition must be reconciled with the implementation and lifecycle specification.

#### Case Governance

Assistance case status must be separate from registration and account status.

Only one active assistance case may exist for a registration.

All case transitions, Admin actions, decisions and relevant identity changes must be audited.

Conflicting email or identity claims must not be transferred automatically. Unresolved conflicts prevent approval.

#### Relationship to ODR-016

ODR-016 remains OPEN and separate. It covers existing users who cannot access their registered or verified email and require account or credential recovery.

This decision does not resolve ODR-016 and must not be used as a substitute for that recovery process.

Detailed workflow requirements are maintained in:

`METHOD-A-REGISTRATION-VERIFICATION-ASSISTANCE-SPEC.md`

**Implementation status:** Policy confirmed; technical design and implementation require further review.


### 3.11 Account Disablement

When an account becomes `DISABLED`:

- Login is blocked.
- Active sessions are terminated.
- Existing tokens are revoked.
- The action is audited.
- Relevant notifications are sent.
- Applicable appeal and review procedures remain available.
- LIMITED access cannot override the disabled state.

Disablement must not automatically delete the user, profile, identity history or audit history.

### 3.12 Reactivation

Reactivation requires a separate authorized workflow.

Requirements:

- A new password must be established.
- The previous password cannot be reused.
- Old sessions remain revoked.
- Reactivation must be audited.
- No automatic reactivation is permitted.

Password Reset, OTP verification and email change do not constitute account reactivation.

### 3.13 Account Appeal

Confirmed rules:

- One appeal is available for each disable action.
- Reviewer must have higher or wider authority than the original actor.
- Original actor cannot review the appeal.
- Appeal approval does not automatically reactivate the account.
- Approval permits a separate reactivation workflow.
- Rejection leaves the account `DISABLED`.
- A subsequent new disable action creates a new appeal opportunity.

### 3.14 Authentication Features Not Yet Implemented or Requiring Verification

The following must not be represented as implemented without verified source code, tests and deployment evidence:

- Password Reset.
- Admin-assisted account recovery.
- Complete National ID-based registration route.
- Complete email-only registration route with optional later identity claims.
- Complete Admin identity-verification and approval workflow.
- Complete identity-conflict investigation workflow.
- Complete registration cancellation and permanent-removal workflows.
- WhatsApp OTP — implementation status requires verification.
- Two-factor authentication.

Passport-based login remains PENDING.

### 3.15 Issue #11 — Registration Lifecycle Safeguards

**Decision: REQUIRED — IMPLEMENTATION AND ACCEPTANCE EVIDENCE PENDING**

Issue #11 addresses duplicate and abandoned registrations.

Its scope includes:

- Audit of registration, identity reservation, duplicate detection, OTP, resume, cancellation and expiry.
- Detection of an existing incomplete registration before creating another.
- Safe resume guidance.
- Registration progress and next-action messaging.
- Idempotent handling of repeated submissions, network retries and OTP resend where appropriate.
- Defined expiry and retention policy.
- Safe cleanup and preservation of audit history.
- Privacy protection against identity-registration disclosure.
- Rate limiting and regression testing.

Issue #11 must not be considered complete until:

- Registration lifecycle audit is completed.
- Duplicate scenarios are reproduced in tests.
- Backend duplicate detection and resume safeguards are implemented.
- Repeated submission and OTP resend behavior is tested.
- Progress messaging is improved.
- Expiry and retention policy is documented and agreed.
- Safe cleanup strategy is defined and tested.
- Privacy and rate limits are tested.
- Regression tests pass.
- Documentation and deployment evidence are recorded.

Production data must not be bulk-deleted during the initial investigation.

Issue #11 does not automatically complete Password Reset, Admin-assisted recovery or every other authentication feature.

### 3.16 Implementation Status Principle

A documented decision does not prove that its corresponding feature has been implemented.

Implementation status must be supported by:

- Verified source code.
- Relevant automated and regression tests.
- Database and migration evidence where applicable.
- Deployment evidence.
- Operational verification where required.

Where evidence is incomplete, status must remain `NOT IMPLEMENTED` or `NEEDS VERIFICATION`, as appropriate.


### 3.17 Registration Management Dashboard Indicators

**Decision: CONFIRMED — THREE REGISTRATION COUNTERS**

The Admin Dashboard must provide three small registration counter indicators:

1. `Pending`
2. `Require Attention`
3. `Awaiting Identity Verification`

#### Counter Behaviour

- Each counter represents its own qualifying registration category.
- Categories may overlap. The three counts must not be added together as if they represent mutually exclusive registrations.
- Selecting a counter opens Registration Management with the corresponding category filter applied.
- The filtered view must show the registrations that qualify for the selected category.
- The counter must reflect actual database records. Dummy or hard-coded counts are not permitted.

#### Administrative Scope

Counter results and filtered records must respect the authority of the current user:

- `SUPER_ADMIN`: global scope, subject to authorized system access.
- Country `ADMIN`: assigned country scope.
- Appointed Registration Officer: documented appointment scope.

A user must not obtain registration information outside their authorized scope by using Dashboard counters or filters.

#### Data and Error Handling

- Counts must be derived from current registration data.
- Relevant registration state changes must be reflected in the counters.
- A data retrieval failure must be displayed as an error state.
- A retrieval failure must not be represented as a zero count.
- Records requiring attention must remain discoverable through Registration Management.
- Counter selection must not bypass Registration Management authorization.

The precise qualifying conditions for each category must be defined consistently in the Registration Management specification and backend query rules.

Applicant-facing Registration Status Tracking is a separate function and must not be confused with these Admin Dashboard counters.


---

## 4. Organization Structure and Governance

### 4.1 Administrative Scope

- `SUPER_ADMIN` has global system administration scope.
- Country `ADMIN` has administrative scope within the assigned country.
- System administration authority is distinct from organizational leadership authority.

### 4.2 Country and Markaz Relationships

Markaz Negara may supervise Negara Naungan.

However:

- Country records remain separate.
- Supervisory relationships do not merge country records.
- Country identity and ownership remain independently identifiable.

### 4.3 Organizational Leadership

Confirmed principles:

- One Chief Admin per organizational level.
- One or more Deputies may be appointed.
- `Faisalah` is the title of the Chief Admin of Markaz Negeri.

The following administrative functions remain distinct:

- Admin Markaz.
- Admin Syukbah.
- Admin Takaza.

Their permissions must not automatically overlap.

### 4.4 Cross-Organization Support

Cross-organization support requires:

1. Consent from both relevant Chief Admins.
2. Clearly defined task.
3. Clearly defined scope.
4. Start date.
5. End date.
6. Auditable record.

### 4.5 Unresolved Governance Decisions

The final Markaz Negara governance model remains OPEN.

The alternatives are:

- Amer Negara as final authority; OR
- Ahli Syura with Faisalah as final authority.

Neither option is approved as the final model.

Country-specific organization hierarchy also remains OPEN.

Refer to the Open Decisions Register.

---

## 5. Syukbah Management

### 5.1 Syukbah Structure

Syukbah is a work and administrative structure separate from the organization hierarchy.

Global Baseline Syukbah:

- Managed by SUPER_ADMIN.
- Provides a common baseline for countries.
- Does not require every baseline Syukbah to be activated in every country.

Additional country-specific Syukbah may be established subject to an approval process that remains OPEN.

### 5.2 Syukbah Administration

- One Admin Syukbah per Syukbah.
- One or more Deputies may be appointed.
- Admin Syukbah automatically becomes Moderator in the discussion space of their own Syukbah.
- Admin Syukbah may appoint or remove moderators.

**Admin Syukbah Eligibility and TAFAKUT**

The eligibility requirements for appointment as Admin Syukbah remain OPEN under ODR-012.

The following matters require a separate confirmed decision:

- Required Ahbab status.
- Required experience or KAWAIF qualifications.
- TAFAKUT type and round requirements.
- Appointment authority.
- Additional organizational approval.
- Appointment duration and renewal conditions.
- Additional qualifications for specific Syukbah categories.

The TAFAKUT process defined in Section 7 is the established process for the applicable Takaza assessment context. It must not automatically be assumed to apply to Admin Syukbah appointments.

No specific TAFAKUT type, assessor count, assessment round or approval procedure for Admin Syukbah may be inferred until ODR-012 is resolved.

### 5.3 Moderator Permissions

Moderator may:

- Publish comments.
- Delete other users' comments.
- Perform soft deletion with audit history.

Moderator may not:

- Edit another user's comment.
- Hide comments.
- Pin comments.
- Unpin comments.

Users may delete their own comments.

CMS remains separate from the discussion module.

Discussion content is not automatically official CMS content.

### 5.4 Syukbah Deputy and Acting Authority

The detailed delegation rules remain OPEN.

No additional acting authority may be inferred from the Deputy title alone.

Refer to the Open Decisions Register.

---

## 6. Jemaah and Takaza

### 6.1 Separate Membership and Participation

Jemaah membership and Takaza participation are separate records.

V1 Project Member records map to V2 Takaza Participation where relevant.

V2 must not introduce a separate Project Member entity.

### 6.2 Takaza Structure

Only two levels are permitted:

- Main Takaza.
- Sub Takaza.

Rules:

- Maximum two levels.
- Sub Takaza cannot have children.
- Main and Sub must belong to the same country.
- Main and Sub lifecycles are independent.
- No automatic cascade between Main and Sub.
- Takaza must not be physically deleted.

### 6.3 Takaza Status

Permitted statuses:

- `DRAFT`
- `RELEASED`
- `ACTIVE`
- `ON_HOLD`
- `COMPLETED`
- `CANCELLED`

Admin may create, verify and activate Main or Sub Takaza without requiring SUPER_ADMIN.

Incomplete Amer, participant or Supervisor setup may be allowed where policy permits, with warnings displayed.

### 6.4 Participation Methods

The system supports four configurable methods:

1. `AUTOMATIC_INCLUSION`
2. `VOLUNTARY_APPLICATION`
3. `ADMIN_NOMINATION`
4. `DIRECT_ASSIGNMENT`

Methods may be combined within one Takaza.

**Automatic Inclusion**

- Creates a candidate record.
- Candidate status is `PENDING_ADMIN_CONFIRMATION`.
- Admin confirmation is required before participation becomes effective.
- Existing Jemaah members at Main Takaza formation also require confirmation.
- Ahbab joining a Jemaah after Takaza becomes ACTIVE also require Admin confirmation.

**Voluntary Application**

Ahbab submits an application.

Admin makes the final participation decision.

For Sub Takaza, Ahbab consent is required. TAFAKUT applies where required by the applicable eligibility criteria.

**Admin Nomination**

Admin nominates an Ahbab.

Ahbab consent is required.

For Sub Takaza, TAFAKUT applies where required.

**Direct Assignment**

Direct Assignment is supported as a configurable method.

Its consent and TAFAKUT requirements remain OPEN.

It must not be assumed to bypass normal safeguards.

**Configuration Changes**

After Takaza becomes RELEASED or ACTIVE:

- Changes apply to new participation candidates.
- Changes apply to undecided applications.
- Existing confirmed participants are not automatically affected.
- Historical configuration must remain traceable.

### 6.5 Amer Appointment

Every Main and Sub Takaza has its own Amer.

The following rule is mandatory:

The Amer candidate must already be a confirmed participant in the same Takaza before the appointment becomes effective.

If the candidate is not yet a confirmed participant, participation must first be resolved through the normal process.

Appointment may occur before the official Takaza start date. It does not need to wait until Takaza becomes ACTIVE.

Both Admin and candidate consent are required.

No separate Amer TAFAKUT is required where valid prior TAFAKUT exists. Suitability may be included in the next TAFAKUT round.

### 6.6 Amer Appointment Duration

- Appointment has start and end dates.
- Normally aligned with Takaza duration.
- Admin may shorten the appointment.
- Admin may extend the appointment.
- Admin may end the appointment early.
- These changes do not alter Takaza dates or status.
- All changes must be audited.

If Amer appointment expires while Takaza remains ACTIVE:

- Amer role ends.
- Admin is notified.
- Takaza remains ACTIVE unless separately changed.

### 6.7 Amer Replacement

Admin may replace Amer before appointment expiry.

Requirements:

- Reason must be recorded.
- Justification from at least one other Admin is required.
- Second Admin provides justification only.
- Second Admin does not have veto authority.
- Managing Admin makes the final decision.
- Previous appointment history remains available.

### 6.8 Supervisor

Supervisor appointment is PROVISIONAL.

Current provisional direction:

- Admin and selected person must consent.
- Appointment duration temporarily follows Amer principles.
- Admin may shorten, extend or end the appointment early.
- Appointment changes do not alter Takaza dates or status.
- Changes must be audited.
- Existing TAFAKUT information may be considered.
- A separate TAFAKUT is not required under the current provisional direction.

The following remain OPEN:

- Whether Supervisor must be a confirmed participant.
- Supervisor authority and scope.
- Whether Supervisor may approve or reject operational decisions.
- Whether Supervisor may access participant records or reports.
- Whether Supervisor may act on behalf of Amer or Admin.
- Whether special delegation or additional eligibility requirements apply.

No special permissions may be assumed.

---

## 7. KAWAIF and TAFAKUT

### 7.1 KAWAIF

KAWAIF is a separate Ahbab qualification and experience record.

Rules:

- Ahbab may submit information.
- Ahbab may edit information pending Admin verification.
- Admin may add or update missing or outdated information.
- Source and basis must be recorded.
- Old and new values must be preserved.
- Actor and timestamp must be recorded.
- Higher or wider-scope Admin controls categories, criteria, scoring and eligibility.

KAWAIF is reference data and is not itself a TAFAKUT decision.

### 7.2 TAFAKUT Assessors

Each TAFAKUT assessment round requires exactly two independent Admin assessors.

Assessors must work independently.

Assessors must not see each other's submitted assessment before both have submitted.

Submitted assessment records are immutable.

Reassessment creates a new assessment record.

An assessor must not overwrite or alter another assessor's submitted assessment.

### 7.3 Initial Assessment Decision Rules

The initial two-assessor decision matrix is:

| Assessor 1 | Assessor 2 | Assessment Outcome |
|---|---|---|
| PASS | PASS | PASS |
| FAIL | FAIL | FAIL |
| PASS | FAIL | Third Admin required |
| FAIL | PASS | Third Admin required |

Rules:

- PASS + PASS produces an assessment outcome of PASS.
- FAIL + FAIL produces an assessment outcome of FAIL.
- Any disagreement requires a third Admin.
- The authorized higher or wider-scope Admin appoints the third Admin.
- The third Admin's involvement must be recorded in the assessment decision history.
- Original assessor submissions remain unchanged.

The third Admin disagreement process must not be confused with a subsequent additional assessment round.

### 7.4 Additional Assessment Rounds

Where an additional assessment round is required:

- Exactly two assessors are assigned for that round.
- Both assessors must be new to the candidate's previous assessment rounds.
- An assessor who previously assessed the same candidate must not be reused in a subsequent additional round.
- Higher or wider-scope Admin appoints the assessors.
- Previous assessments and decisions remain preserved.
- Additional rounds may continue under applicable rules.
- There is no fixed maximum number of assessment rounds.

The third Admin required to resolve an initial disagreement and the two new assessors assigned to a subsequent additional round are distinct workflow requirements.

They must not be merged or confused.

### 7.5 Assessor Appointment and Replacement

Higher or wider-scope Admin appoints assessors.

If an assessor cannot continue:

- Replace the assessor.
- Do not restart the whole assessment.
- Preserve completed assessment work.
- Preserve the original assessor assignment and replacement history.

A replacement must not invalidate completed independent assessment work unless a separate authorized decision explicitly requires otherwise.

### 7.6 Final Managing Admin Decision

The Managing Admin may make a final decision that differs from the assessment majority.

This authority is a separate decision layer from the independent assessor process.

Requirements:

- Managing Admin must have authority within the applicable administrative scope.
- Managing Admin may decide differently from the assessment majority.
- A written or recorded justification is mandatory whenever the final decision differs from the assessment majority.
- The final decision must be explicitly recorded as the Managing Admin's decision.
- The justification must be linked to the relevant TAFAKUT case and assessment records.
- Original assessor submissions and assessment outcomes must remain preserved.
- Final Admin decision must not overwrite, alter or delete assessor submissions.
- Decision history must identify the responsible Managing Admin and the decision date/time.

The existence of final decision authority does not remove the requirement for independent assessors, the third Admin disagreement process or new assessors in additional rounds.

### 7.7 TAFAKUT Process Status

- `SUSPEND` affects eligibility for participation.
- `ON_HOLD` pauses the process or decision.

Neither status changes account login, account status or profile status.

### 7.8 TAFAKUT Forms

Higher or wider-scope Admin controls:

- Form types.
- Templates.
- Template versions.
- Criteria.
- Questions.
- Question order.
- Input types.
- Additional questions.
- Form configuration.

Takaza Admin may select the form type and round but may not edit the approved template.

Every template change creates a new version.

Old versions remain retained and linked to the relevant assessment process.

### 7.9 TAFAKUT Data

Data sources:

- Automatically populated system, profile or activity data.
- Ahbab-entered data.
- Assessor-entered data.

Ahbab may review automatically populated data and request correction.

Source records must not be overwritten until Admin verification.

The system must identify the source of relevant information.

### 7.10 Submission

Ahbab may:

- Save draft.
- Resume draft.
- Edit before submission.

After submission, the form is locked.

Corrections after submission go through Admin.

Assessors normally submit their own assessments.

Admin may return an assessor form to DRAFT with a recorded reason.

### 7.11 Notifications

- Notify Ahbab when a form is opened.
- Notify Ahbab when a decision is made.
- Notify assessors when assigned.
- Use each user's language.
- No automatic reminders or mandatory deadlines at this baseline.

Ahbab may view comments and the final decision after completion.

No reply or feedback workflow is included.

---

## 8. Withdrawal, Removal, Appeal and Transfer

### 8.1 Withdrawal

- Ahbab may request withdrawal.
- Status becomes `WITHDRAWN` only after Admin records confirmation.
- Admin acknowledges and records a valid withdrawal request.
- Admin must not block or veto a valid withdrawal request.
- Confirmation is an operational recording step, not a power to deny the Ahbab's right to withdraw.
- Request date and confirmation date are recorded.
- Relevant Admin and Takaza references are retained.

### 8.2 Removal

Managing Admin may remove a participant at any time within the applicable authority and scope.

Requirements:

- Justification from at least one other Admin.
- Second Admin provides justification only.
- Second Admin has no veto.
- Managing Admin makes the final decision.
- Ahbab is notified with the reason.
- Decision and audit history are retained.

### 8.3 Appeal

- Appeal is reviewed by a higher or wider-scope Admin.
- Original decision-maker must not review their own decision appeal.
- Appeal does not automatically change participation status.
- Successful appeal may restore participation without a new participation process.
- Original removal record remains preserved.
- Denied appeal permits future normal reapplication and TAFAKUT where required.

### 8.4 Distinct Statuses

`WITHDRAWN` and `REMOVED` are different states.

They must not be treated as interchangeable.

Rejoining creates a new linked participation record.

Previous history must remain available.

### 8.5 Transfer

Transfer requires:

- Consent of relevant parties.
- New TAFAKUT for the receiving Takaza.
- Admin decision.
- New participation record.

Original participation record remains preserved.

---

## 9. Capacity

Capacity may be changed at any time.

If capacity is reduced below the existing participant count:

- Existing participants remain.
- No participant is automatically removed.
- System displays an over-capacity warning.
- New capacity applies to future participation decisions.
- No waiting list is required in the current baseline.

---

## 10. Events and Activities

Events are flexible and are not fixed to three.

Admin chooses event timing for each Takaza:

- Before start.
- Commencement.
- During Takaza.
- Before end.
- End date.

An existing Aktiviti Khidmat record may be reused.

Otherwise, Admin creates a new event.

Event and attendance belong to Takaza.

Attendance and remarks are separate from Takaza lifecycle status.

Event templates remain subject to future definition.

---

## 11. Percha and Kharguzari

### 11.1 Percha

Percha is generated after Bayan Hidayat.

Fields include:

- Percha number.
- Jemaah.
- Place.
- Halqah.
- Route.
- Destination.
- Bayan Hidayat date.
- Kharguzari.
- Bayan Wapsi date.
- End activities.

Admin proposes amendments.

A different Admin must approve or reject the amendment.

If rejected, original Percha remains unchanged.

Resubmission is allowed.

All versions and changes must be retained.

### 11.2 Kharguzari

Kharguzari is due one day before Bayan Wapsi.

Individual Kharguzari:

- Ahbab may record their own.
- Admin may record within authorized scope.
- Amer may access relevant records for reporting.

Original Kharguzari is immutable.

Follow-up comments are separate records.

Comment author may edit their own comment according to applicable rules.

---

## 12. Amer Report and Completion

Full Amer report is mandatory before Takaza completion.

If end activities are complete but Amer report is missing:

- Report status becomes `OVERDUE`.
- Takaza must not become `COMPLETED`.
- Amer remains responsible for submission.
- Admin may extend the due date.
- Original due date must be preserved.
- Every extension must be recorded.
- Extension does not automatically complete Takaza.
- Report remains OVERDUE until submitted.

---

## 13. Cancellation and Case Management

Cancellation creates a `Requires Attention` case automatically.

The case identifies:

- Affected Takaza.
- Affected Ahbab.

Cancellation does not automatically cancel each participant's participation.

Admin handles each affected participant individually.

Full Case Management workflow remains ON HOLD.

Only the minimum cancellation-related Requires Attention process is included in the current baseline.

---

## 14. Annual Archive

Admin may access prior-year records within authorized scope.

Ahbab may access archive records only for Takaza in which they participated, even if their current status is inactive.

Ahbab cannot access unrelated Takaza archive records.

Statistics include:

- Main Takaza count.
- Sub Takaza count.
- Participant counts and statuses.
- Takaza count by year and status.

Filters:

- Country.
- Year.
- Status.

Main Takaza filter remains OPEN/TBD.

No PDF or Excel export is included in this baseline.

Archive is automatic by default.

Admin may add information, subject to audit.

Correction policy remains OPEN by data type and scope.

Archive changes must not silently rewrite original operational transactions.

---

## 15. Annual Summary

Admin Notes / Annual Summary is separate from operational records.

Summary levels:

- Country overall.
- Each Main Takaza.
- Each Sub Takaza.

Normally prepared after completion.

Interim summaries may be prepared while Takaza is active.

Statuses:

- `DRAFT`
- `INTERIM`
- `FINAL`

Summary status is independent of Takaza status.

Summary contains statistics and commentary.

Attachments are not included in this baseline.

---

## 16. Notifications and Audit

Notifications use each user's language.

No automatic reminders or mandatory deadlines are required unless separately approved.

Audit records preserve, where applicable:

- Previous value.
- New value.
- Actor.
- Timestamp.
- Reason or justification.
- Relevant approval.
- Related record references.
- Previous and resulting status.

Important auditable actions include:

- Account and role changes.
- Organization assignments.
- Takaza creation and lifecycle changes.
- Participation decisions.
- Withdrawal, removal and appeal decisions.
- KAWAIF updates and verification.
- TAFAKUT assessor assignments and submissions.
- TAFAKUT disagreement and additional-round history.
- Final Managing Admin decision.
- Mandatory justification for a final decision that differs from the assessment majority.
- Amer and Supervisor appointments.
- Percha amendments.
- Activity and attendance records.
- Archive amendments.

Ordinary operational history must not be deleted.

A final Managing Admin decision must be retained separately from assessor submissions and assessment outcomes.

The system must identify the managing Admin, decision date/time, final decision and linked assessment records.

---

## 17. Separate Publication Module

Juhud Reports is a separate publication module.

It must not be conflated with:

- Takaza operational reports.
- Amer reports.
- Individual Kharguzari.
- Annual Archive.
- Annual Summary.

---

## 18. Related Documents

### Governance and Decision Records

- `MASTER_DECISION_REGISTER.md`
- `OPEN_DECISIONS_REGISTER.md`
- `REPOSITORY_DISPOSITION.md`

### Authentication, Registration and Authorization

- `AUTH.md`
- `UAC_MATRIX.md`
- `REGISTRATION-TO-USER-LIFECYCLE-SPEC.md`
- `ISSUE-11-REGISTRATION-LIFECYCLE.md`
- `METHOD-A-REGISTRATION-VERIFICATION-ASSISTANCE-SPEC.md`

### Module Specifications

- `JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md`
- `JMV2-002-ORGANIZATION-STRUCTURE-GOVERNANCE.md`
- `JMV2-003-SYUKBAH-MANAGEMENT.md`
- `JMV2-004-TAKAZA-MANAGEMENT.md`
- `MODULE_REQUIREMENTS.md`

### Supporting Specifications

- `AUDIT_NOTIFICATION_SPEC_V2.md`
- `DASHBOARD_NAVIGATION_SPEC_V2.md`

### Implementation and Quality Assurance

- `V2_IMPLEMENTATION_STATUS.md`
- `qa/README.md`
- `qa/ACCEPTANCE-CRITERIA.md`
- `qa/TEST-PLAN.md`
- `qa/TEST-CASE-CATALOG.md`
- `qa/TEST-EXECUTION-LOG.md`

### System-Level Design

- `docs/SYSTEM_REALIGNMENT_DESIGN.md`
- 
---

## 19. Change Control

When an approved decision changes:

1. Update this register.
2. Update the Open Decisions Register where relevant.
3. Update affected module specifications.
4. Update UAC and Dashboard specifications where relevant.
5. Update implementation status and roadmap.
6. Identify existing code, database structures or workflows that conflict with the new decision.
7. Record required migration, API, backend and frontend changes.
8. Preserve previous decision history.
9. Record the approving authority and effective date.
10. Verify that the change does not unintentionally affect V1.

Do not silently replace historical decisions.

A documented decision does not prove that the corresponding feature has been implemented.

---

**End of Document**
