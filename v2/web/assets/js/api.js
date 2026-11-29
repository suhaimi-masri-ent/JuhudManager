
import { API_BASE } from "./config.js";

export async function apiRequest(
  path,
  body,
  token,
  method = null,
  additionalHeaders = {}
) {
  if (!API_BASE) {
    throw new Error(
      "API is not connected yet. Configure the V2 Worker URL first."
    );
  }

  const requestMethod = method || (body ? "POST" : "GET");

  const headers = {
    "Content-Type": "application/json",
    ...additionalHeaders
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(
    `${API_BASE.replace(/\/$/, "")}${path}`,
    {
      method: requestMethod,
      headers,
      body: body !== null && body !== undefined
        ? JSON.stringify(body)
        : undefined,
      cache: "no-store"
    }
  );

  let result = {};

  try {
    result = await response.json();
  } catch {
    throw new Error("Invalid response from authentication service.");
  }

  if (!response.ok) {
    const error = new Error(
      result.error || "The request could not be completed."
    );

    error.status = response.status;
    error.retryAfterSeconds = Number(
      response.headers.get("Retry-After") || 0
    );

    throw error;
  }

  return result;
}

export function showNotice(message, type = "info") {
  const box = document.getElementById("notice");
  if (!box) return;

  box.textContent = message;
  box.className = `notice show ${type}`;
}

export function clearNotice() {
  const box = document.getElementById("notice");
  if (!box) return;

  box.className = "notice";
  box.textContent = "";
}

export function setLoading(button, loading, text) {
  if (!button) return;

  button.disabled = loading;

  if (loading) {
    button.dataset.originalText = button.textContent;
    button.textContent = text || "Please wait...";
  } else {
    button.textContent =
      button.dataset.originalText || button.textContent;
    delete button.dataset.originalText;
  }
}
