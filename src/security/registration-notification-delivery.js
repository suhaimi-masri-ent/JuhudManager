
import { AppError } from "../core/errors.js";
import { decryptRegistrationEmail } from "./registration-email-encryption.js";

const MAX_ATTEMPTS = 5;
const LEASE_MINUTES = 2;
const SERVICE_ACTOR = "registration-notification-delivery";

function validateDb(db) {
  if (
    !db ||
    typeof db.prepare !== "function" ||
    typeof db.batch !== "function"
  ) {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }
}

function iso(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("Invalid timestamp.");
  }

  return date.toISOString();
}

function changes(result) {
  return Number(result?.meta?.changes ?? result?.changes ?? 0);
}

function retryAt(now, attemptCount) {
  // All five attempts are scheduled within 26 minutes.
  // This stays inside Brevo's 30-minute idempotency window
  // when the delivery worker runs on schedule.
  const delays = [1, 5, 10, 10];
  const minutes = delays[Math.min(attemptCount - 1, delays.length - 1)];

  return new Date(
    new Date(now).getTime() + minutes * 60_000
  ).toISOString();
}

function parsePayload(value) {
  let payload;

  try {
    payload = JSON.parse(value);
  } catch {
    throw new AppError(
      "NOTIFICATION_PAYLOAD_INVALID",
      "Data notifikasi tidak sah.",
      409
    );
  }

  if (
    !payload ||
    !["APPROVED", "REJECTED"].includes(payload.decision) ||
    !Array.isArray(payload.permittedNextActions) ||
    (
      payload.reason !== null &&
      payload.reason !== undefined &&
      typeof payload.reason !== "string"
    )
  ) {
    throw new AppError(
      "NOTIFICATION_PAYLOAD_INVALID",
      "Data notifikasi tidak sah.",
      409
    );
  }

  return payload;
}


async function finalizeExpiredExhaustedLeases(db, now) {
  const expired = await db.prepare(`
    SELECT
      notification_id,
      attempt_count,
      lease_token,
      lease_expires_at
    FROM registration_notification_outbox
    WHERE delivery_status = 'PROCESSING'
      AND attempt_count >= ?
      AND lease_expires_at <= ?
  `).bind(MAX_ATTEMPTS, now).all();

  let finalized = 0;

  for (const item of expired.results || []) {
    const results = await db.batch([
      db.prepare(`
        UPDATE registration_notification_outbox
        SET
          delivery_status = 'FAILED',
          last_error = 'MAX_ATTEMPTS_EXHAUSTED_AFTER_EXPIRED_LEASE',
          next_attempt_at = NULL,
          lease_token = NULL,
          lease_expires_at = NULL,
          updated_at = ?
        WHERE notification_id = ?
          AND delivery_status = 'PROCESSING'
          AND attempt_count >= ?
          AND lease_token = ?
          AND lease_expires_at = ?
          AND lease_expires_at <= ?
      `).bind(
        now,
        item.notification_id,
        MAX_ATTEMPTS,
        item.lease_token,
        item.lease_expires_at,
        now
      ),

      db.prepare(`
        INSERT INTO audit_events (
          audit_event_id,
          event_category,
          action,
          outcome,
          actor_type,
          actor_id,
          entity_type,
          entity_id,
          reason,
          event_data_json,
          occurred_at
        )
        SELECT
          ?,
          'SYSTEM',
          'REGISTRATION_NOTIFICATION_EXHAUSTED',
          'FAILED',
          'SERVICE',
          ?,
          'REGISTRATION_NOTIFICATION',
          ?,
          'Maximum attempts exhausted after lease expiry',
          ?,
          ?
        WHERE changes() = 1
      `).bind(
        crypto.randomUUID(),
        SERVICE_ACTOR,
        item.notification_id,
        JSON.stringify({
          attemptCount: Number(item.attempt_count),
          status: "FAILED"
        }),
        now
      )
    ]);

    if (changes(results?.[0]) === 1) {
      finalized += 1;
    }
  }

  return finalized;
}

