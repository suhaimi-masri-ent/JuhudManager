
-- JuhudManager V2
-- Migration 0035: Repair Legacy Session Expiry
--
-- Repair existing sessions whose inactivity expiry exceeds
-- their immutable absolute expiry.
--
-- This migration must run after migration 0034.
-- Do not apply to V1.

PRAGMA foreign_keys = ON;

-- Clamp legacy inactivity expiry to the absolute expiry.
-- Also repair NULL inactivity expiry values.
--
-- Migration 0034's update guard remains enabled.
-- This update does not change max_expires_at.

UPDATE user_sessions
SET expires_at = max_expires_at
WHERE max_expires_at IS NOT NULL
  AND (
    expires_at IS NULL
    OR expires_at > max_expires_at
  );

-- Migration 0034 already provides an index covering
-- expires_at and max_expires_at for active sessions.
-- No additional index is required.

-- END MIGRATION 0035
