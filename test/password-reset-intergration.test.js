
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import worker from "../src/index.js";
import {
  createLoginEmailFingerprints
} from "../src/security/identity-fingerprint.js";

const NOW = new Date().toISOString();

const IDENTITY_SECRET =
  "password-reset-identity-secret-at-least-32-bytes";

const RESET_SECRET =
  "password-reset-token-secret-at-least-32-bytes";

const RATE_SECRET =
  "password-reset-rate-limit-secret-at-least-32-bytes";

const KEY_RING = {
  V1: IDENTITY_SECRET
};

const migrations = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0004_identity_registry.sql",
  "0007_account_linking.sql",
  "0008_audit_and_idempotency.sql",
  "0009_user_authentication.sql",
  "0010_password_reset_recovery.sql",
  "0011_password_reset_api_recovery.sql",
  "0012_password_reset_rate_limits.sql",
  "0013_password_reset_confirmation_rate_limits.sql",
  "0016_admin_role_assignments.sql"  
].map(name =>
  readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8")
);

class D1Statement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.values = [];
  }

  bind(...values) {
    this.values = values;
    return this;
  }

  async first() {
    return this.db.prepare(this.sql).get(...this.values) ?? null;
  }

  async all() {
    return {
      results: this.db.prepare(this.sql).all(...this.values)
    };
  }

  async run() {
    const result = this.db.prepare(this.sql).run(...this.values);

    return {
      meta: {
        changes: Number(result.changes)
      }
    };
  }
}

class SQLiteD1 {
  constructor(sqlite) {
    this.sqlite = sqlite;
  }

  prepare(sql) {
    return new D1Statement(this.sqlite, sql);
  }

  async batch(statements) {
    this.sqlite.exec("BEGIN IMMEDIATE");

    try {
      const results = statements.map(statement => {
        const prepared = this.sqlite.prepare(statement.sql);

        if (/\bRETURNING\b/i.test(statement.sql)) {
          return {
            results: prepared.all(...statement.values)
          };
        }

        const result = prepared.run(...statement.values);

        return {
          meta: {
            changes: Number(result.changes)
          }
        };
      });

      this.sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }
}

async function createFixture() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");

  for (const migration of migrations) {
    sqlite.exec(migration);
  }

  return {
    sqlite,
    db: new SQLiteD1(sqlite)
  };
}

async function addAccount(
  fixture,
  {
    userId,
    individualId,
    email,
    accountStatus = "ACTIVE"
  }
) {
  const { sqlite } = fixture;

  sqlite.prepare(`
    INSERT INTO individuals (
      individual_id,
      created_by,
      updated_by
    )
    VALUES (?, 'integration-test', 'integration-test')
  `).run(individualId);

  sqlite.prepare(`
    INSERT INTO user_accounts (
      user_id,
      account_status,
      created_by,
      updated_by
    )
    VALUES (?, ?, 'integration-test', 'integration-test')
  `).run(userId, accountStatus);

  sqlite.prepare(`
    INSERT INTO user_credentials (
      credential_id,
      user_id,
      password_hash,
      hash_algorithm,
      hash_parameters_json,
      credential_version,
      created_by,
      updated_by
    )
    VALUES (?, ?, ?, 'ARGON2ID', '{}', 1, 'integration-test', 'integration-test')
  `).run(
    `credential-${userId}`,
    userId,
    "x".repeat(32)
  );

  sqlite.prepare(`
    INSERT INTO individual_account_links (
      link_id,
      individual_id,
      user_id,
      link_status,
      created_by,
      updated_by
    )
    VALUES (?, ?, ?, 'ACTIVE', 'integration-test', 'integration-test')
  `).run(
    `link-${userId}`,
    individualId,
    userId
  );

  const fingerprints = await createLoginEmailFingerprints(
    email,
    KEY_RING,
    { issuerScope: "GLOBAL" }
  );

  for (const item of fingerprints) {
    const claimId = `claim-${userId}-${item.keyVersion}`;
    const fingerprintId = `fingerprint-${userId}-${item.keyVersion}`;

    sqlite.prepare(`
      INSERT INTO identity_claims (
        claim_id,
        individual_id,
        identity_type,
        issuer_scope,
        claim_status,
        verified_at,
        created_by,
        updated_by
      )
      VALUES (?, ?, 'LOGIN_EMAIL', 'GLOBAL', 'VERIFIED', ?, 'integration-test', 'integration-test')
    `).run(claimId, individualId, NOW);

    sqlite.prepare(`
      INSERT INTO identity_fingerprints (
        fingerprint_id,
        claim_id,
        key_version,
        fingerprint,
        normalization_version
      )
      VALUES (?, ?, ?, ?, ?)
    `).run(
      fingerprintId,
      claimId,
      item.keyVersion,
      item.fingerprint,
      item.normalizationVersion
    );

    sqlite.prepare(`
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
    `).run(
      `slot-${userId}-${item.keyVersion}`,
      claimId,
      fingerprintId,
      item.keyVersion,
      item.fingerprint
    );
  }
}