async function claimNextNotification(db, now) {
  const candidate = await db.prepare(`
    SELECT notification_id
    FROM registration_notification_outbox
    WHERE attempt_count < ?
      AND (
        (
          delivery_status = 'PENDING'
          AND (
            next_attempt_at IS NULL
            OR next_attempt_at <= ?
          )
        )
        OR (
          delivery_status = 'FAILED'
          AND next_attempt_at IS NOT NULL
          AND next_attempt_at <= ?
        )
        OR (
          delivery_status = 'PROCESSING'
          AND lease_expires_at <= ?
        )
      )
    ORDER BY created_at ASC
    LIMIT 1
  `).bind(
    MAX_ATTEMPTS,
    now,
    now,
    now
  ).first();

  if (!candidate) return null;

  const leaseToken = crypto.randomUUID();
  const leaseExpiresAt = new Date(
    new Date(now).getTime() + LEASE_MINUTES * 60_000
  ).toISOString();

  const result = await db.prepare(`
    UPDATE registration_notification_outbox
    SET
      delivery_status = 'PROCESSING',
      attempt_count = attempt_count + 1,
      lease_token = ?,
      lease_expires_at = ?,
      next_attempt_at = NULL,
      updated_at = ?
    WHERE notification_id = ?
      AND attempt_count < ?
      AND (
        (
          delivery_status = 'PENDING'
          AND (
            next_attempt_at IS NULL
            OR next_attempt_at <= ?
          )
        )
        OR (
          delivery_status = 'FAILED'
          AND next_attempt_at IS NOT NULL
          AND next_attempt_at <= ?
        )
        OR (
          delivery_status = 'PROCESSING'
          AND lease_expires_at <= ?
        )
      )
  `).bind(
    leaseToken,
    leaseExpiresAt,
    now,
    candidate.notification_id,
    MAX_ATTEMPTS,
    now,
    now,
    now
  ).run();

  if (changes(result) !== 1) return null;

  return {
    notificationId: candidate.notification_id,
    leaseToken
  };
}


async function loadVerifiedRecipient(db, notificationId) {
  return db.prepare(`
    SELECT
      n.notification_id,
      n.case_id,
      n.individual_id,
      n.notification_type,
      n.payload_json,
      n.attempt_count,
      r.review_outcome,
      ec.encryption_algorithm,
      ec.key_version,
      ec.nonce,
      ec.ciphertext,
      ec.claim_id,
      ic.claim_status
    FROM registration_notification_outbox n
    JOIN case_reviews r
      ON r.review_id = n.review_id
    JOIN registration_case_profiles p
      ON p.case_id = n.case_id
    JOIN registration_email_contacts ec
      ON ec.case_id = n.case_id
    JOIN identity_claims ic
      ON ic.claim_id = ec.claim_id
    JOIN case_identity_claims l
      ON l.case_id = n.case_id
     AND l.claim_id = ic.claim_id
     AND l.individual_id = n.individual_id
    WHERE n.notification_id = ?
      AND n.delivery_status = 'PROCESSING'
      AND ic.individual_id = n.individual_id
      AND ic.identity_type = 'LOGIN_EMAIL'
      AND ic.issuer_scope = 'GLOBAL'
      AND ic.claim_status = 'VERIFIED'
      AND l.link_status = 'ACTIVE'
      AND (
        (
          p.registration_method = 'METHOD_A'
          AND l.link_purpose = 'PRIMARY_IDENTITY'
        )
        OR
        (
          p.registration_method = 'METHOD_B'
          AND l.link_purpose = 'CONTACT'
        )
      )
      AND ec.purged_at IS NULL
      AND ec.nonce IS NOT NULL
      AND ec.ciphertext IS NOT NULL
      AND ec.encryption_algorithm = 'AES-256-GCM'
      AND ec.key_version = 'V1'
      AND EXISTS (
        SELECT 1
        FROM identity_verifications v
        WHERE v.claim_id = ic.claim_id
          AND v.verification_method = 'EMAIL_OTP'
          AND v.verification_status = 'SUCCESS'
      )
      AND (
        (
          n.notification_type = 'REGISTRATION_APPROVED'
          AND r.review_outcome = 'APPROVED'
        )
        OR (
          n.notification_type = 'REGISTRATION_REJECTED'
          AND r.review_outcome = 'REJECTED'
        )
      )
    LIMIT 1
  `).bind(notificationId).first();
}


async function finishNotification({
  db,
  notificationId,
  leaseToken,
  status,
  now,
  attemptCount,
  errorCode = null,
  nextAttemptAt = null
}) {
  const sentAt = status === "SENT" ? now : null;
  const auditId = crypto.randomUUID();

  const auditOutcome =
    status === "SENT" ? "SUCCESS" :
    status === "CANCELLED" ? "DENIED" : "FAILED";

  const results = await db.batch([
    db.prepare(`
      UPDATE registration_notification_outbox
      SET
        delivery_status = ?,
        sent_at = ?,
        last_error = ?,
        next_attempt_at = ?,
        lease_token = NULL,
        lease_expires_at = NULL,
        updated_at = ?
      WHERE notification_id = ?
        AND delivery_status = 'PROCESSING'
        AND lease_token = ?
    `).bind(
      status,
      sentAt,
      errorCode,
      nextAttemptAt,
      now,
      notificationId,
      leaseToken
    ),

    db.prepare(`
      INSERT INTO audit_events (
        audit_event_id,
        event_category,
        action,
        outcome,
        actor_type,
        actor_id,
        entity_type,
        entity_id,
        reason,
        event_data_json,
        occurred_at
      )
      SELECT
        ?,
        'SYSTEM',
        ?,
        ?,
        'SERVICE',
        ?,
        'REGISTRATION_NOTIFICATION',
        ?,
        ?,
        ?,
        ?
      WHERE changes() = 1
    `).bind(
      auditId,
      `REGISTRATION_NOTIFICATION_${status}`,
      auditOutcome,
      SERVICE_ACTOR,
      notificationId,
      errorCode,
      JSON.stringify({ attemptCount, status }),
      now,
    )
  ]);

  if (changes(results?.[0]) !== 1) {
    throw new AppError(
      "NOTIFICATION_LEASE_LOST",
      "Tugasan notifikasi telah diambil alih oleh proses lain.",
      409
    );
  }
}

