
import {
  apiRequest,
  showNotice,
  clearNotice,
  setLoading
} from "./api.js";

const $ = (id) => document.getElementById(id);

const state = {
  userId: null,
  emailIdentityId: null,
  email: null,
  recoveryGrant: null,
  registrationStep: "FORM",
  registrationMode: "START",
  idempotencyFingerprint: null,
  idempotencyKey: null
};

const STORAGE_KEY = "jm_v2_registration_request";

let otpResendInterval = null;

function stopOtpResendCountdown() {
  if (otpResendInterval) {
    clearInterval(otpResendInterval);
    otpResendInterval = null;
  }
}

function startOtpResendCountdown(seconds = 60) {
  stopOtpResendCountdown();

  const button = $("resendOtpButton");
  let remaining = Math.max(0, Number(seconds) || 60);

  function update() {
    button.disabled = remaining > 0;
    button.textContent = remaining > 0
      ? `Resend code (${remaining}s)`
      : "Resend verification code";

    if (remaining <= 0) stopOtpResendCountdown();
  }

  update();

  if (remaining > 0) {
    otpResendInterval = setInterval(() => {
      remaining -= 1;
      update();
    }, 1000);
  }
}

function maskEmail(value) {
  const parts = String(value || "").trim().split("@");

  if (parts.length !== 2) return "Not available";

  const local = parts[0];
  const masked = local.length <= 2
    ? `${local.charAt(0) || "*"}*`
    : `${local.slice(0, 2)}${"*".repeat(Math.min(local.length - 2, 6))}`;

  return `${masked}@${parts[1]}`;
}

function maskNationalId(value) {
  const id = String(value || "").replace(/\s/g, "");
  if (!id) return "Not available";

  return `${"*".repeat(Math.max(0, id.length - 4))}${id.slice(-4)}`;
}

function maskPhone(value) {
  const phone = String(value || "").replace(/\s/g, "");

  if (phone.length <= 4) return "****";

  return `${phone.slice(0, 3)}${"*".repeat(Math.min(phone.length - 5, 8))}${phone.slice(-2)}`;
}

function ensureProgressPanel() {
  let panel = $("registrationProgress");

  if (panel) return panel;

  panel = document.createElement("section");
  panel.id = "registrationProgress";
  panel.className = "small-note";
  panel.setAttribute("aria-live", "polite");
  panel.hidden = true;

  $("registrationFormView").appendChild(panel);

  return panel;
}

function showRegistrationProgress(data, status) {
  const panel = ensureProgressPanel();

  panel.hidden = false;
  panel.replaceChildren();

  const heading = document.createElement("strong");
  heading.textContent = "Registration progress";
  panel.appendChild(heading);

  const list = document.createElement("ul");

  const entries = [
    ["Full name", data.fullName],
    ["National ID", maskNationalId(data.nationalId)],
    ["Email", maskEmail(data.email)],
    ["WhatsApp", maskPhone(data.whatsapp)],
    ["Country", data.countryCode],
    ["Status", status]
  ];

  for (const [label, value] of entries) {
    const item = document.createElement("li");
    item.textContent = `${label}: ${value}`;
    list.appendChild(item);
  }

  panel.appendChild(list);
}

function showOtpView() {
  state.registrationStep = "OTP";

  $("registrationFormView").classList.add("hidden");
  $("recoveryView").classList.add("hidden");
  $("otpView").classList.remove("hidden");
  $("otpDestination").textContent = maskEmail(state.email);
  $("dot2").classList.add("active");
}

function enforceUppercaseInput(elementId) {
  const input = $(elementId);

  input.addEventListener("input", () => {
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const uppercaseValue = input.value.toUpperCase();

    if (input.value !== uppercaseValue) {
      input.value = uppercaseValue;

      if (start !== null && end !== null) {
        input.setSelectionRange(start, end);
      }
    }
  });
}

enforceUppercaseInput("fullName");
enforceUppercaseInput("countryCode");
enforceUppercaseInput("nationalId");

function setRegistrationMode(mode) {
  state.registrationMode = mode;

  const submitButton = $("registerButton");
  const modeButton = $("resumeRegistrationButton");
  const modeNote = $("registrationModeNote");

  if (mode === "RESUME") {
    submitButton.textContent = "Resume registration";
    modeButton.textContent = "Start a new registration";
    modeNote.textContent =
      "Enter the same details used in your previous registration. " +
      "Your original email address and identity details must match.";
  } else {
    submitButton.textContent = "Continue";
    modeButton.textContent = "Resume an incomplete registration";
    modeNote.textContent =
      "Already started registration but did not complete email verification? " +
      "Choose Resume to continue without creating another account.";
  }

  clearNotice();
}

