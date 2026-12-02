
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const calls = {
  registration: [],
  resume: [],
  otpRequest: [],
  otpVerify: [],
  recoveryRequest: [],
  recoveryVerify: [],
  recoveryContinue: [],
  activation: [],
  password: [],
  methodBActivation: [],  
};

const serviceErrors = {};

let registrationResult = {
  userId: "user-1",
  identityId: "identity-1",
  accountStatus: "DISABLED",
  registrationStatus: "AWAITING_EMAIL_VERIFICATION",
  nextStep: "REQUEST_EMAIL_OTP"
};

mock.module("../src/auth/registrations.js", {
  exports: {
    async createRegistrationDraft(input) {
      calls.registration.push(input);
      if (serviceErrors.registration) {
        throw serviceErrors.registration;
      }
      return registrationResult;
    },

    async resumeRegistrationDraft(input) {
      calls.resume.push(input);
      if (serviceErrors.resume) {
        throw serviceErrors.resume;
      }
      return {
        userId: "user-1",
        identityId: "identity-1",
        resumed: true,
        nextStep: "REQUEST_EMAIL_OTP"
      };
    }
  }
});

mock.module("../src/auth/otp.js", {
  exports: {
    async requestRegistrationOtp(input) {
      calls.otpRequest.push(input);
      if (serviceErrors.otpRequest) {
        throw serviceErrors.otpRequest;
      }
      return {
        requestId: "otp-request-1",
        destinationType: "EMAIL",
        expiresInMinutes: 5,
        resendAfterSeconds: 60,
        maxAttempts: 5
      };
    },

    async verifyRegistrationOtp(input) {
      calls.otpVerify.push(input);
      if (serviceErrors.otpVerify) {
        throw serviceErrors.otpVerify;
      }
      return {
        verified: true,
        registrationStatus: "PENDING_REVIEW",
        nextStep: "SET_PASSWORD"
      };
    }
  }
});

mock.module("../src/auth/otp-recovery.js", {
  exports: {
    async requestRegistrationRecoveryOtp(input) {
      calls.recoveryRequest.push(input);
      if (serviceErrors.recoveryRequest) {
        throw serviceErrors.recoveryRequest;
      }
      return {
        accepted: true,
        message: "If eligible, a recovery email will be sent."
      };
    },

    async verifyRegistrationRecoveryOtp(input) {
      calls.recoveryVerify.push(input);
      if (serviceErrors.recoveryVerify) {
        throw serviceErrors.recoveryVerify;
      }
      return {
        verified: true,
        recoveryGrant: "R".repeat(43),
        expiresInMinutes: 10
      };
    },

    async continueRegistrationRecovery(input) {
      calls.recoveryContinue.push(input);
      if (serviceErrors.recoveryContinue) {
        throw serviceErrors.recoveryContinue;
      }
      return {
        continued: true,
        userId: "user-1",
        identityId: "identity-1",
        nextStep: "REQUEST_EMAIL_OTP"
      };
    }
  }
});

mock.module("../src/auth/activation.js", {
  exports: {
    async issueActivationToken(input) {
      calls.activation.push(input);
      if (serviceErrors.activation) {
        throw serviceErrors.activation;
      }
      return { accepted: true };
    }
  }
});

mock.module("../src/auth/credentials.js", {
  exports: {
    async setInitialPassword(input) {
      calls.password.push(input);
      if (serviceErrors.password) {
        throw serviceErrors.password;
      }
      return { passwordSet: true };
    }
  }
});

mock.module("../src/auth/method-b-activation.js", {
  exports: {
    async completeMethodBActivation(input) {
      calls.methodBActivation.push(input);

      if (serviceErrors.methodBActivation) {
        throw serviceErrors.methodBActivation;
      }

      return {
        passwordSet: true,
        userId: "method-b-user",
        accountStatus: "ACTIVE",
        registrationStatus: "APPROVED",
        accessLevel: "LIMITED",
        nextStep: "LOGIN_LIMITED_ACCESS"
      };
    }
  }
});

mock.module("../src/auth/registration/method-b.js", {
  exports: {
    async createMethodBRegistrationDraft() {
      return {
        userId: "method-b-user",
        accountStatus: "DISABLED",
        registrationStatus: "AWAITING_ADMIN_VERIFICATION",
        nextStep: "ADMIN_VERIFICATION"
      };
    }
  }
});

const { handleAuthRequest } = await import("../src/routes/auth.js");

