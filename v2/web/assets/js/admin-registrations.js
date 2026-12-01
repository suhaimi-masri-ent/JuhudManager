
import { apiRequest } from "./api.js";

const $ = (id) => document.getElementById(id);

const ACCESS_TOKEN_KEY = "jm_access_token";
const USER_KEY = "jm_user";

let selectedUserId = null;
let selectedRegistrationMethod = null;
let currentRegistration = null;
let recoveryTokenVisible = false;

function token() {
  return sessionStorage.getItem(ACCESS_TOKEN_KEY);
}

function notice(message, isError = false) {
  const element = $("pageNotice");
  element.textContent = message;
  element.classList.remove("hidden");
  element.style.borderColor = isError ? "#e7b8b4" : "#d8e4dc";
  element.style.color = isError ? "#9f241b" : "#365b45";
}

function clearNotice() {
  $("pageNotice").classList.add("hidden");
  $("pageNotice").textContent = "";
}

function clearSession() {
  sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
}

function redirectToLogin() {
  window.location.replace("./index.html");
}

function addText(parent, tag, className, value) {
  const element = document.createElement(tag);

  if (className) {
    element.className = className;
  }

  element.textContent = value ?? "";
  parent.appendChild(element);

  return element;
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(date);
}

function setButton(button, disabled, text) {
  button.disabled = disabled;
  button.textContent = text;
}

function isMethodB(method) {
  return method === "METHOD_B";
}

function isSessionError(error) {
  return (
    error.message === "Invalid or expired session." ||
    error.message === "A valid Bearer token is required."
  );
}

function handleSessionError(error) {
  if (!isSessionError(error)) return false;

  clearSession();
  redirectToLogin();

  return true;
}

function clearTokenDisplay() {
  recoveryTokenVisible = false;

  $("recoveryTokenValue").value = "";
  $("recoverySetupUrl").value = "";
  $("recoveryTokenExpiry").textContent = "";

  $("recoveryTokenResult").classList.add("hidden");
}

function resetForms() {
  $("recoveryForm").reset();
  $("assistedApprovalForm").reset();
  clearTokenDisplay();
}

function setRecoveryVisibility(method) {
  const methodB = isMethodB(method);

  $("recoveryForm").classList.toggle("hidden", methodB);
  $("assistedRecoveryPanel").classList.toggle("hidden", methodB);
}

function showAssistedRecoveryStatus(registration) {
  const status = $("assistedRecoveryStatus");
  const approvedAt = registration.adminAssistedRecoveryAt;

  if (approvedAt) {
    status.textContent =
      "Admin-assisted recovery approved on " +
      formatDate(approvedAt) +
      ". Email verification remains pending.";

    status.classList.remove("is-blocked");

    $("assistedApprovalForm").classList.add("hidden");
    $("tokenIssueSection").classList.remove("hidden");

    return;
  }

  status.textContent =
    "Not yet approved. Correct the identity details first, then independently verify the owner and approve recovery.";

  status.classList.remove("is-blocked");

  $("assistedApprovalForm").classList.remove("hidden");
  $("tokenIssueSection").classList.add("hidden");
}

function renderRegistrationList(list, registrations, emptyMessage) {
  list.replaceChildren();

  if (!registrations.length) {
    addText(list, "p", "muted", emptyMessage);
    return;
  }

  for (const registration of registrations) {
    const item = document.createElement("article");
    item.className = "registration-item";

    const details = document.createElement("div");
    details.className = "registration-item-details";

    addText(
      details,
      "strong",
      "",
      registration.fullName || "Unnamed registration"
    );

    addText(
      details,
      "span",
      "",
      registration.email || "Email not available"
    );

    const method = registration.registrationMethod || "UNKNOWN";

    addText(
      details,
      "small",
      "",
      `Method: ${method}`
    );

    if (registration.countryName) {
      addText(
        details,
        "small",
        "",
        `Country: ${registration.countryName}`
      );
    }

    addText(
      details,
      "small",
      "",
      `Created ${formatDate(registration.createdAt)}`
    );

    const selectButton = document.createElement("button");
    selectButton.type = "button";
    selectButton.className = "admin-secondary-button";
    selectButton.textContent = "Open";

    selectButton.addEventListener("click", () => {
      loadDetails(registration.userId, method);
    });

    item.append(details, selectButton);
    list.appendChild(item);
  }
}

