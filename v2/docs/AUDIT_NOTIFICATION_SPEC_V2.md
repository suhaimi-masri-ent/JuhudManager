
# JUHUDMANAGER V2 — AUDIT & NOTIFICATION SPECIFICATION

| Attribute | Details |
|---|---|
| Document ID | JMV2-AUD-001 |
| Version | 1.0 — Working Draft |
| Status | POLICY CONSOLIDATION — Pending Review |
| Scope | Audit Trail, Security Events and Notifications |
| Repository Path | `v2/docs/AUDIT_NOTIFICATION_SPEC_V2.md` |

---

## 1. Purpose

This document defines the common audit and notification requirements for JuhudManager V2.

It establishes consistent requirements for:

- Recording security-sensitive and business-critical actions.
- Identifying the actor and affected entity.
- Preserving previous and resulting states where appropriate.
- Protecting audit records against unauthorized alteration.
- Controlling access to audit information.
- Delivering notifications to the correct recipients.
- Handling notification failures and retries.
- Maintaining traceability across Registration, User Management, Account Lifecycle, UAC and operational modules.

This document defines intended requirements. It does not confirm that every requirement has been implemented.

## 2. Core Principles

1. Every security-sensitive administrative action must be auditable.
2. Every audit event must identify the action and affected entity.
3. Actor identity must be recorded where an authenticated actor exists.
4. System-generated events must identify the system as the actor.
5. Audit records must not be silently overwritten or deleted.
6. Audit access must follow the approved authorization scope.
7. Audit information must not expose passwords, OTPs, activation codes or secrets.
8. Notification delivery must not determine whether an otherwise valid database transaction succeeds.
9. A notification delivery failure must not reverse a successfully committed business operation. However, failure to persist a mandatory audit event must be handled according to the operation's audit-integrity requirements. The system must not silently treat an operation as fully successful when a mandatory audit record has been lost.
10. Notification failure must be observable and recoverable.
11. Notifications must not disclose another user's private information.
12. Frontend audit displays must use authorized backend data.
13. Audit and notification events must remain traceable to their originating operation.
14. Audit history and notification delivery history are separate records.
15. A notification being sent does not prove that the recipient read or acknowledged it.

## 3. Audit Event Classification

The system must classify audit events consistently.

### 3.1 Authentication and Security Events

Examples:

- Successful login.
- Failed login.
- Logout.
- Session expiry.
- Session revocation.
- Password change.
- Password reset.
- Activation-code issuance.
- Activation-code use.
- OTP verification result.
- Account access denied.
- Suspicious or rate-limited authentication activity.

Sensitive credential values must never be recorded.

### 3.2 Registration Events

Examples:

- Registration draft created.
- Registration resumed.
- Registration submitted.
- Identity verification started.
- Identity verification completed.
- Registration approved.
- Registration rejected.
- Registration cancelled.
- Registration expired.
- Duplicate identity detected.
- Identity conflict recorded.
- Identity claim released through an authorized workflow.

Method B verification and approval events must distinguish the verification officer from the approving Admin.

Issue #11 is limited to duplicate and abandoned registrations. Audit events for Registration Management, User Management, Account Lifecycle, UAC and other registration-to-user lifecycle activities remain part of their respective separately tracked issues and specifications. Recording these events in the audit trail does not expand the scope of Issue #11.

### 3.3 Account and User Management Events

Examples:

- Account created.
- Account activated.
- Account disabled.
- Account suspended.
- Account reactivated.
- Access level changed.
- Role assigned.
- Role removed.
- Country assignment changed.
- Profile information changed.
- Email identity changed.
- Phone or WhatsApp identity changed.
- Account archived.
- Account restored, where supported.

The event must identify the affected user and the responsible actor where applicable.

### 3.4 Administrative and Organizational Events

Examples:

- Country created or updated.
- Country Admin assigned or removed.
- Organizational appointment created or ended.
- Administrative scope changed.
- Configuration changed.
- Approval or rejection decision recorded.
- Authorized correction to historical information.
- Sensitive administrative data accessed, where required by policy.

