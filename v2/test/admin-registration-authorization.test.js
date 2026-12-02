
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const route = await readFile(
  new URL(
    "../src/routes/admin-registrations.js",
    import.meta.url
  ),
  "utf8"
);

const authorization = await readFile(
  new URL(
    "../src/auth/authorization.js",
    import.meta.url
  ),
  "utf8"
);

test("admin registration route uses shared Admin role and country scope helpers", () => {
  assert.match(route, /requireAdminRole/);
  assert.match(route, /getUserCountryScope/);

  assert.match(
    route,
    /const administrator = await requireAdminRole/
  );

  assert.match(
    route,
    /const scope = await getUserCountryScope/
  );
});

test("Super Admin receives global country scope", () => {
  assert.match(
    authorization,
    /roleCodes\.includes\("SUPER_ADMIN"\)[\s\S]*?isGlobal:\s*true[\s\S]*?countryIds:\s*null/
  );
});

test("Country Admin receives only active assigned countries", () => {
  assert.match(
    authorization,
    /assignment_role_code = 'ADMIN'/
  );

  assert.match(
    authorization,
    /assignment_status = 'ACTIVE'/
  );

  assert.match(
    authorization,
    /c\.country_status = 'ACTIVE'/
  );

  assert.match(
    authorization,
    /isGlobal:\s*false/
  );
});

test("registration list restricts Country Admin to assigned Method A registrations", () => {
  assert.match(
    route,
    /registration_method = 'METHOD_A'/
  );

  assert.match(
    route,
    /a\.country_id = r\.registration_country_id/
  );

  assert.match(
    route,
    /a\.user_id = \?3/
  );

  assert.match(
    route,
    /registration_method IN \('METHOD_A', 'LEGACY'\)/
  );
});

test("registration detail, review and identity recovery enforce country scope", () => {
  assert.match(
    route,
    /a\.country_id = r\.registration_country_id/
  );

  assert.match(
    route,
    /a\.country_id = user_registration_reviews\.registration_country_id/
  );

  assert.match(
    route,
    /EXISTS \(\s*SELECT 1 FROM user_registration_reviews r/
  );

  assert.match(
    route,
    /scope\.isGlobal \? 1 : 0/
  );
});

test("Country Admin cannot approve assisted recovery", () => {
  assert.match(
    route,
    /administrator\.roleCode !== "SUPER_ADMIN"[\s\S]*?Super Admin access required for assisted recovery approval/
  );
});

test("Country Admin cannot issue recovery tokens", () => {
  assert.match(
    route,
    /administrator\.roleCode !== "SUPER_ADMIN"[\s\S]*?Super Admin access required for recovery token issuance/
  );
});

test("Country Admin role does not receive global scope", () => {
  assert.match(
    authorization,
    /if \(!roleCodes\.includes\("ADMIN"\)\)/
  );

  assert.match(
    authorization,
    /roleCode:\s*"ADMIN",\s*isGlobal:\s*false/
  );
});