async function loadListSection({
  elementId,
  endpoint,
  emptyMessage,
  methods
}) {
  const list = $(elementId);

  list.replaceChildren();
  addText(list, "p", "muted", "Loading registrations…");

  try {
    const result = await apiRequest(
      endpoint,
      null,
      token()
    );

    const registrations = (result.registrations || []).map(
      registration => ({
        ...registration,
        registrationMethod:
          registration.registrationMethod ||
          methods
      })
    );

    renderRegistrationList(
      list,
      registrations,
      emptyMessage
    );

    return {
      ok: true,
      registrations
    };
  } catch (error) {
    list.replaceChildren();

    addText(
      list,
      "p",
      "muted",
      `Unable to load this list: ${error.message}`
    );

    handleSessionError(error);

    return {
      ok: false,
      error
    };
  }
}


async function loadPendingReviewList() {
  const list = $("pendingReviewList");

  list.replaceChildren();
  addText(list, "p", "muted", "Loading registrations…");

  const endpoints = [
    {
      endpoint: "/admin/registrations?status=PENDING_REVIEW&limit=50",
      fallbackMethod: "METHOD_A"
    },
    {
      endpoint: "/admin/method-b/registrations?status=PENDING_REVIEW&limit=50",
      fallbackMethod: "METHOD_B"
    }
  ];

  const results = await Promise.allSettled(
    endpoints.map(item =>
      apiRequest(item.endpoint, null, token())
    )
  );

  const registrations = [];
  const errors = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      const rows = result.value.registrations || [];

      registrations.push(
        ...rows.map(registration => ({
          ...registration,
          registrationMethod:
            registration.registrationMethod ||
            endpoints[index].fallbackMethod
        }))
      );
    } else {
      errors.push(result.reason);
    }
  });

  if (errors.some(isSessionError)) {
    handleSessionError(errors.find(isSessionError));
    return;
  }

  if (registrations.length > 0) {
    renderRegistrationList(
      list,
      registrations,
      "No registrations are currently pending Admin review."
    );
  } else if (errors.length === 0) {
    renderRegistrationList(
      list,
      [],
      "No registrations are currently pending Admin review."
    );
  } else {
    list.replaceChildren();

    addText(
      list,
      "p",
      "muted",
      "Unable to load Pending Admin Review: " +
        errors.map(error => error.message).join("; ")
    );
  }

  return errors;
}

async function loadRegistrations() {
  clearNotice();

  const results = await Promise.all([
    loadListSection({
      elementId: "registrationList",
      endpoint:
        "/admin/registrations?status=AWAITING_EMAIL_VERIFICATION&limit=50",
      emptyMessage:
        "No registrations are currently awaiting email verification.",
      methods: "METHOD_A / LEGACY"
    }),

    loadPendingReviewList(),

    loadListSection({
      elementId: "awaitingAdminVerificationList",
      endpoint:
        "/admin/method-b/registrations?status=AWAITING_ADMIN_VERIFICATION&limit=50",
      emptyMessage:
        "No registrations are currently awaiting Admin verification.",
      methods: "METHOD_B"
    })
  ]);

  const errors = results.flatMap(result => {
    if (Array.isArray(result)) return result;

    if (result && result.ok === false) {
      return [result.error];
    }

    return [];
  }).filter(Boolean);

  if (errors.some(isSessionError)) {
    return;
  }

  if (errors.length) {
    notice(
      "Some registration lists could not be loaded. Check the individual list messages.",
      true
    );
  }
}

  // Pending Admin Review combines Method A/LEGACY and Method B.
  const pendingList = $("pendingReviewList");
  pendingList.replaceChildren();
  addText(pendingList, "p", "muted", "Loading registrations…");

  const pendingResults = await Promise.all([
    loadListSection({
      elementId: "pendingReviewList",
      endpoint:
        "/admin/registrations?status=PENDING_REVIEW&limit=50",
      emptyMessage:
        "No registrations are currently pending Admin review.",
      methods: "METHOD_A / LEGACY"
    }),

    loadListSection({
      elementId: "pendingReviewList",
      endpoint:
        "/admin/method-b/registrations?status=PENDING_REVIEW&limit=50",
      emptyMessage:
        "No registrations are currently pending Admin review.",
      methods: "METHOD_B"
    })
  ]);

  const pendingRegistrations = [];

  for (const result of pendingResults) {
    if (result.ok) {
      pendingRegistrations.push(...result.registrations);
    }
  }

  renderRegistrationList(
    pendingList,
    pendingRegistrations,
    "No registrations are currently pending Admin review."
  );

  const errors = [
    ...results.filter(result => !result.ok),
    ...pendingResults.filter(result => !result.ok)
  ];

  if (errors.some(result => isSessionError(result.error))) {
    return;
  }

  if (errors.length) {
    notice(
      "Some registration lists could not be loaded. Check the individual list messages.",
      true
    );
  }
}

