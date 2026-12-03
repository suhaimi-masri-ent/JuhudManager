
export async function sendPasswordResetEmail({
  apiKey,
  fromEmail,
  fromName = "JuhudManager",
  to,
  resetUrl,
  expiresInMinutes = 15
}) {
  if (
    typeof apiKey !== "string" ||
    apiKey.trim().length === 0 ||
    typeof fromEmail !== "string" ||
    fromEmail.trim().length === 0 ||
    typeof to !== "string" ||
    to.trim().length === 0
  ) {
    throw new TypeError("Brevo email configuration is incomplete.");
  }

  const parsedUrl = new URL(resetUrl);

  if (parsedUrl.protocol !== "https:") {
    throw new TypeError("Password reset URL must use HTTPS.");
  }

  const safeUrl = parsedUrl.toString()
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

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
        subject: "Arahan Tetapan Semula Kata Laluan JuhudManager",
        htmlContent: `
          <p>Assalamualaikum,</p>
          <p>Kami menerima permintaan untuk menetapkan semula kata laluan akaun JuhudManager.</p>
          <p>
            <a href="${safeUrl}">Tetapkan semula kata laluan</a>
          </p>
          <p>Pautan ini sah selama ${expiresInMinutes} minit.</p>
          <p>Jika anda tidak membuat permintaan ini, abaikan e-mel ini.</p>
          <p>JuhudManager</p>
        `,
        textContent: [
          "Assalamualaikum ...wbkt,",
          "",
          "Kami menerima permintaan untuk menetapkan semula kata laluan akaun JuhudManager.",
          "",
          `Buka pautan ini: ${parsedUrl.toString()}`,
          "",
          `Pautan ini sah selama ${expiresInMinutes} minit.`,
          "Jika anda tidak membuat permintaan ini, abaikan e-mel ini.",
          "",
          "JuhudManager"
        ].join("\n")
      }),
      signal: AbortSignal.timeout(10000)
    }
  );

  if (!response.ok) {
    // Do not expose provider response or credentials to the caller.
    throw new Error("Password reset email delivery failed.");
  }

  return { accepted: true };
}
