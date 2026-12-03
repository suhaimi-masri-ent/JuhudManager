import test from "node:test";
import assert from "node:assert/strict";

import {
  canAccessCountry
} from "../src/security/admin-authorization.js";

test("SUPER_ADMIN has global country access", () => {
  const roles = [{
    role_code: "SUPER_ADMIN",
    scope_type: "GLOBAL",
    country_code: null
  }];

  assert.equal(canAccessCountry(roles, "MY"), true);
  assert.equal(canAccessCountry(roles, "SG"), true);
  assert.equal(canAccessCountry(roles, "GB"), true);
});

test("Country ADMIN can access only the assigned country", () => {
  const roles = [{
    role_code: "ADMIN",
    scope_type: "COUNTRY",
    country_code: "MY"
  }];

  assert.equal(canAccessCountry(roles, "MY"), true);
  assert.equal(canAccessCountry(roles, "SG"), false);
});

test("Country ADMIN cannot access another country", () => {
  const roles = [{
    role_code: "ADMIN",
    scope_type: "COUNTRY",
    country_code: "SG"
  }];

  assert.equal(canAccessCountry(roles, "MY"), false);
});

test("No role grants no country access", () => {
  assert.equal(canAccessCountry([], "MY"), false);
  assert.equal(canAccessCountry(null, "MY"), false);
});

test("Invalid country code is denied", () => {
  const roles = [{
    role_code: "SUPER_ADMIN",
    scope_type: "GLOBAL",
    country_code: null
  }];

  assert.equal(canAccessCountry(roles, "my"), false);
  assert.equal(canAccessCountry(roles, "MYS"), false);
  assert.equal(canAccessCountry(roles, ""), false);
});

test("Malformed role records do not grant access", () => {
  const roles = [
    {
      role_code: "ADMIN",
      scope_type: "GLOBAL",
      country_code: null
    },
    {
      role_code: "SUPER_ADMIN",
      scope_type: "COUNTRY",
      country_code: "MY"
    }
  ];

  assert.equal(canAccessCountry(roles, "MY"), false);
});