function createResumeControls() {
  const form = $("registrationForm");

  const button = document.createElement("button");
  button.type = "button";
  button.id = "resumeRegistrationButton";
  button.className = "primary secondary";
  button.textContent = "Resume an incomplete registration";

  const note = document.createElement("p");
  note.id = "registrationModeNote";
  note.className = "small-note";
  note.textContent =
    "Already started registration but did not complete email verification? " +
    "Choose Resume to continue without creating another account.";

  form.insertAdjacentElement("afterend", button);
  button.insertAdjacentElement("afterend", note);

  button.addEventListener("click", () => {
    setRegistrationMode(
      state.registrationMode === "START" ? "RESUME" : "START"
    );
  });
}

createResumeControls();

function makeIdempotencyKey() {
  if (crypto.randomUUID) {
    return crypto.randomUUID().replace(/-/g, "");
  }

  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);

  return Array.from(
    bytes,
    byte => byte.toString(16).padStart(2, "0")
  ).join("");
}

async function hashFingerprint(data) {
  const canonical = JSON.stringify({
    fullName: data.fullName,
    countryCode: data.countryCode,
    nationalId: data.nationalId,
    email: data.email.toLowerCase(),
    whatsapp: data.whatsapp
  });

  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(
    new Uint8Array(digest),
    byte => byte.toString(16).padStart(2, "0")
  ).join("");
}

async function getRegistrationIdempotencyKey(data) {
  const fingerprint = await hashFingerprint(data);

  if (
    state.idempotencyFingerprint === fingerprint &&
    state.idempotencyKey
  ) {
    return state.idempotencyKey;
  }

  try {
    const saved = JSON.parse(
      sessionStorage.getItem(STORAGE_KEY) || "null"
    );

    if (
      saved &&
      saved.fingerprint === fingerprint &&
      typeof saved.key === "string"
    ) {
      state.idempotencyFingerprint = fingerprint;
      state.idempotencyKey = saved.key;
      return saved.key;
    }
  } catch {
    // Generate a new key if stored state is unavailable.
  }

  const key = makeIdempotencyKey();

  state.idempotencyFingerprint = fingerprint;
  state.idempotencyKey = key;

  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ fingerprint, key })
    );
  } catch {
    // Keep the key in memory for this page session.
  }

  return key;
}

function clearRegistrationIdempotencyKey() {
  state.idempotencyFingerprint = null;
  state.idempotencyKey = null;

  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore unavailable session storage.
  }
}

function getRegistrationData() {
  return {
    fullName: $("fullName").value.trim().toUpperCase(),
    countryCode: $("countryCode").value.trim().toUpperCase(),
    nationalId: $("nationalId").value.trim().toUpperCase(),
    email: $("registerEmail").value.trim(),
    whatsapp: $("whatsapp").value.trim()
  };
}

async function requestEmailOtp() {
  const result = await apiRequest(
    "/auth/otp/request",
    {
      userId: state.userId,
      identityId: state.emailIdentityId,
      destinationType: "EMAIL",
      destination: state.email
    }
  );

  startOtpResendCountdown(result.resendAfterSeconds || 60);

  return result;
}

async function resendRegistrationOtp() {
  const button = $("resendOtpButton");

  if (button.disabled) return;

  clearNotice();
  button.disabled = true;
  button.textContent = "Sending...";

  try {
    await requestEmailOtp();

    showNotice(
      "A new verification code has been requested. Please check your email.",
      "success"
    );
  } catch (error) {
    button.disabled = false;
    button.textContent = "Resend verification code";
    showNotice(error.message, "error");
  }
}

$("resendOtpButton").addEventListener(
  "click",
  resendRegistrationOtp
);

async function sendPasswordSetupEmail() {
  const button = $("requestSetupEmailButton");
  const status = $("setupEmailStatus");

  button.disabled = true;
  button.textContent = "Requesting email...";

  try {
    await apiRequest(
      "/auth/activation/request",
      { userId: state.userId }
    );

    status.textContent =
      "Password setup email request accepted. " +
      "If your account is eligible, an email will be sent. " +
      "Please check your inbox and spam folder.";

    button.textContent = "Resend password setup email";

    showNotice(
      "Password setup email request accepted.",
      "success"
    );
  } catch (error) {
    status.textContent =
      "Your email is verified, but the password setup email " +
      "request could not be completed. You can try again.";

    button.textContent = "Try again";
    showNotice(error.message, "error");
  } finally {
    button.disabled = false;
  }
}

$("requestSetupEmailButton").addEventListener(
  "click",
  sendPasswordSetupEmail
);

// =======================================================
// REGISTRATION START / MANUAL RESUME
// =======================================================