async function loadDetails(userId, method) {
  clearNotice();

  selectedUserId = userId;
  selectedRegistrationMethod = method;
  currentRegistration = null;

  $("detailPanel").classList.remove("hidden");
  $("identityList").replaceChildren();

  addText(
    $("identityList"),
    "p",
    "muted",
    "Loading identity records…"
  );

  resetForms();

  setRecoveryVisibility(method);

  if (isMethodB(method)) {
    $("assistedRecoveryStatus").textContent =
      "Recovery controls are not available for Method B.";
  } else {
    $("assistedRecoveryStatus").textContent =
      "Loading recovery status…";

    $("assistedApprovalForm").classList.remove("hidden");
    $("tokenIssueSection").classList.add("hidden");
  }

  try {
    const endpoint = isMethodB(method)
      ? `/admin/method-b/registrations/${encodeURIComponent(userId)}`
      : `/admin/registrations/${encodeURIComponent(userId)}`;

    const result = await apiRequest(
      endpoint,
      null,
      token()
    );

    if (
      selectedUserId !== userId ||
      selectedRegistrationMethod !== method
    ) {
      return;
    }

    const registration = result.registration;
    currentRegistration = registration;

    $("selectedName").textContent =
      registration.fullName || "—";

    $("selectedEmail").textContent =
      registration.email || "—";

    $("selectedStatus").textContent =
      registration.registrationStatus || "—";

    $("selectedAccountStatus").textContent =
      registration.accountStatus || "—";

    const identityList = $("identityList");
    identityList.replaceChildren();

    if (!result.identities?.length) {
      addText(
        identityList,
        "p",
        "muted",
        "No identity records found."
      );
    } else {
      for (const identity of result.identities) {
        const row = document.createElement("div");
        row.className = "identity-row";

        const countryCode = isMethodB(method)
          ? identity.issuerCountryCode
          : identity.countryCode;

        const label = identity.type === "NATIONAL_ID"
          ? `National ID${countryCode ? ` (${countryCode})` : ""}`
          : identity.type;

        addText(row, "strong", "", label);

        // Never display raw identity values.
        const maskedValue = isMethodB(method)
          ? "Hidden for security"
          : identity.maskedValue || "Hidden for security";

        addText(row, "span", "", maskedValue);

        addText(
          row,
          "span",
          "status-pill",
          identity.status || "UNKNOWN"
        );

        identityList.appendChild(row);
      }
    }

    if (isMethodB(method)) {
      setRecoveryVisibility(method);
    } else {
      showAssistedRecoveryStatus(registration);
    }

    $("detailPanel").scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  } catch (error) {
    notice(error.message, true);
    handleSessionError(error);
  }
}

async function submitIdentityRecovery(event) {
  event.preventDefault();

  if (!selectedUserId || isMethodB(selectedRegistrationMethod)) {
    notice("Identity recovery is only available for Method A / LEGACY.", true);
    return;
  }

  const button = $("submitRecoveryButton");
  const nationalId = $("nationalId").value.trim();
  const whatsapp = $("whatsapp").value.trim();

  if (!nationalId && !whatsapp) {
    notice("Enter at least one corrected identity.", true);
    return;
  }

  const body = {
    countryCode: $("countryCode").value.trim().toUpperCase(),
    nationalId,
    whatsapp,
    reason: $("reason").value.trim(),
    verificationMethod: $("verificationMethod").value,
    ownerVerified: $("ownerVerified").checked
  };

  setButton(button, true, "Saving identity correction…");

  try {
    const userId = selectedUserId;

    const result = await apiRequest(
      `/admin/registrations/${encodeURIComponent(userId)}/recover-identities`,
      body,
      token()
    );

    await loadDetails(userId, selectedRegistrationMethod);
    await loadRegistrations();

    notice(
      result.message ||
      "Identity correction saved. New identity records remain UNVERIFIED."
    );
  } catch (error) {
    notice(error.message, true);
    handleSessionError(error);
  } finally {
    setButton(button, false, "Save identity correction");
  }
}

async function submitAssistedApproval(event) {
  event.preventDefault();

  if (!selectedUserId || isMethodB(selectedRegistrationMethod)) {
    notice("Admin-assisted recovery is only available for Method A / LEGACY.", true);
    return;
  }

  const button = $("approveAssistedRecoveryButton");

  const body = {
    ownerVerified: $("approvalOwnerVerified").checked,
    verificationMethod: $("approvalVerificationMethod").value,
    reason: $("approvalReason").value.trim()
  };

  if (body.ownerVerified !== true) {
    notice("Confirm independent owner verification before approval.", true);
    return;
  }

  if (!body.verificationMethod) {
    notice("Select the owner verification method.", true);
    return;
  }

  if (body.reason.length < 10 || body.reason.length > 1000) {
    notice("Approval reason must contain 10 to 1000 characters.", true);
    return;
  }

  const confirmed = window.confirm(
    "Approve Admin-assisted recovery for this account?\n\n" +
    "The email identity will remain PENDING. " +
    "The account will not be marked as email verified."
  );

  if (!confirmed) return;

  const userId = selectedUserId;

  setButton(button, true, "Approving recovery…");

  try {
    const result = await apiRequest(
      `/admin/registrations/${encodeURIComponent(userId)}/approve-assisted-recovery`,
      body,
      token()
    );

    await loadDetails(userId, selectedRegistrationMethod);
    await loadRegistrations();

    notice(
      result.message ||
      "Admin-assisted recovery approved. Email remains unverified."
    );
  } catch (error) {
    notice(error.message, true);
    handleSessionError(error);
  } finally {
    setButton(button, false, "Approve assisted recovery");
  }
}