const env = {
  HMAC_SECRET: "test-only-hmac-secret-with-sufficient-entropy",
  DB: {
    prepare() {
      return {
        bind() {
          return this;
        },
        async first() {
          return { request_count: 1 };
        }
      };
    }
  }
};

const validRegistration = {
  fullName: "Test User",
  countryCode: "MY",
  nationalId: "900101-10-1234",
  email: "user@example.com",
  whatsapp: "+60123456789"
};

const validIdempotencyKey = "registration-request-123456";

function makeError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function send(
  path,
  body,
  method = "POST",
  testEnv = env,
  extraHeaders = {}
) {
  const headers = {
    "Content-Type": "application/json",
    "CF-Connecting-IP": "203.0.113.1",
    ...extraHeaders
  };

  const request = new Request(`https://example.test${path}`, {
    method,
    headers,
    body: body === undefined
      ? undefined
      : typeof body === "string"
        ? body
        : JSON.stringify(body)
  });

  return handleAuthRequest(
    request,
    testEnv,
    new URL(request.url)
  );
}

function resetCalls() {
  for (const value of Object.values(calls)) {
    value.length = 0;
  }

  for (const key of Object.keys(serviceErrors)) {
    delete serviceErrors[key];
  }

  registrationResult = {
    userId: "user-1",
    identityId: "identity-1",
    accountStatus: "DISABLED",
    registrationStatus: "AWAITING_EMAIL_VERIFICATION",
    nextStep: "REQUEST_EMAIL_OTP"
  };
}

test.beforeEach(resetCalls);

test("registration start rejects missing Idempotency-Key", async () => {
  const response = await send(
    "/auth/register/start",
    validRegistration
  );

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Idempotency-Key/i);
  assert.equal(calls.registration.length, 0);
});

test("registration start rejects invalid Idempotency-Key", async () => {
  const response = await send(
    "/auth/register/start",
    validRegistration,
    "POST",
    env,
    { "Idempotency-Key": "short" }
  );

  assert.equal(response.status, 400);
  assert.equal(calls.registration.length, 0);
});

test("registration start rejects unsupported Idempotency-Key characters", async () => {
  const response = await send(
    "/auth/register/start",
    validRegistration,
    "POST",
    env,
    { "Idempotency-Key": "registration key with spaces" }
  );

  assert.equal(response.status, 400);
  assert.equal(calls.registration.length, 0);
});

test("registration start rejects invalid JSON", async () => {
  const response = await send(
    "/auth/register/start",
    "{invalid-json",
    "POST",
    env,
    { "Idempotency-Key": validIdempotencyKey }
  );

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /valid JSON/i);
});

test("registration start rejects a body exceeding 16 KB", async () => {
  const response = await send(
    "/auth/register/start",
    "x".repeat(17000),
    "POST",
    env,
    { "Idempotency-Key": validIdempotencyKey }
  );

  assert.equal(response.status, 413);
  assert.match((await response.json()).error, /too large/i);
});

test("registration start delegates validation to registration service", async () => {
  serviceErrors.registration = makeError(
    "All registration details are required.",
    400
  );

  const response = await send(
    "/auth/register/start",
    { fullName: "Test User" },
    "POST",
    env,
    { "Idempotency-Key": validIdempotencyKey }
  );

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /registration details/i);
  assert.equal(calls.registration.length, 1);
});

test("registration start creates a draft and returns HTTP 201", async () => {
  const response = await send(
    "/auth/register/start",
    validRegistration,
    "POST",
    env,
    { "Idempotency-Key": validIdempotencyKey }
  );

  assert.equal(response.status, 201);

  const body = await response.json();

  assert.equal(body.ok, true);
  assert.equal(body.userId, "user-1");
  assert.equal(body.accountStatus, "DISABLED");
  assert.equal(body.registrationStatus, "AWAITING_EMAIL_VERIFICATION");
  assert.equal(calls.registration.length, 1);
  assert.equal(calls.registration[0].idempotencyKey, validIdempotencyKey);
  assert.equal(calls.registration[0].db, env.DB);
});

test("registration start returns HTTP 200 when an existing draft is resumed", async () => {
  registrationResult = {
    userId: "user-1",
    identityId: "identity-1",
    resumed: true,
    accountStatus: "DISABLED",
    registrationStatus: "AWAITING_EMAIL_VERIFICATION",
    nextStep: "REQUEST_EMAIL_OTP"
  };

  const response = await send(
    "/auth/register/start",
    validRegistration,
    "POST",
    env,
    { "Idempotency-Key": validIdempotencyKey }
  );

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.ok, true);
  assert.equal(body.resumed, true);
  assert.equal(body.userId, "user-1");
});