$("registrationForm").addEventListener("submit", async event => {
  event.preventDefault();
  clearNotice();

  const button = $("registerButton");
  setLoading(button, true, "Submitting...");

  const data = getRegistrationData();

  try {
    if (!/^[A-Z]{2}$/.test(data.countryCode)) {
      throw new Error(
        "Enter a valid two-letter issuing country code."
      );
    }

    if (
      !data.fullName ||
      !data.nationalId ||
      !data.email ||
      !data.whatsapp
    ) {
      throw new Error("Complete all registration fields.");
    }

    let result;

    if (state.registrationMode === "RESUME") {
      result = await apiRequest(
        "/auth/register/resume",
        data
      );
    } else {
      const idempotencyKey =
        await getRegistrationIdempotencyKey(data);

      result = await apiRequest(
        "/auth/register/start",
        data,
        null,
        "POST",
        { "Idempotency-Key": idempotencyKey }
      );
    }

    state.userId = result.userId;
    state.emailIdentityId =
      result.identities?.email?.identityId ||
      result.identityId ||
      result.emailIdentityId ||
      null;

    state.email = data.email;

    if (!state.userId || !state.emailIdentityId) {
      throw new Error(
        "Registration response is incomplete. Please contact support."
      );
    }

    showRegistrationProgress(
      data,
      result.resumed
        ? "Existing registration resumed"
        : "Registration saved"
    );

    showOtpView();

    try {
      await requestEmailOtp();

      showNotice(
        result.resumed
          ? "Your previous registration has been resumed. Please check your email for the verification code."
          : "Registration saved. Please check your email for the verification code.",
        "success"
      );
    } catch (otpError) {
      $("resendOtpButton").disabled = false;
      $("resendOtpButton").textContent = "Resend verification code";

      showNotice(
        "Your registration is saved, but the verification code " +
        "could not be requested. Use Resend verification code to try again. " +
        otpError.message,
        "error"
      );
    }
  } catch (error) {
    showNotice(error.message, "error");
  } finally {
    setLoading(button, false);
    button.textContent = state.registrationMode === "RESUME"
      ? "Resume registration"
      : "Continue";
  }
});

// =======================================================
// REGISTRATION RECOVERY - REQUEST OTP
// =======================================================

$("openRecoveryButton").addEventListener("click", () => {
  clearNotice();

  $("registrationFormView").classList.add("hidden");
  $("recoveryView").classList.remove("hidden");

  $("recoveryEmail").value = $("registerEmail").value.trim();
  $("recoveryOtpView").classList.add("hidden");
  $("recoveryContinueView").classList.add("hidden");

  state.recoveryGrant = null;
});

$("recoveryRequestForm").addEventListener("submit", async event => {
  event.preventDefault();
  clearNotice();

  const button = $("recoveryRequestButton");
  const email = $("recoveryEmail").value.trim();

  if (!email) {
    showNotice("Enter your original registration email address.", "error");
    return;
  }

  setLoading(button, true, "Requesting code...");

  try {
    await apiRequest(
      "/auth/register/recovery/request",
      { email }
    );

    state.email = email;

    $("recoveryOtpView").classList.remove("hidden");
    $("recoveryContinueView").classList.add("hidden");
    $("recoveryOtp").value = "";

    showNotice(
      "If an eligible incomplete registration exists, recovery instructions will be sent to its original email address. Check your inbox and spam folder.",
      "info"
    );
  } catch (error) {
    showNotice(error.message, "error");
  } finally {
    setLoading(button, false);
  }
});

// =======================================================
// REGISTRATION RECOVERY - VERIFY OTP
// =======================================================

$("recoveryVerifyForm").addEventListener("submit", async event => {
  event.preventDefault();
  clearNotice();

  const button = $("recoveryVerifyButton");
  const otp = $("recoveryOtp").value.trim();

  if (!/^\d{6}$/.test(otp)) {
    showNotice("Enter a valid six-digit recovery code.", "error");
    return;
  }

  setLoading(button, true, "Verifying...");

  try {
    const result = await apiRequest(
      "/auth/register/recovery/verify",
      {
        email: state.email,
        otp
      }
    );

    if (!result.verified || !result.recoveryGrant) {
      throw new Error(
        "Recovery verification could not be completed."
      );
    }

    state.recoveryGrant = result.recoveryGrant;

    $("recoveryContinueView").classList.remove("hidden");
    $("recoveryContinueStatus").textContent =
      "Recovery code verified. Continue within ten minutes to resume your original registration.";

    showNotice(
      "Recovery code verified successfully.",
      "success"
    );
  } catch (error) {
    showNotice(error.message, "error");
  } finally {
    setLoading(button, false);
  }
});

// =======================================================
// REGISTRATION RECOVERY - CONTINUE ORIGINAL DRAFT
// =======================================================

