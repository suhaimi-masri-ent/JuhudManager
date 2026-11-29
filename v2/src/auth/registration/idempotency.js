
import {
  IDEMPOTENCY_HOURS
} from "./shared.js";

export async function findIdempotencyRecord({
  db,
  keyHash
}) {
  return db.prepare(
    `SELECT
       idempotency_id,
       key_hash,
       request_fingerprint,
       user_id,
       response_json,
       expires_at,
       created_at
     FROM registration_start_idempotency
     WHERE key_hash = ?1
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
  requestFingerprint,
  userId,
  response
}) {
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(
    now.getTime() + IDEMPOTENCY_HOURS * 3600 * 1000
  ).toISOString();

  await db.prepare(
    `INSERT INTO registration_start_idempotency (
       idempotency_id,
       key_hash,
       request_fingerprint,
       user_id,
       response_json,
       created_at,
       expires_at
     )
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
  ).bind(
    crypto.randomUUID(),
    keyHash,
    requestFingerprint,
    userId,
    JSON.stringify(response),
    nowIso,
    expiresAt
  ).run();

  return {
    keyHash,
    requestFingerprint,
    userId,
    response,
    createdAt: nowIso,
    expiresAt
  };
}

export async function removeExpiredIdempotencyRecord({
  db,
  keyHash,
  nowIso = new Date().toISOString()
}) {
  await db.prepare(
    `DELETE FROM registration_start_idempotency
     WHERE key_hash = ?1
       AND expires_at <= ?2`
  ).bind(keyHash, nowIso).run();
}
