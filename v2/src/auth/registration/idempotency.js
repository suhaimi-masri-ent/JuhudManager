
import {
  IDEMPOTENCY_HOURS
} from "./shared/shared.js";

export async function findIdempotencyRecord(
  db,
  keyHash
) {
  return db.prepare(
    `SELECT
       idempotency_key_hash,
       request_fingerprint_hash,
       user_id,
       expires_at
     FROM registration_start_idempotency
     WHERE idempotency_key_hash = ?1
       AND expires_at > ?2
     LIMIT 1`
  ).bind(
    keyHash,
    new Date().toISOString()
  ).first();
}

export async function storeIdempotencyRecord({
  db,
  keyHash,
  fingerprintHash,
  userId,
  now
}) {
  const expiresAt = new Date(
    new Date(now).getTime() +
    IDEMPOTENCY_HOURS * 3600 * 1000
  ).toISOString();

  await db.prepare(
    `INSERT INTO registration_start_idempotency (
       idempotency_id,
       idempotency_key_hash,
       request_fingerprint_hash,
       user_id,
       created_at,
       expires_at
     )
     VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
  ).bind(
    crypto.randomUUID(),
    keyHash,
    fingerprintHash,
    userId,
    now,
    expiresAt
  ).run();
}

export async function removeExpiredIdempotencyRecord({
  db,
  keyHash,
  nowIso = new Date().toISOString()
}) {
  return db.prepare(
    `DELETE FROM registration_start_idempotency
     WHERE idempotency_key_hash = ?1
       AND expires_at <= ?2`
  ).bind(
    keyHash,
    nowIso
  ).run();
}
