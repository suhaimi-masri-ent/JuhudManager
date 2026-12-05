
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


export async function sendRegistrationEmailOtp({
  apiKey,
  fromEmail,
  fromName = "JuhudManager",
  to,
  otp,
  expiresInMinutes = 5
}) {
  if (
    typeof apiKey !== "string" ||
    apiKey.trim().length === 0 ||
    typeof fromEmail !== "string" ||
    fromEmail.trim().length === 0 ||
    typeof to !== "string" ||
    to.trim().length === 0 ||
    typeof otp !== "string" ||
    !/^\d{6}$/.test(otp)
  ) {
    throw new TypeError("Registration OTP email configuration is incomplete.");
  }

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
        subject: "Pengesahan E-mel Pendaftaran JuhudManager",
        htmlContent: `
          <p>Assalamualaikum,</p>
          <p>Gunakan kod berikut untuk mengesahkan alamat e-mel bagi pendaftaran JuhudManager:</p>
          <h2>${otp}</h2>
          <p>Kod ini sah selama ${expiresInMinutes} minit.</p>
          <p>Jangan kongsi kod ini dengan sesiapa.</p>
          <p>Jika anda tidak membuat permintaan ini, abaikan e-mel ini.</p>
          <p>JuhudManager</p>
        `,
        textContent: [
          "Assalamualaikum,",
          "",
          "Kod pengesahan e-mel pendaftaran JuhudManager:",
          "",
          otp,
          "",
          `Kod ini sah selama ${expiresInMinutes} minit.`,
          "Jangan kongsi kod ini dengan sesiapa.",
          "Jika anda tidak membuat permintaan ini, abaikan e-mel ini.",
          "",
          "JuhudManager"
        ].join("\n")
      }),
      signal: AbortSignal.timeout(10000)
    }
  );

  if (!response.ok) {
    throw new Error("Registration OTP email delivery failed.");
  }

  return { accepted: true };
}


export async function sendAccountActivationEmail({
  apiKey,
  fromEmail,
  fromName = "JuhudManager",
  to,
  activationUrl,
  expiresInMinutes = 30
}) {
  if (
    typeof apiKey !== "string" ||
    apiKey.trim().length === 0 ||
    typeof fromEmail !== "string" ||
    fromEmail.trim().length === 0 ||
    typeof to !== "string" ||
    to.trim().length === 0 ||
    typeof activationUrl !== "string" ||
    activationUrl.trim().length === 0
  ) {
    throw new TypeError(
      "Account activation email configuration is incomplete."
    );
  }

  const parsedUrl = new URL(activationUrl);

  if (
    parsedUrl.protocol !== "https:" ||
    !parsedUrl.searchParams.has("token")
  ) {
    throw new TypeError(
      "Account activation URL must use HTTPS and contain a token."
    );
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
        subject: "Aktivasi Akaun JuhudManager",
        htmlContent: `
          <p>Assalamualaikum,</p>
          <p>
            Pendaftaran JuhudManager anda telah diluluskan.
            Sila aktifkan akaun dan tetapkan kata laluan sendiri
            melalui pautan berikut:
          </p>
          <p>
            <a href="${safeUrl}">Aktifkan Akaun JuhudManager</a>
          </p>
          <p>Pautan ini sah selama ${expiresInMinutes} minit.</p>
          <p>
            Jangan kongsi pautan ini dengan sesiapa.
            Jika anda tidak membuat permintaan ini, abaikan e-mel ini.
          </p>
          <p>JuhudManager</p>
        `,
        textContent: [
          "Assalamualaikum,",
          "",
          "Pendaftaran JuhudManager anda telah diluluskan.",
          "Gunakan pautan berikut untuk mengaktifkan akaun dan menetapkan kata laluan:",
          "",
          parsedUrl.toString(),
          "",
          `Pautan ini sah selama ${expiresInMinutes} minit.`,
          "Jangan kongsi pautan ini dengan sesiapa.",
          "Jika anda tidak membuat permintaan ini, abaikan e-mel ini.",
          "",
          "JuhudManager"
        ].join("\n")
      }),
      signal: AbortSignal.timeout(10000)
    }
  );

  if (!response.ok) {
    throw new Error("Account activation email delivery failed.");
  }

  return { accepted: true };
}


export async function sendSuperAdminBootstrapOtp({
  apiKey,
  fromEmail,
  fromName = "JuhudManager",
  to,
  otp,
  expiresInMinutes = 5
}) {
  if (
    typeof apiKey !== "string" ||
    apiKey.trim().length === 0 ||
    typeof fromEmail !== "string" ||
    fromEmail.trim().length === 0 ||
    to !== "al.masri.ent@gmail.com" ||
    typeof otp !== "string" ||
    !/^\d{6}$/.test(otp)
  ) {
    throw new TypeError(
      "Super Admin bootstrap OTP email configuration is invalid."
    );
  }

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
        subject: "Kod Pengesahan Super Admin JuhudManager",
        htmlContent: `
          <p>Assalamualaikum,</p>
          <p>
            Kod pengesahan untuk proses penciptaan
            akaun pemilik JuhudManager:
          </p>
          <h2>${otp}</h2>
          <p>Kod ini sah selama ${expiresInMinutes} minit.</p>
          <p>
            Jangan kongsi kod ini dengan sesiapa.
            Jika anda tidak memulakan proses ini,
            abaikan e-mel ini.
          </p>
          <p>JuhudManager</p>
        `,
        textContent: [
          "Assalamualaikum,",
          "",
          "Kod pengesahan Super Admin JuhudManager:",
          "",
          otp,
          "",
          `Kod ini sah selama ${expiresInMinutes} minit.`,
          "Jangan kongsi kod ini dengan sesiapa.",
          "Jika anda tidak memulakan proses ini, abaikan e-mel ini.",
          "",
          "JuhudManager"
        ].join("\n")
      }),
      signal: AbortSignal.timeout(10000)
    }
  );

  if (!response.ok) {
    throw new Error(
      "Super Admin bootstrap OTP email delivery failed."
    );
  }

  return { accepted: true };
}
