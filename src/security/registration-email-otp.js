
import {
  MAX_ATTEMPTS,
  OTP_TTL_MINUTES,
  RESEND_DELAY_SECONDS,
  WINDOW_MINUTES,
  createOtpDigest,
  constantTimeEqual
} from "./registration-email-otp-shared.js";

import {
  requestRegistrationEmailOtp
} from "./registration-email-otp-challenges.js";

import {
  confirmRegistrationEmailOtp
} from "./registration-email-otp-verification.js";

export {
  createOtpDigest,
  constantTimeEqual,
  requestRegistrationEmailOtp,
  confirmRegistrationEmailOtp
};

export const registrationEmailOtpConfiguration = Object.freeze({
  otpLength: 6,
  ttlMinutes: OTP_TTL_MINUTES,
  resendDelaySeconds: RESEND_DELAY_SECONDS,
  maxAttempts: MAX_ATTEMPTS,
  requestRateLimit: {
    email: 3,
    ip: 10,
    windowMinutes: WINDOW_MINUTES
  },
  confirmationRateLimit: {
    challenge: 5,
    ip: 20,
    windowMinutes: WINDOW_MINUTES
  }
});