test("registration resume rejects missing registration details", async () => {
  const response = await send(
    "/auth/register/resume",
    { fullName: "Test User" }
  );

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /all registration details/i);
  assert.equal(calls.resume.length, 0);
});

test("registration resume rejects invalid country code", async () => {
  const response = await send(
    "/auth/register/resume",
    {
      ...validRegistration,
      countryCode: "MYS"
    }
  );

  assert.equal(response.status, 400);
  assert.equal(calls.resume.length, 0);
});

test("registration resume delegates all supplied details", async () => {
  const response = await send(
    "/auth/register/resume",
    validRegistration
  );

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.ok, true);
  assert.equal(body.resumed, true);
  assert.equal(calls.resume.length, 1);
  assert.equal(calls.resume[0].fullName, validRegistration.fullName);
  assert.equal(calls.resume[0].countryCode, "MY");
  assert.equal(calls.resume[0].nationalId, validRegistration.nationalId);
  assert.equal(calls.resume[0].email, validRegistration.email);
  assert.equal(calls.resume[0].whatsapp, validRegistration.whatsapp);
});

test("registration recovery request rejects missing email", async () => {
  const response = await send(
    "/auth/register/recovery/request",
    {}
  );

  assert.equal(response.status, 400);
  assert.equal(calls.recoveryRequest.length, 0);
});

test("registration recovery request rejects oversized email", async () => {
  const response = await send(
    "/auth/register/recovery/request",
    { email: "a".repeat(250) + "@example.com" }
  );

  assert.equal(response.status, 400);
  assert.equal(calls.recoveryRequest.length, 0);
});

test("registration recovery request delegates email and returns HTTP 202", async () => {
  const response = await send(
    "/auth/register/recovery/request",
    { email: "user@example.com" }
  );

  assert.equal(response.status, 202);
  assert.equal((await response.json()).ok, true);
  assert.equal(calls.recoveryRequest.length, 1);
  assert.equal(calls.recoveryRequest[0].email, "user@example.com");
});

test("registration recovery verification rejects malformed OTP", async () => {
  const response = await send(
    "/auth/register/recovery/verify",
    {
      email: "user@example.com",
      otp: "123"
    }
  );

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /six-digit OTP/i);
  assert.equal(calls.recoveryVerify.length, 0);
});

test("registration recovery verification delegates valid OTP", async () => {
  const response = await send(
    "/auth/register/recovery/verify",
    {
      email: "user@example.com",
      otp: "123456"
    }
  );

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.ok, true);
  assert.equal(body.verified, true);
  assert.equal(body.expiresInMinutes, 10);
  assert.equal(calls.recoveryVerify.length, 1);
  assert.equal(calls.recoveryVerify[0].otp, "123456");
});

test("registration recovery continuation rejects missing grant", async () => {
  const response = await send(
    "/auth/register/recovery/continue",
    {}
  );

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /recovery grant/i);
  assert.equal(calls.recoveryContinue.length, 0);
});

test("registration recovery continuation delegates valid grant", async () => {
  const grant = "R".repeat(43);

  const response = await send(
    "/auth/register/recovery/continue",
    { recoveryGrant: grant }
  );

  assert.equal(response.status, 200);
  assert.equal((await response.json()).continued, true);
  assert.equal(calls.recoveryContinue.length, 1);
  assert.equal(calls.recoveryContinue[0].recoveryGrant, grant);
});

test("OTP request rejects missing identity fields", async () => {
  const response = await send(
    "/auth/otp/request",
    { userId: "user-1" }
  );

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /identityId/i);
  assert.equal(calls.otpRequest.length, 0);
});

test("OTP request rejects unsupported destination type", async () => {
  const response = await send(
    "/auth/otp/request",
    {
      userId: "user-1",
      identityId: "identity-1",
      destinationType: "SMS",
      destination: "+60123456789"
    }
  );

  assert.equal(response.status, 400);
  assert.equal(calls.otpRequest.length, 0);
});

test("OTP request delegates valid email request", async () => {
  const response = await send(
    "/auth/otp/request",
    {
      userId: "user-1",
      identityId: "identity-1",
      destinationType: "EMAIL",
      destination: "user@example.com"
    }
  );

  assert.equal(response.status, 202);

  const body = await response.json();

  assert.equal(body.ok, true);
  assert.equal(body.resendAfterSeconds, 60);
  assert.equal(body.expiresInMinutes, 5);
  assert.equal(calls.otpRequest.length, 1);
  assert.equal(calls.otpRequest[0].userId, "user-1");
});

