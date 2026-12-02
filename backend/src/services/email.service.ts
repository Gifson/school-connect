import nodemailer from "nodemailer";
import { ApiError } from "../utils/ApiError.js";

interface InvitationEmail {
  to: string;
  fullName: string;
  passwordSetupLink: string;
  emailVerificationLink: string;
}

function smtpConfiguration() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD } = process.env;
  const port = Number(SMTP_PORT ?? 587);
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD || !process.env.SMTP_FROM ||
      !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ApiError(503, "Invitation email delivery is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM.");
  }
  return {
    host: SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    from: process.env.SMTP_FROM
  };
}

export function assertInvitationEmailConfigured(): void {
  smtpConfiguration();
}

export async function sendInvitationEmail(input: InvitationEmail): Promise<void> {
  const configuration = smtpConfiguration();
  const transporter = nodemailer.createTransport({
    host: configuration.host,
    port: configuration.port,
    secure: configuration.secure,
    auth: configuration.auth
  });
  await transporter.sendMail({
    from: configuration.from,
    to: input.to,
    subject: "Your Smart School Connect account",
    text: [
      `Hello ${input.fullName},`,
      "",
      "A school administrator created a Smart School Connect account for you.",
      `Set your password: ${input.passwordSetupLink}`,
      `Verify your email address: ${input.emailVerificationLink}`,
      "",
      "If you were not expecting this invitation, contact your school."
    ].join("\n")
  });
}