### 3.5 Operational Events

Each module must identify its own business-critical events.

Examples include:

- Takaza status changes.
- Participation approval or removal.
- Amer appointment changes.
- TAFAKUT decisions.
- Percha changes and approvals.
- Annual Archive corrections.

Module-specific specifications remain responsible for defining their detailed business events.

## 4. Audit Event Data Model

Each audit event should contain, at minimum:

| Field | Requirement |
|---|---|
| audit_id | Unique event identifier |
| actor_user_id | Authenticated actor, where applicable |
| actor_type | USER, SYSTEM or other approved actor category |
| action | Stable action code |
| entity_type | Type of affected entity |
| entity_id | Identifier of affected entity |
| before_json | Approved previous-state snapshot, where appropriate |
| after_json | Approved resulting-state snapshot, where appropriate |
| reason | Justification, where required |
| created_at | Event timestamp |
| country_id | Applicable country scope, where relevant |
| request_id | Request or correlation identifier, where available |
| outcome | SUCCESS, DENIED or FAILED, where applicable |

The actual database schema must be reconciled before implementation.

This specification does not authorize a database migration.

### 4.1 Actor Identification

The system must distinguish:

- An authenticated human user.
- A system-generated operation.
- An external integration or service, if introduced.
- An unauthenticated request where security logging is required.

An actor must not be attributed to an administrator merely because the administrator is the target of an operation.

### 4.2 Before and After Values

Before and after snapshots should contain only the information needed to explain the change.

Requirements:

- Do not record passwords.
- Do not record OTP values.
- Do not record activation codes.
- Do not record access tokens or refresh tokens.
- Do not record private keys or API secrets.
- Mask or omit sensitive identity values unless a specifically approved audit purpose requires them.
- Avoid storing unnecessary copies of personal information.
- Preserve enough information to establish what changed.

A before/after snapshot is not permission to store every field from the source database row.

## 5. Audit Integrity and Retention

Audit records must be append-only from the application's operational perspective.

Requirements:

1. Ordinary users cannot modify audit records.
2. Administrators cannot silently rewrite audit history.
3. Audit records must not be deleted through ordinary account deletion or archive operations.
4. Corrections must create a new traceable event rather than overwrite the original event.
5. Audit access and administrative audit actions must themselves be auditable where appropriate.
6. Audit record identifiers must be unique.
7. Event timestamps must be generated consistently.
8. Failed or partial operations must not produce misleading SUCCESS audit events.
9. Critical business state changes and their audit records should be committed atomically where practical.
10. If atomic persistence is not possible, the system must define a reliable recovery and reconciliation mechanism.

### 5.1 Retention

Audit retention periods remain subject to the applicable legal, organizational and data-retention policy.

Until a retention schedule is approved:

- Do not invent a fixed retention period.
- Do not automatically delete audit records.
- Do not treat account archival as authorization to delete audit history.
- Preserve records required for investigation, appeal or accountability.

The retention schedule must be recorded in the appropriate decision register before implementation.

## 6. Audit Access Control

Audit access must be based on the actor's authorized role and scope.

### 6.1 SUPER_ADMIN

SUPER_ADMIN may access global audit information within the approved system-administration authority.

### 6.2 Country ADMIN

Country ADMIN may access audit information only within the authorized country scope, subject to the approved UAC Matrix.

Country ADMIN must not access:

- Other countries' private audit records.
- Global security information outside the approved authority.
- SUPER_ADMIN private or protected operations unless explicitly authorized.

### 6.3 Other Roles

AHBAB and other ordinary users must not access administrative audit trails.

A user may be shown a limited history of their own relevant account activity through a separate user-facing feature, if approved.

### 6.4 Audit API Requirements

The backend must:

- Authenticate every protected audit request.
- Enforce role and scope on every request.
- Apply country filtering server-side.
- Validate all search and filter parameters.
- Apply pagination and reasonable result limits.
- Avoid unrestricted export of sensitive information.
- Return only fields authorized for the requesting actor.
- Reject unauthorized direct API requests.

Frontend filtering alone is not an authorization control.