function buildPasswordSetupUrl(recoveryToken) {
  const setupUrl = new URL(
    "./password-setup.html",
    window.location.href
  );

  setupUrl.search = "";
  setupUrl.searchParams.set("token", recoveryToken);

  return setupUrl.toString();
}

async function issueRecoveryToken() {
  if (!selectedUserId || isMethodB(selectedRegistrationMethod)) {
    notice("Recovery tokens are only available for Method A / LEGACY.", true);
    return;
  }

  if (!currentRegistration?.adminAssistedRecoveryAt) {
    notice("Approve assisted recovery before issuing a token.", true);
    return;
  }

  const confirmed = window.confirm(
    "Issue a new one-time password setup token?\n\n" +
    "Any previous active recovery token will be invalidated. " +
    "The new token expires in 15 minutes and must be handed directly to the verified account owner."
  );

  if (!confirmed) return;

  const button = $("issueRecoveryTokenButton");
  const userId = selectedUserId;

  clearTokenDisplay();
  setButton(button, true, "Issuing token…");

  try {
    const result = await apiRequest(
      `/admin/registrations/${encodeURIComponent(userId)}/issue-recovery-token`,
      {},
      token()
    );

    const recovery = result.recovery;

    if (
      !recovery ||
      typeof recovery.token !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(recovery.token)
    ) {
      throw new Error(
        "The server response did not contain a valid recovery token."
      );
    }

    const setupUrl = buildPasswordSetupUrl(recovery.token);

    $("recoveryTokenValue").value = recovery.token;
    $("recoverySetupUrl").value = setupUrl;
    $("recoveryTokenExpiry").textContent =
      `Expires: ${formatDate(recovery.expiresAt)}. ` +
      "This token can only be used once.";

    $("recoveryTokenResult").classList.remove("hidden");

    recoveryTokenVisible = true;

    $("recoveryTokenResult").scrollIntoView({
      behavior: "smooth",
      block: "nearest"
    });

    notice(
      "Token issued. Hand it directly to the independently verified account owner."
    );
  } catch (error) {
    notice(error.message, true);
    handleSessionError(error);
  } finally {
    setButton(
      button,
      false,
      "Issue one-time password setup token"
    );
  }
}

async function copyValue(value, successMessage) {
  if (!value) {
    notice("There is nothing to copy.", true);
    return;
  }

  try {
    await navigator.clipboard.writeText(value);
    notice(successMessage);
  } catch {
    notice(
      "Clipboard access is unavailable. Select and copy the displayed value manually.",
      true
    );
  }
}

async function logout() {
  const button = $("logoutButton");
  const currentToken = token();

  if (!currentToken) {
    clearSession();
    redirectToLogin();
    return;
  }

  setButton(button, true, "Logging out…");

  try {
    await apiRequest("/auth/logout", {}, currentToken);
  } catch {
    // Local credentials are cleared even if server-side logout fails.
  }

  clearSession();
  redirectToLogin();
}

$("refreshButton").addEventListener("click", loadRegistrations);

$("recoveryForm").addEventListener(
  "submit",
  submitIdentityRecovery
);

$("assistedApprovalForm").addEventListener(
  "submit",
  submitAssistedApproval
);

$("issueRecoveryTokenButton").addEventListener(
  "click",
  issueRecoveryToken
);

$("copyRecoveryTokenButton").addEventListener("click", () => {
  if (!recoveryTokenVisible) return;

  copyValue(
    $("recoveryTokenValue").value,
    "Recovery token copied."
  );
});

$("copyRecoveryUrlButton").addEventListener("click", () => {
  if (!recoveryTokenVisible) return;

  copyValue(
    $("recoverySetupUrl").value,
    "Password setup link copied."
  );
});

$("cancelSelectionButton").addEventListener("click", () => {
  selectedUserId = null;
  selectedRegistrationMethod = null;
  currentRegistration = null;

  resetForms();
  setRecoveryVisibility(null);

  $("detailPanel").classList.add("hidden");
});

$("logoutButton").addEventListener("click", logout);

if (!token()) {
  redirectToLogin();
} else {
  loadRegistrations();
}
