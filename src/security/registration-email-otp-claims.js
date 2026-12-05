
import { AppError } from "../core/errors.js";
import {
  id,
  timestamp
} from "./registration-email-otp-shared.js";

const SERVICE = "registration-email-verification";

async function expireReservedEmailClaim({
  db,
  claimId,
  now,
  requestId = null
}) {
  const expiredAt = timestamp(now);

  const activeChallenge = await db.prepare(`
    SELECT challenge_id
    FROM registration_email_otp_challenges
    WHERE claim_id = ?
      AND consumed_at IS NULL
      AND invalidated_at IS NULL
      AND delivery_status IN ('PENDING', 'SENT')
      AND expires_at > ?
      AND attempt_count < 5
    LIMIT 1
  `).bind(claimId, expiredAt).first();

  if (activeChallenge) return false;

  const statements = [
    db.prepare(`
      UPDATE identity_claims
      SET claim_status = 'EXPIRED',
          updated_at = ?,
          updated_by = ?
      WHERE claim_id = ?
        AND claim_status = 'RESERVED'
        AND expires_at <= ?
    `).bind(expiredAt, SERVICE, claimId, expiredAt),

    db.prepare(`
      UPDATE case_identity_claims
      SET link_status = 'RELEASED',
          released_at = ?,
          release_reason = 'RESERVATION_EXPIRED',
          updated_at = ?,
          updated_by = ?
      WHERE claim_id = ?
        AND link_status = 'ACTIVE'
        AND EXISTS (
          SELECT 1
          FROM identity_claims ic
          WHERE ic.claim_id = case_identity_claims.claim_id
            AND ic.claim_status = 'EXPIRED'
            AND ic.updated_at = ?
        )
    `).bind(
      expiredAt,
      expiredAt,
      SERVICE,
      claimId,
      expiredAt
    ),

    db.prepare(`
      INSERT INTO identity_claim_events (
        event_id,
        claim_id,
        event_type,
        from_status,
        to_status,
        actor_type,
        actor_id,
        reason,
        request_id,
        created_at
      )
      SELECT
        ?,
        claim_id,
        'RESERVATION_EXPIRED',
        'RESERVED',
        'EXPIRED',
        'SYSTEM',
        ?,
        'RESERVATION_EXPIRED',
        ?,
        ?
      FROM identity_claims
      WHERE claim_id = ?
        AND claim_status = 'EXPIRED'
        AND updated_at = ?
        AND NOT EXISTS (
          SELECT 1
          FROM identity_claim_events e
          WHERE e.claim_id = identity_claims.claim_id
            AND e.event_type = 'RESERVATION_EXPIRED'
        )
    `).bind(
      id(),
      SERVICE,
      requestId,
      expiredAt,
      claimId,
      expiredAt
    ),

    db.prepare(`
      INSERT INTO case_identity_link_events (
        event_id,
        link_id,
        case_id,
        event_type,
        from_status,
        to_status,
        actor_type,
        actor_id,
        reason,
        request_id,
        created_at
      )
      SELECT
        ?,
        link_id,
        case_id,
        'RELEASED',
        'ACTIVE',
        'RELEASED',
        'SYSTEM',
        ?,
        'RESERVATION_EXPIRED',
        ?,
        ?
      FROM case_identity_claims
      WHERE claim_id = ?
        AND link_status = 'RELEASED'
        AND released_at = ?
        AND release_reason = 'RESERVATION_EXPIRED'
        AND NOT EXISTS (
          SELECT 1
          FROM case_identity_link_events e
          WHERE e.link_id = case_identity_claims.link_id
            AND e.event_type = 'RELEASED'
            AND e.reason = 'RESERVATION_EXPIRED'
        )
    `).bind(
      id(),
      SERVICE,
      requestId,
      expiredAt,
      claimId,
      expiredAt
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
        request_id,
        reason,
        event_data_json,
        occurred_at
      )
      SELECT
        ?,
        'IDENTITY',
        'REGISTRATION_EMAIL_RESERVATION_EXPIRED',
        'SUCCESS',
        'SYSTEM',
        ?,
        'IDENTITY_CLAIM',
        ?,
        ?,
        'RESERVATION_EXPIRED',
        '{}',
        ?
      FROM identity_claims
      WHERE claim_id = ?
        AND claim_status = 'EXPIRED'
        AND updated_at = ?
        AND NOT EXISTS (
          SELECT 1
          FROM audit_events a
          WHERE a.entity_type = 'IDENTITY_CLAIM'
            AND a.entity_id = identity_claims.claim_id
            AND a.action = 'REGISTRATION_EMAIL_RESERVATION_EXPIRED'
            AND a.occurred_at = ?
        )
    `).bind(
      id(),
      SERVICE,
      claimId,
      requestId,
      expiredAt,
      claimId,
      expiredAt,
      expiredAt
    ),

    db.prepare(`
      DELETE FROM identity_claim_slots
      WHERE claim_id = ?
        AND EXISTS (
          SELECT 1
          FROM identity_claims ic
          WHERE ic.claim_id = identity_claim_slots.claim_id
            AND ic.claim_status = 'EXPIRED'
            AND ic.updated_at = ?
        )
    `).bind(claimId, expiredAt)
  ];

  try {
    await db.batch(statements);
  } catch {
    return false;
  }

  const state = await db.prepare(`
    SELECT
      ic.claim_status,
      (
        SELECT COUNT(*)
        FROM identity_claim_slots s
        WHERE s.claim_id = ic.claim_id
      ) AS remaining_slots
    FROM identity_claims ic
    WHERE ic.claim_id = ?
    LIMIT 1
  `).bind(claimId).first();

  return (
    state?.claim_status === "EXPIRED" &&
    Number(state.remaining_slots) === 0
  );
}

export async function getOrCreateEmailClaim({
  db,
  registration,
  fingerprints,
  now,
  requestId = null,
  linkPurpose = "PRIMARY_IDENTITY"
}) {
  if (!Array.isArray(fingerprints) || fingerprints.length === 0) {
    throw new TypeError("Email identity fingerprints are required.");
  }

  if (
    !["PRIMARY_IDENTITY", "CONTACT"].includes(linkPurpose)
  ) {
    throw new TypeError("Invalid email identity link purpose.");
  }

  const conditions = fingerprints.map(
    () => "(s.key_version = ? AND s.fingerprint = ?)"
  );

  const bindings = fingerprints.flatMap(item => [
    item.keyVersion,
    item.fingerprint
  ]);

  const existing = await db.prepare(`
    SELECT DISTINCT
      ic.claim_id,
      ic.individual_id,
      ic.claim_status,
      ic.expires_at
    FROM identity_claim_slots s
    JOIN identity_claims ic
      ON ic.claim_id = s.claim_id
    WHERE s.identity_type = 'LOGIN_EMAIL'
      AND s.issuer_scope = 'GLOBAL'
      AND (${conditions.join(" OR ")})
    LIMIT 2
  `).bind(...bindings).all();

  const matches = existing.results ?? [];

  if (matches.length > 1) {
    throw new AppError(
      "EMAIL_IDENTITY_AMBIGUOUS",
      "Identiti e-mel tidak dapat disahkan.",
      409
    );
  }

  let claimId = null;
  let createNewClaim = matches.length === 0;

  if (matches.length === 1) {
    const claim = matches[0];
    const expiry = claim.expires_at
      ? new Date(claim.expires_at).getTime()
      : 0;
    const currentTime = new Date(now).getTime();

    if (
      claim.claim_status === "RESERVED" &&
      expiry > currentTime &&
      claim.individual_id === registration.individual_id
    ) {
      claimId = claim.claim_id;

      const stored = await db.prepare(`
        SELECT COUNT(*) AS match_count
        FROM identity_fingerprints
        WHERE claim_id = ?
          AND (
            ${fingerprints.map(
              () => "(key_version = ? AND fingerprint = ?)"
            ).join(" OR ")}
          )
      `).bind(
        claimId,
        ...bindings
      ).first();

      if (Number(stored?.match_count ?? 0) !== fingerprints.length) {
        throw new AppError(
          "EMAIL_IDENTITY_MISMATCH",
          "Alamat e-mel berbeza daripada permintaan pengesahan terdahulu.",
          409
        );
      }
    } else if (
      claim.claim_status === "RESERVED" &&
      expiry > 0 &&
      expiry <= currentTime
    ) {
      const released = await expireReservedEmailClaim({
        db,
        claimId: claim.claim_id,
        now,
        requestId
      });

      if (!released) {
        throw new AppError(
          "EMAIL_IDENTITY_UNAVAILABLE",
          "Alamat e-mel masih mempunyai pengesahan aktif atau tidak dapat dilepaskan.",
          409
        );
      }

      createNewClaim = true;
    } else {
      throw new AppError(
        "EMAIL_IDENTITY_UNAVAILABLE",
        "Alamat e-mel ini tidak boleh digunakan untuk pendaftaran tersebut.",
        409
      );
    }
  }

  const statements = [];

  if (createNewClaim) {
    claimId = id();

    const reservedAt = timestamp(now);
    const expiresAt = new Date(
      new Date(now).getTime() + 15 * 60 * 1000
    ).toISOString();

    statements.push(
      db.prepare(`
        INSERT INTO identity_claims (
          claim_id,
          individual_id,
          identity_type,
          issuer_scope,
          claim_status,
          reserved_at,
          expires_at,
          created_by,
          updated_by
        )
        VALUES (?, ?, 'LOGIN_EMAIL', 'GLOBAL', 'RESERVED', ?, ?, ?, ?)
      `).bind(
        claimId,
        registration.individual_id,
        reservedAt,
        expiresAt,
        SERVICE,
        SERVICE
      )
    );

    for (const item of fingerprints) {
      const fingerprintId = id();

      statements.push(
        db.prepare(`
          INSERT INTO identity_fingerprints (
            fingerprint_id,
            claim_id,
            key_version,
            fingerprint,
            normalization_version
          )
          VALUES (?, ?, ?, ?, ?)
        `).bind(
          fingerprintId,
          claimId,
          item.keyVersion,
          item.fingerprint,
          item.normalizationVersion
        )
      );

      statements.push(
        db.prepare(`
          INSERT INTO identity_claim_slots (
            slot_id,
            claim_id,
            fingerprint_id,
            key_version,
            fingerprint,
            identity_type,
            issuer_scope
          )
          VALUES (?, ?, ?, ?, ?, 'LOGIN_EMAIL', 'GLOBAL')
        `).bind(
          id(),
          claimId,
          fingerprintId,
          item.keyVersion,
          item.fingerprint
        )
      );
    }
  }

  const existingLink = await db.prepare(`
    SELECT link_id
    FROM case_identity_claims
    WHERE case_id = ?
      AND claim_id = ?
      AND link_purpose = ?
      AND link_status = 'ACTIVE'
    LIMIT 1
  `).bind(
    registration.case_id,
    claimId,
    linkPurpose
  ).first();

  if (!existingLink) {
    const linkId = id();
    const createdAt = timestamp(now);

    statements.push(
      db.prepare(`
        INSERT INTO case_identity_claims (
          link_id,
          case_id,
          claim_id,
          individual_id,
          link_purpose,
          created_by,
          updated_by
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).bind(
        linkId,
        registration.case_id,
        claimId,
        registration.individual_id,
        linkPurpose,
        SERVICE,
        SERVICE
      )
    );

    statements.push(
      db.prepare(`
        INSERT INTO case_identity_link_events (
          event_id,
          link_id,
          case_id,
          event_type,
          to_status,
          actor_type,
          actor_id,
          created_at
        )
        VALUES (?, ?, ?, 'LINKED', 'ACTIVE', 'SERVICE', ?, ?)
      `).bind(
        id(),
        linkId,
        registration.case_id,
        SERVICE,
        createdAt
      )
    );
  }

  if (statements.length > 0) {
    try {
      await db.batch(statements);
    } catch {
      throw new AppError(
        "EMAIL_IDENTITY_UNAVAILABLE",
        "Alamat e-mel tidak dapat diperuntukkan kepada pendaftaran ini.",
        409
      );
    }
  }

  return claimId;
}