## 7. Audit Trail User Interface

The administrative Audit Trail should support appropriate filters, such as:

- Date range.
- Actor.
- Action.
- Entity type.
- Entity identifier.
- Country scope.
- Outcome.
- Request or correlation identifier, where available.

The interface should display:

- Date and time.
- Actor.
- Action.
- Affected entity.
- Reason, where available.
- Outcome.
- Relevant before/after summary, subject to authorization.

The interface must not expose secrets or unnecessary sensitive personal information.

### 7.1 Search and Pagination

Requirements:

- Search must be validated and safely parameterized.
- Pagination must have a maximum page size.
- Results must have deterministic ordering.
- The system must distinguish no matching records from a retrieval failure.
- A failed query must not be displayed as an empty audit history.
- Large audit searches must not cause uncontrolled database or memory usage.

### 7.2 Audit Detail View

A detail view may display a more complete event record, but only fields permitted by the actor's scope.

Sensitive fields must be masked or omitted.

## 8. Notification Classification

Notifications must be classified by purpose.

### 8.1 Security Notifications

Examples:

- New successful login, if required by security policy.
- Password change.
- Password reset.
- Session revocation.
- Account disablement.
- Account suspension.
- Account reactivation.
- Identity change.
- Relevant security warning.

### 8.2 Registration Notifications

Examples:

- Registration submitted.
- Additional information required.
- Identity verification scheduled or requested.
- Registration approved.
- Registration rejected.
- Registration cancelled.
- Registration expired.
- Registration status updated.

### 8.3 Account Management Notifications

Examples:

- Account activated.
- Role assigned or removed.
- Access level changed.
- Account disabled or suspended.
- Account reactivated.
- Appeal decision communicated.

### 8.4 Operational Notifications

Operational notifications are defined by their respective module specifications.

Examples:

- Takaza assignment or status change.
- Participation decision.
- Appointment change.
- Required administrative action.
- Approved Percha change.

A module must not generate duplicate notifications for the same logical event without an approved reason.

## 9. Notification Channels and Recipients

Potential channels include:

- In-app notification.
- Email.
- WhatsApp or another approved messaging channel.

Channel availability must depend on the user's verified contact identities and approved communication policy.

The system must not assume that every user has an email address or phone number.

This is particularly important for Method B users.

### 9.1 Recipient Resolution

The backend must determine recipients based on:

- Event type.
- Affected user.
- Responsible actor, where appropriate.
- Organizational scope.
- Assigned role.
- Approved notification rules.
- Verified and available delivery channels.

Recipient resolution must not rely on frontend-supplied user IDs without server-side authorization and validation.

### 9.2 Scope Protection

Country-level notifications must not be sent to unrelated countries' administrators.

Global notifications must be restricted to authorized recipients.

Registration Officer notifications must respect the officer's official appointment scope.

## 10. Notification Content and Privacy

Notification content must follow data-minimization principles.

Never include:

- Passwords.
- OTP values.
- Activation codes.
- Access tokens.
- Refresh tokens.
- Full National ID unless a separately approved secure process explicitly requires it.
- Internal investigation notes.
- Another user's private account information.

Notifications should provide:

- A clear event description.
- The relevant action or next step.
- A safe reference to the relevant application page.
- A timestamp where appropriate.
- A support or follow-up instruction where appropriate.

Sensitive details should be displayed only after the user authenticates and the backend authorizes access.

## 11. Notification Delivery Lifecycle

Notification delivery must be tracked separately from the originating audit event.

Suggested delivery states:

- PENDING
- PROCESSING
- SENT
- FAILED
- RETRY_PENDING
- CANCELLED
- EXPIRED

These are proposed logical states. Actual database values must be reconciled before implementation.

### 11.1 Delivery Process

1. A business operation completes successfully.
2. The system records the relevant audit event.
3. The system creates a notification delivery request.
4. The delivery process resolves the recipient and channel.
5. The notification is sent through the approved provider.
6. The delivery result is recorded.
7. Failed deliveries are handled according to retry policy.
8. The delivery history remains available for operational review.