$("continueRecoveryButton").addEventListener("click", async () => {
  clearNotice();

  const button = $("continueRecoveryButton");

  if (!state.recoveryGrant || !state.email) {
    showNotice(
      "Recovery session is missing. Please request a new recovery code.",
      "error"
    );
    return;
  }

  setLoading(button, true, "Resuming registration...");

  try {
    const result = await apiRequest(
      "/auth/register/recovery/continue",
      {
        recoveryGrant: state.recoveryGrant
      }
    );

    if (
      !result.resumed ||
      !result.userId ||
      !result.identityId ||
      result.nextStep !== "REQUEST_EMAIL_OTP"
    ) {
      throw new Error(
        "The original registration could not be resumed."
      );
    }

    state.userId = result.userId;
    state.emailIdentityId = result.identityId;
    state.recoveryGrant = null;

    const originalEmail = state.email;

    if (
      result.email?.masked &&
      maskEmail(originalEmail) !== result.email.masked
    ) {
      throw new Error(
        "The supplied email does not match the original registration email."
      );
    }

    showRegistrationProgress(
      {
        fullName: result.fullName?.masked || "Verified registrant",
        nationalId: "Not requested during recovery",
        email: originalEmail,
        whatsapp: "Not requested during recovery",
        countryCode: "Previously submitted"
      },
      "Original registration resumed"
    );

    showOtpView();

    try {
      await requestEmailOtp();

      showNotice(
        "Your original registration has been resumed. A new verification code has been requested for the original email address.",
        "success"
      );
    } catch (otpError) {
      $("resendOtpButton").disabled = false;
      $("resendOtpButton").textContent = "Resend verification code";

      showNotice(
        "Registration was resumed, but the email verification code could not be requested. Use Resend verification code to try again. " +
        otpError.message,
        "error"
      );
    }
  } catch (error) {
    showNotice(error.message, "error");
  } finally {
    setLoading(button, false);
  }
});

// =======================================================
// RETURN FROM RECOVERY TO REGISTRATION FORM
// =======================================================

$("cancelRecoveryButton").addEventListener("click", () => {
  clearNotice();

  state.recoveryGrant = null;

  $("recoveryView").classList.add("hidden");
  $("registrationFormView").classList.remove("hidden");

  $("recoveryOtpView").classList.add("hidden");
  $("recoveryContinueView").classList.add("hidden");

  $("recoveryOtp").value = "";
});

// =======================================================
// NORMAL REGISTRATION OTP VERIFICATION
// =======================================================

$("otpForm").addEventListener("submit", async event => {
  event.preventDefault();
  clearNotice();

  const button = $("verifyButton");
  const otp = $("otpCode").value.trim();

  if (!/^\d{6}$/.test(otp)) {
    showNotice("Enter a valid six-digit code.", "error");
    return;
  }

  setLoading(button, true, "Verifying...");

  try {
    const result = await apiRequest(
      "/auth/otp/verify",
      {
        userId: state.userId,
        identityId: state.emailIdentityId,
        destinationType: "EMAIL",
        destination: state.email,
        otp
      }
    );

    if (!result.verified) {
      throw new Error("Email verification was not completed.");
    }

    state.registrationStep = "COMPLETE";
    stopOtpResendCountdown();
    clearRegistrationIdempotencyKey();

    $("otpView").classList.add("hidden");
    $("completeView").classList.remove("hidden");
    $("dot3").classList.add("active");

    showNotice("Email verified successfully.", "success");

    await sendPasswordSetupEmail();
  } catch (error) {
    showNotice(error.message, "error");
  } finally {
    setLoading(button, false);
  }
});

// =======================================================
// RETURN TO LOGIN
// =======================================================

$("backToLogin").addEventListener("click", () => {
  stopOtpResendCountdown();

  $("completeView").classList.add("hidden");
  $("otpView").classList.add("hidden");
  $("recoveryView").classList.add("hidden");
  $("registrationFormView").classList.remove("hidden");

  $("registrationForm").reset();
  $("otpForm").reset();
  $("recoveryRequestForm").reset();
  $("recoveryVerifyForm").reset();

  state.userId = null;
  state.emailIdentityId = null;
  state.email = null;
  state.recoveryGrant = null;
  state.registrationStep = "FORM";

  clearRegistrationIdempotencyKey();
  setRegistrationMode("START");

  $("dot2").classList.remove("active");
  $("dot3").classList.remove("active");

  $("resendOtpButton").disabled = true;
  $("resendOtpButton").textContent = "Resend code (60s)";

  $("setupEmailStatus").textContent =
    "Your email is verified. Request your password setup email.";

  $("requestSetupEmailButton").disabled = false;
  $("requestSetupEmailButton").textContent =
    "Send password setup email";

  const progress = $("registrationProgress");

  if (progress) {
    progress.hidden = true;
    progress.replaceChildren();
  }

  clearNotice();

  $("loginView").classList.remove("hidden");
  $("registerView").classList.add("hidden");
  $("tabs").classList.remove("hidden");
  $("loginTab").classList.add("active");
  $("registerTab").classList.remove("active");
});
