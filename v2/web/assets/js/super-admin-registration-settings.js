
import { apiRequest } from "./api.js";

const $ = id => document.getElementById(id);

const ACCESS_TOKEN_KEY = "jm_access_token";
const SETTINGS_PATH = "/super-admin/registration-lifecycle-settings";

let currentRetentionDays = null;

function showNotice(message, type = "info") {
  const notice = $("settingsNotice");

  notice.textContent = message;
  notice.className = `settings-notice ${type}`;
  notice.classList.remove("hidden");
}

function setLoading(loading, buttonText = "Saving...") {
  const button = $("saveSettingsButton");

  button.disabled = loading;
  button.textContent = loading
    ? buttonText
    : "Save Settings";
}

function renderSettings(settings) {
  currentRetentionDays = settings.retentionDays;

  $("retentionDays").value = String(settings.retentionDays);
  $("currentRetentionDays").textContent =
    `${settings.retentionDays} days`;

  $("retentionUpdatedAt").textContent =
    settings.updatedAt
      ? new Date(settings.updatedAt).toLocaleString()
      : "Not changed yet";

  $("retentionUpdatedBy").textContent =
    settings.updatedBy || "System default";

  $("retentionScope").textContent =
    "Applies to new registration drafts only. Existing drafts retain their original expiry date.";
}

async function loadSettings() {
  const token = sessionStorage.getItem(ACCESS_TOKEN_KEY);

  if (!token) {
    window.location.replace("./index.html");
    return;
  }

  $("loadSettingsButton").disabled = true;

  try {
    const result = await apiRequest(
      SETTINGS_PATH,
      null,
      token,
      "GET"
    );

    if (!result.ok || !result.settings) {
      throw new Error("Invalid settings response.");
    }

    renderSettings(result.settings);
    showNotice("Registration lifecycle settings loaded.", "success");
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      showNotice(
        "Access denied. A valid Super Admin session is required.",
        "error"
      );
    } else {
      showNotice(
        `Unable to load settings: ${error.message}`,
        "error"
      );
    }
  } finally {
    $("loadSettingsButton").disabled = false;
  }
}

async function saveSettings(event) {
  event.preventDefault();

  const token = sessionStorage.getItem(ACCESS_TOKEN_KEY);

  if (!token) {
    window.location.replace("./index.html");
    return;
  }

  const rawValue = $("retentionDays").value.trim();

  if (!/^\d+$/.test(rawValue)) {
    showNotice(
      "Enter a whole number between 1 and 365.",
      "error"
    );
    return;
  }

  const retentionDays = Number(rawValue);

  if (
    !Number.isInteger(retentionDays) ||
    retentionDays < 1 ||
    retentionDays > 365
  ) {
    showNotice(
      "Retention must be between 1 and 365 days.",
      "error"
    );
    return;
  }

  if (retentionDays === currentRetentionDays) {
    showNotice("No changes were made.", "info");
    return;
  }

  const confirmed = window.confirm(
    `Change registration draft retention from ${currentRetentionDays} to ${retentionDays} days?\n\nThis applies only to new registration drafts. Existing drafts will not be changed.`
  );

  if (!confirmed) {
    return;
  }

  setLoading(true);

  try {
    const result = await apiRequest(
      SETTINGS_PATH,
      { retentionDays },
      token,
      "PATCH"
    );

    if (!result.ok || !result.settings) {
      throw new Error("Invalid settings update response.");
    }

    renderSettings(result.settings);

    showNotice(
      `Registration draft retention updated to ${result.settings.retentionDays} days. The change has been recorded in the Audit Trail.`,
      "success"
    );
  } catch (error) {
    showNotice(
      `Unable to update settings: ${error.message}`,
      "error"
    );
  } finally {
    setLoading(false);
  }
}

$("settingsForm").addEventListener("submit", saveSettings);
$("loadSettingsButton").addEventListener("click", loadSettings);

$("backToDashboardButton").addEventListener("click", () => {
  window.location.href = "./dashboard.html";
});

loadSettings();