### 11.2 Failure Handling

Notification failure must not silently corrupt the underlying business transaction.

Examples:

- A valid account disablement remains effective even if email delivery fails.
- A registration approval remains recorded even if an email provider is unavailable.
- A role assignment is not silently reversed because notification delivery failed.

The system must record delivery failure and provide an appropriate retry or follow-up mechanism.

### 11.3 Retry and Idempotency

Requirements:

- Repeated processing must not create duplicate logical notifications.
- Each notification must have a stable event or delivery identifier.
- Retry attempts must be bounded.
- Retry timing must be controlled.
- Permanent failures must be distinguishable from temporary failures.
- A provider timeout must not cause uncontrolled duplicate delivery.
- Retry activity must be traceable.

The exact retry schedule, maximum attempts and provider-specific behaviour remain technical decisions requiring verification.

### 11.4 Outbox Pattern

A transactional outbox is the preferred design where audit events and notification requests must remain consistent.

The business transaction should persist the business change and its notification request together.

A separate worker or delivery process can then send the notification.

This avoids losing a notification request when the database transaction succeeds but an external messaging provider is unavailable.

The actual implementation approach must be evaluated against the current Cloudflare Workers and D1 architecture.

## 12. Notification Preferences

User notification preferences may be introduced where approved.

Potential preferences include:

- Channel selection.
- Non-critical notification categories.
- Optional operational reminders.

Preferences must not suppress mandatory security or legally required notifications unless the governing policy explicitly permits it.

A user preference must not override the system's obligation to record an audit event.

The initial release must not assume that a complete notification-preference interface already exists.

## 13. Notification Centre

If an in-app notification centre is implemented, it should support:

- Listing notifications belonging to the authenticated user.
- Unread and read status.
- Mark as read.
- Relevant timestamps.
- Safe navigation to the related record.
- Pagination.
- Empty states.
- Retrieval error states.

Requirements:

1. Users may access only their own notifications.
2. Notification identifiers must not enable access to another user's records.
3. Read status must not change the originating business event.
4. Deleting or dismissing a notification must not delete the audit record.
5. A notification must not grant access to the referenced module or record.
6. The destination page must independently enforce authorization.

## 14. Audit and Notification Relationship

Audit and notification records serve different purposes.

| Aspect | Audit | Notification |
|---|---|---|
| Main purpose | Accountability and traceability | Communication |
| Primary subject | System event | Recipient |
| Immutability | Append-only operational model | Delivery/read state may change |
| Recipient | Authorized auditors | Intended user or administrator |
| Delivery status | Not applicable | Tracked |
| Deletion | Restricted by retention policy | Subject to notification policy |
| Access control | Role and organizational scope | Recipient ownership and scope |

One audit event may produce:

- No notification.
- One notification.
- Multiple notifications to different authorized recipients.

Notification delivery must not create a false or duplicate audit event.

A notification read receipt must not be treated as proof that an administrative decision was accepted.

## 15. Monitoring and Operational Support

The system should provide operational visibility into:

- Failed notification deliveries.
- Pending delivery backlog.
- Repeated provider failures.
- Invalid recipient information.
- Audit persistence failures.
- Unexpected audit query failures.
- Excessive retry activity.

Operational logs must not contain secrets or unnecessary personal data.

Critical failures should be observable without exposing sensitive user information.

## 16. Error Handling and Integrity

The system must safely handle:

- Audit persistence failure.
- Notification provider outage.
- Delivery timeout.
- Duplicate delivery requests.
- Concurrent event processing.
- Invalid recipients.
- Unauthorized audit access.
- Invalid notification ownership.
- Expired notification links.
- Database read failure.
- Partial workflow failure.

A successful business operation must not be reported as failed solely because a non-critical notification provider is unavailable.

Conversely, a critical audit requirement must not be silently skipped.

The implementation must define which operations require atomic audit persistence and which can use a reliable recovery mechanism.

## 17. Acceptance Criteria

Implementation is acceptable only when tests demonstrate:

### Audit

