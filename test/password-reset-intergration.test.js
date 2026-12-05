
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import {
  requestSuperAdminBootstrapOtp,
  completeSuperAdminBootstrap
} from "../src/security/super-admin-bootstrap.js";

import {
  requestPasswordReset
} from "../src/security/password-reset-service.js";

import {
  confirmPasswordReset
} from "../src/security/password-reset-confirm-service.js";

import {
  createLoginEmailFingerprints
} from "../src/security/identity-fingerprint.js";

import {
  hashPassword,
  verifyPassword
} from "../src/security/password-hasher.js";

const NOW = new Date(Date.now() - 10_000);

const OWNER_EMAIL = "al.masri.ent@gmail.com";
const USER_EMAIL = "normal-user@example.test";

const OLD_PASSWORD = "OldNormalUserPassword2026!";
const NEW_PASSWORD = "NewSecurePasswordForTest2026!";

const OWNER_PASSWORD = "OwnerBootstrapPassword2026!";

const OTP_SECRET =
  "password-reset-bootstrap-otp-secret-at-least-32-bytes";

const BOOTSTRAP_RATE_SECRET =
  "password-reset-bootstrap-rate-secret-at-least-32-bytes";

const RESET_SECRET =
  "password-reset-token-hmac-secret-at-least-32-bytes";

const RESET_RATE_SECRET =
  "password-reset-rate-limit-secret-at-least-32-bytes";

const IDENTITY_SECRET =
  "password-reset-identity-fingerprint-secret-at-least-32";

const KEY_RING = {
  V1: IDENTITY_SECRET
};

const migrations = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0004_identity_registry.sql",
  "0005_case_identity_links.sql",
  "0007_account_linking.sql",
  "0008_audit_and_idempotency.sql",
  "0009_user_authentication.sql",
  "0010_password_reset_recovery.sql",
  "0011_password_reset_api_recovery.sql",
  "0012_password_reset_rate_limits.sql",
  "0013_password_reset_confirmation_rate_limits.sql",
  "0016_admin_role_assignments.sql",
  "0027_super_admin_bootstrap_otp.sql"
].map(name =>
  readFileSync(
    new URL(`../migrations/${name}`, import.meta.url),
    "utf8"
  )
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