export async function processRegistrationNotificationBatch({
  db,
  encryptionKey,
  sendEmail,
  now = new Date(),
  limit = 10
}) {
  validateDb(db);

  if (
    typeof encryptionKey !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(encryptionKey)
  ) {
    throw new AppError(
      "NOTIFICATION_ENCRYPTION_CONFIGURATION_INVALID",
      "Konfigurasi penyulitan e-mel tidak tersedia.",
      503
    );
  }

  if (typeof sendEmail !== "function") {
    throw new TypeError("A notification email sender is required.");
  }

  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new AppError(
      "NOTIFICATION_BATCH_LIMIT_INVALID",
      "Had batch mesti antara 1 hingga 50.",
      400
    );
  }

  const occurredAt = iso(now);

  const recovered = await finalizeExpiredExhaustedLeases(
    db,
    occurredAt
  );

  const summary = {
    claimed: 0,
    sent: 0,
    failed: 0,
    cancelled: 0,
    recovered
  };

  for (let index = 0; index < limit; index += 1) {
    const claim = await claimNextNotification(db, occurredAt);

    if (!claim) break;

    summary.claimed += 1;

    const notification = await loadVerifiedRecipient(
      db,
      claim.notificationId
    );

    if (!notification) {
      await finishNotification({
        db,
        notificationId: claim.notificationId,
        leaseToken: claim.leaseToken,
        status: "CANCELLED",
        now: occurredAt,
        attemptCount: 1,
        errorCode: "VERIFIED_EMAIL_RECIPIENT_UNAVAILABLE"
      });

      summary.cancelled += 1;
      continue;
    }

    const attemptCount = Number(notification.attempt_count);
    let payload;

    try {
      payload = parsePayload(notification.payload_json);
    } catch {
      await finishNotification({
        db,
        notificationId: claim.notificationId,
        leaseToken: claim.leaseToken,
        status: "CANCELLED",
        now: occurredAt,
        attemptCount,
        errorCode: "INVALID_NOTIFICATION_PAYLOAD"
      });

      summary.cancelled += 1;
      continue;
    }

    let recipient;

    try {
      recipient = await decryptRegistrationEmail({
        nonce: notification.nonce,
        ciphertext: notification.ciphertext,
        caseId: notification.case_id,
        claimId: notification.claim_id,
        key: encryptionKey
      });
    } catch {
      await finishNotification({
        db,
        notificationId: claim.notificationId,
        leaseToken: claim.leaseToken,
        status: "CANCELLED",
        now: occurredAt,
        attemptCount,
        errorCode: "NOTIFICATION_RECIPIENT_DECRYPTION_FAILED"
      });

      summary.cancelled += 1;
      continue;
    }

    try {
      await sendEmail({
        notificationId: claim.notificationId,
        to: recipient,
        notificationType: notification.notification_type,
        reason: payload.reason || null,
        permittedNextActions: payload.permittedNextActions
      });
    } catch {
      const nextAttemptAt =
        attemptCount < MAX_ATTEMPTS
          ? retryAt(occurredAt, attemptCount)
          : null;

      await finishNotification({
        db,
        notificationId: claim.notificationId,
        leaseToken: claim.leaseToken,
        status: "FAILED",
        now: occurredAt,
        attemptCount,
        errorCode: "NOTIFICATION_DELIVERY_FAILED",
        nextAttemptAt
      });

      summary.failed += 1;
      continue;
    }

    // Provider accepted the email. Do not classify a later D1
    // persistence failure as a provider delivery failure.
    await finishNotification({
      db,
      notificationId: claim.notificationId,
      leaseToken: claim.leaseToken,
      status: "SENT",
      now: occurredAt,
      attemptCount
    });

    summary.sent += 1;
  }

  return {
    success: true,
    ...summary,
    maximumAttempts: MAX_ATTEMPTS
  };
}