1. Relevant security-sensitive actions generate audit events.
2. Registration lifecycle events are traceable.
3. Account status changes identify the actor and target.
4. Role and access-level changes are auditable.
5. System-generated events identify the system actor.
6. Before/after data is limited to approved fields.
7. Passwords, OTPs and activation codes are never logged.
8. Ordinary users cannot modify audit records.
9. Unauthorized users cannot access audit endpoints.
10. Country ADMIN cannot retrieve audit records outside authorized country scope.
11. SUPER_ADMIN access follows the approved global scope.
12. Audit searches are paginated and safely validated.
13. Audit retrieval errors are not represented as zero records.
14. Audit history survives account archival and ordinary profile changes.

### Notifications

15. Notifications are generated for the required events.
16. Recipients are resolved by backend rules.
17. Country and appointment scopes are respected.
18. Method B users without email or phone are not excluded from account ownership.
19. Notification content does not expose secrets or internal notes.
20. Notification delivery failure is recorded.
21. Retry does not create duplicate logical notifications.
22. Business state remains correct when a provider is unavailable.
23. Users cannot access another user's in-app notifications.
24. Marking a notification as read does not alter the audit event.
25. Notification destination links enforce authorization independently.

### Integration

26. Audit events and notification requests remain traceable to the originating operation.
27. Duplicate requests do not produce uncontrolled duplicate events or messages.
28. Audit and notification failures are observable.
29. Frontend and backend access rules are consistent.
30. Automated and manual test evidence is retained.

## 18. Related Documents and Workstream Alignment

This specification must be maintained consistently with:

### Governance and Decisions
- `MASTER-DECISION-REGISTER.md`
- `OPEN-DECISIONS-REGISTER.md`

### Authentication, Registration and Authorization
- `AUTH.md`
- `REGISTRATION-TO-USER-LIFECYCLE-SPEC.md`
- `UAC-MATRIX.md`
- `ISSUE-011-REGISTRATION-LIFECYCLE.md`

### Account and User Management
- Registration Management specification.
- User Management specification.
- Account Lifecycle specification.

### Organization and Module Specifications
- `JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md`
- `JMV2-002-ORGANIZATION-STRUCTURE-GOVERNANCE.md`
- `JMV2-003-SYUKBAH-MANAGEMENT.md`
- `JMV2-004-TAKAZA-MANAGEMENT.md`
- `MODULE-REQUIREMENTS.md`

### Supporting Specifications
- `DASHBOARD-NAVIGATION-SPEC.md`

### Implementation and QA
- `PROJECT-IMPLEMENTATION-STATUS.md`
- QA documents under `qa/`

Related workstream issues:

- Issue #11 — Duplicate and abandoned registrations only.
- Issue #12 — Pending registration visibility in Registration Management.
- Issue #13 — LIMITED profile update backend enforcement.

These issues remain separate, with cross-references where their requirements overlap.

This specification covers shared audit and notification requirements across the workstream. It does not replace the individual specifications or expand the scope of any related issue.

Before implementation, actual repository paths and filenames must be verified. References to documents that have not yet been created or renamed must not be treated as proof that those documents already exist.

## 19. Open Technical and Policy Dependencies

The following matters require verification or explicit decision:

| Reference | Subject |
|---|---|
| AUD-OD-001 | Audit retention schedule |
| AUD-OD-002 | Country ADMIN audit visibility and exact scope |
| AUD-OD-003 | Audit access logging and sensitive event visibility |
| NOTIF-OD-001 | Mandatory versus optional notification categories |
| NOTIF-OD-002 | Approved notification channels |
| NOTIF-OD-003 | Notification retry schedule and maximum attempts |
| NOTIF-OD-004 | Notification preference policy |
| NOTIF-OD-005 | In-app notification centre scope |
| TECH-OD-001 | Transactional outbox implementation design |
| TECH-OD-002 | Audit event schema and correlation identifiers |

These are proposed tracking references. They must be added to the Open Decisions Register only after checking for duplicate or overlapping existing decisions.

No new migration, provider integration or production change is authorized by this specification alone.

---

**End of Specification**