test("OTP verification rejects malformed OTP", async () => {
  const response = await send(
    "/auth/otp/verify",
    {
      userId: "user-1",
      identityId: "identity-1",
      destinationType: "EMAIL",
      destination: "user@example.com",
      otp: "123"
    }
  );

  assert.equal(response.status, 400);
  assert.equal(calls.otpVerify.length, 0);
});

test("OTP verification delegates valid six-digit OTP", async () => {
  const response = await send(
    "/auth/otp/verify",
    {
      userId: "user-1",
      identityId: "identity-1",
      destinationType: "EMAIL",
      destination: "user@example.com",
      otp: "123456"
    }
  );

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.ok, true);
  assert.equal(body.verified, true);
  assert.equal(body.registrationStatus, "PENDING_REVIEW");
  assert.equal(calls.otpVerify.length, 1);
});

test("activation request rejects missing user ID", async () => {
  const response = await send(
    "/auth/activation/request",
    {}
  );

  assert.equal(response.status, 400);
  assert.equal(calls.activation.length, 0);
});

test("activation request returns generic accepted response", async () => {
  const response = await send(
    "/auth/activation/request",
    { userId: "user-1" }
  );

  assert.equal(response.status, 202);

  const body = await response.json();

  assert.equal(body.ok, true);
  assert.match(body.message, /if the account is eligible/i);
  assert.equal(calls.activation.length, 1);
});

test("activation request hides ineligible account status", async () => {
  serviceErrors.activation = makeError("Account not eligible.", 409);

  const response = await send(
    "/auth/activation/request",
    { userId: "user-1" }
  );

  assert.equal(response.status, 202);
  assert.match((await response.json()).message, /if the account is eligible/i);
});

test("password setup rejects malformed setup token", async () => {
  const response = await send(
    "/auth/password/setup",
    {
      setupToken: "invalid",
      password: "A-Strong-Password-123!"
    }
  );

  assert.equal(response.status, 400);
  assert.equal(calls.password.length, 0);
});

test("password setup delegates valid token", async () => {
  const response = await send(
    "/auth/password/setup",
    {
      setupToken: "A".repeat(43),
      password: "A-Strong-Password-123!"
    }
  );

  assert.equal(response.status, 200);
  assert.equal((await response.json()).passwordSet, true);
  assert.equal(calls.password.length, 1);
});

test("Method B activation rejects malformed activation details", async () => {
  const response = await send(
    "/auth/method-b/activation/complete",
    {
      activationCodeId: "invalid-id",
      activationCode: "123456",
      password: "A-Strong-Password-123!"
    }
  );

  assert.equal(response.status, 400);
  assert.equal(calls.methodBActivation.length, 0);
});

test("Method B activation delegates valid code and password", async () => {
  const activationCodeId =
    "123e4567-e89b-42d3-a456-426614174000";

  const response = await send(
    "/auth/method-b/activation/complete",
    {
      activationCodeId,
      activationCode: "123456789012",
      password: "A-Strong-Password-123!"
    }
  );

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.ok, true);
  assert.equal(body.passwordSet, true);
  assert.equal(body.accountStatus, "ACTIVE");
  assert.equal(body.accessLevel, "LIMITED");

  assert.equal(calls.methodBActivation.length, 1);
  assert.equal(
    calls.methodBActivation[0].activationCodeId,
    activationCodeId
  );
  assert.equal(
    calls.methodBActivation[0].activationCode,
    "123456789012"
  );
});

test("Method B activation preserves service errors", async () => {
  serviceErrors.methodBActivation = makeError(
    "Activation code is invalid or no longer available.",
    409
  );

  const response = await send(
    "/auth/method-b/activation/complete",
    {
      activationCodeId:
        "123e4567-e89b-42d3-a456-426614174000",
      activationCode: "123456789012",
      password: "A-Strong-Password-123!"
    }
  );

  assert.equal(response.status, 409);
  assert.equal(calls.methodBActivation.length, 1);
});

test("service errors preserve their HTTP status", async () => {
  serviceErrors.resume = makeError(
    "Registration draft has expired.",
    409
  );

  const response = await send(
    "/auth/register/resume",
    validRegistration
  );

  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /expired/i);
});

test("unmatched route returns null", async () => {
  const response = await send(
    "/auth/not-implemented",
    {},
    "POST"
  );

  assert.equal(response, null);
});
