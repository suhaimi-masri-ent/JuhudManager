function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function sendRegistrationDecisionEmail({
  apiKey,
  fromEmail,
  fromName = "JuhudManager",
  to,
  notificationId,
  notificationType,
  reason = null,
  permittedNextActions = []
}) {
  if (
    typeof apiKey !== "string" ||
    !apiKey.trim() ||
    typeof fromEmail !== "string" ||
    !fromEmail.trim() ||
    typeof to !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) ||
    typeof notificationId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(notificationId) ||
    ![
      "REGISTRATION_APPROVED",
      "REGISTRATION_REJECTED"
    ].includes(notificationType) ||
    !Array.isArray(permittedNextActions)
  ) {
    throw new TypeError("Registration notification configuration is invalid.");
  }

  const approved = notificationType === "REGISTRATION_APPROVED";

  const subject = approved
    ? "Keputusan Pendaftaran JuhudManager: Diluluskan"
    : "Keputusan Pendaftaran JuhudManager: Tidak Diluluskan";

  const heading = approved
    ? "Pendaftaran anda telah diluluskan"
    : "Pendaftaran anda tidak diluluskan";

  const message = approved
    ? [
        "Pendaftaran JuhudManager anda telah diluluskan.",
        "Sila buka portal JuhudManager untuk meneruskan proses pengaktifan akaun.",
        "Pengaktifan akaun dan penetapan kata laluan dilakukan sendiri oleh Applicant."
      ]
    : [
        "Pendaftaran JuhudManager anda tidak diluluskan.",
        "Anda boleh menyemak alasan keputusan dan tindakan seterusnya di portal JuhudManager."
      ];

  const safeReason = reason
    ? `<p><strong>Alasan:</strong> ${escapeHtml(reason)}</p>`
    : "";

  const actionLabels = {
    APPEAL: "Mengemukakan rayuan",
    START_NEW_REGISTRATION: "Memulakan pendaftaran baharu",
    SELF_SERVICE_ACCOUNT_ACTIVATION: "Meneruskan pengaktifan akaun sendiri"
  };

  const actions = permittedNextActions
    .filter(action => Object.hasOwn(actionLabels, action))
    .map(action => `<li>${actionLabels[action]}</li>`)
    .join("");

  const htmlContent = `
    <p>Assalamualaikum,</p>
    <h2>${heading}</h2>
    ${message.map(item => `<p>${item}</p>`).join("")}
    ${safeReason}
    ${actions ? `<p>Tindakan seterusnya:</p><ul>${actions}</ul>` : ""}
    <p>Sila log masuk atau buka portal rasmi JuhudManager untuk maklumat lanjut.</p>
    <p>JuhudManager</p>
  `;

  const textContent = [
    "Assalamualaikum,",
    "",
    heading,
    "",
    ...message,
    "",
    reason ? `Alasan: ${reason}` : "",
    "",
    "Tindakan seterusnya:",
    ...permittedNextActions
      .filter(action => Object.hasOwn(actionLabels, action))
      .map(action => `- ${actionLabels[action]}`),
    "",
    "Sila buka portal rasmi JuhudManager untuk maklumat lanjut.",
    "",
    "JuhudManager"
  ].filter(Boolean).join("\n");

  const response = await fetch(
    "https://api.brevo.com/v3/smtp/email",
    {
      method: "POST",
      headers: {
        "accept": "application/json",
        "api-key": apiKey,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        sender: {
          name: fromName,
          email: fromEmail
        },
        to: [{ email: to }],
        subject,
        htmlContent,
        textContent,
        headers: {
          idempotencyKey: notificationId
        }
      }),
      signal: AbortSignal.timeout(10000)
    }
  );

  if (!response.ok) {
    let errorPayload = null;

    try {
      errorPayload = await response.json();
    } catch {
      // A non-JSON provider response remains a delivery failure.
    }

    if (
      response.status === 400 &&
      errorPayload?.code === "duplicate_parameter"
    ) {
      return {
        accepted: true,
        duplicate: true
      };
    }

    throw new Error("Registration notification delivery failed.");
  }

  return {
    accepted: true,
    duplicate: false
  };
}
