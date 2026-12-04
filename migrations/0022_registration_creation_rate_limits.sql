
CREATE TABLE IF NOT EXISTS registration_creation_rate_limits (
  ip_fingerprint TEXT PRIMARY KEY NOT NULL,
  window_started_at TEXT NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count >= 1),
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_registration_creation_rate_limits_updated
  ON registration_creation_rate_limits(updated_at);
