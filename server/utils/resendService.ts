/**
 * server/utils/resendService.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Elora transactional email dispatcher powered by the Resend Node SDK.
 *
 * Exports:
 *   sendWelcomeEmail(to, name)          – fired after successful registration
 *   sendPasswordResetOtpEmail(to, otp)  – fired during forgot-password flow
 *
 * Environment variables required:
 *   RESEND_API_KEY   – your Resend API key (re_xxxx...)
 *   RESEND_FROM      – verified sender address (defaults to onboarding@resend.dev for testing)
 *   APP_URL          – canonical frontend URL (used for footer link)
 */

import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_API_KEY || 're_mock_dev_key');

/** Sender address – swap to your verified domain in production */
const FROM_ADDRESS =
    process.env.RESEND_FROM || 'Elora <onboarding@resend.dev>';

/** Shared brand colours (also used inline so email clients render them) */
const C = {
    pageBg:       '#0d0a1a',
    containerBg:  '#130e2a',
    headerBg:     '#1a1138',
    border:       '#2d1f5e',
    teal:         '#00c9b1',
    tealDark:     '#009e8c',
    tealBg:       '#0a2e2b',
    textPrimary:  '#e8e0ff',
    textMuted:    '#8b7ec8',
    textDim:      '#5c4f8a',
    white:        '#ffffff',
} as const;

// ─── Shared HTML Wrapper ──────────────────────────────────────────────────────

const htmlWrapper = (bodyContent: string): string => `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>Elora</title>
</head>
<body style="margin:0;padding:0;background-color:${C.pageBg};font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${C.pageBg};padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width:580px;" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td style="background-color:${C.containerBg};border:1px solid ${C.border};border-radius:16px;overflow:hidden;">

              <!-- Logo header -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="background-color:${C.headerBg};padding:32px 40px 24px;text-align:center;border-bottom:1px solid ${C.border};">
                    <!-- TODO: Replace the src below with your live, absolute logo URL before deploying -->
                    <img src="https://e-lora.dev/elora-logo-email.png" alt="Elora" width="120" height="auto"
                      style="display:block;margin:0 auto;max-width:120px;border:0;" />
                  </td>
                </tr>
              </table>

              <!-- Body -->
              ${bodyContent}

              <!-- Footer -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="padding:20px 40px 28px;text-align:center;border-top:1px solid ${C.border};">
                    <p style="margin:0 0 6px;font-size:12px;color:${C.textDim};font-family:Arial,Helvetica,sans-serif;">
                      You're receiving this because you have an account on
                       <a href="${process.env.APP_URL || 'https://e-lora.dev'}" style="color:${C.teal};text-decoration:none;font-family:Arial,Helvetica,sans-serif;">Elora</a>.
                    </p>
                    <p style="margin:0;font-size:12px;color:${C.textDim};font-family:Arial,Helvetica,sans-serif;">&copy; ${new Date().getFullYear()} Elora. All rights reserved.</p>
                  </td>
                </tr>
              </table>

            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

// ─── 1. Welcome Email Body ────────────────────────────────────────────────────

const welcomeBody = (name: string): string => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td style="padding:36px 40px 16px;text-align:center;">

      <!-- Badge -->
      <div style="display:inline-block;background-color:${C.tealBg};border:1px solid ${C.tealDark};border-radius:100px;padding:6px 18px;margin-bottom:24px;">
        <span style="font-size:13px;font-weight:600;color:${C.teal};letter-spacing:0.04em;font-family:Arial,Helvetica,sans-serif;">&#10022; &nbsp;Welcome Aboard</span>
      </div>

      <h1 style="margin:0 0 16px;font-size:30px;font-weight:700;color:${C.white};letter-spacing:-0.02em;line-height:1.2;font-family:Arial,Helvetica,sans-serif;">
        Welcome to Elora, ${name}!
      </h1>

      <p style="margin:0 0 20px;font-size:16px;line-height:1.7;color:${C.textPrimary};font-family:Arial,Helvetica,sans-serif;">
        Your account is ready. Elora is your AI-powered learning platform &mdash; built to help
        students grow, teachers teach, and parents stay connected.
        We&apos;re thrilled to have you as part of the community.
      </p>

      <p style="margin:0 0 32px;font-size:15px;line-height:1.7;color:${C.textMuted};font-family:Arial,Helvetica,sans-serif;">
        Log in any time to explore your dashboard, connect with your class, and let Elora&apos;s
        AI Copilot guide your journey.
      </p>

      <!-- CTA -->
      <a href="${process.env.APP_URL || 'https://e-lora.dev'}/login"
        style="display:inline-block;padding:14px 36px;background-color:${C.teal};color:#0a1a18;font-size:15px;font-weight:700;text-decoration:none;border-radius:10px;letter-spacing:0.02em;font-family:Arial,Helvetica,sans-serif;">
        Go to My Dashboard &rarr;
      </a>
    </td>
  </tr>

  <!-- Feature highlights -->
  <tr>
    <td style="padding:32px 40px 36px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td width="33%" style="padding:0 6px 0 0;vertical-align:top;text-align:center;">
            <div style="background-color:${C.headerBg};border:1px solid ${C.border};border-radius:12px;padding:20px 12px;">
              <div style="font-size:22px;margin-bottom:8px;">&#129302;</div>
              <p style="margin:0;font-size:13px;font-weight:600;color:${C.white};font-family:Arial,Helvetica,sans-serif;">AI Copilot</p>
              <p style="margin:6px 0 0;font-size:12px;color:${C.textMuted};line-height:1.5;font-family:Arial,Helvetica,sans-serif;">Personalised help, anytime.</p>
            </div>
          </td>
          <td width="33%" style="padding:0 3px;vertical-align:top;text-align:center;">
            <div style="background-color:${C.headerBg};border:1px solid ${C.border};border-radius:12px;padding:20px 12px;">
              <div style="font-size:22px;margin-bottom:8px;">&#128202;</div>
              <p style="margin:0;font-size:13px;font-weight:600;color:${C.white};font-family:Arial,Helvetica,sans-serif;">Smart Analytics</p>
              <p style="margin:6px 0 0;font-size:12px;color:${C.textMuted};line-height:1.5;font-family:Arial,Helvetica,sans-serif;">Track progress with insight.</p>
            </div>
          </td>
          <td width="33%" style="padding:0 0 0 6px;vertical-align:top;text-align:center;">
            <div style="background-color:${C.headerBg};border:1px solid ${C.border};border-radius:12px;padding:20px 12px;">
              <div style="font-size:22px;margin-bottom:8px;">&#127942;</div>
              <p style="margin:0;font-size:13px;font-weight:600;color:${C.white};font-family:Arial,Helvetica,sans-serif;">Quests &amp; XP</p>
              <p style="margin:6px 0 0;font-size:12px;color:${C.textMuted};line-height:1.5;font-family:Arial,Helvetica,sans-serif;">Learn and level up daily.</p>
            </div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;

// ─── 2. OTP Password Reset Body ───────────────────────────────────────────────

const otpBody = (otp: string): string => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td style="padding:36px 40px 16px;text-align:center;">

      <!-- Badge -->
      <div style="display:inline-block;background-color:rgba(0,201,177,0.08);border:1px solid ${C.tealDark};border-radius:100px;padding:6px 18px;margin-bottom:24px;">
        <span style="font-size:13px;font-weight:600;color:${C.teal};letter-spacing:0.04em;font-family:Arial,Helvetica,sans-serif;">&#128272; &nbsp;Password Reset</span>
      </div>

      <h1 style="margin:0 0 12px;font-size:28px;font-weight:700;color:${C.white};letter-spacing:-0.02em;line-height:1.25;font-family:Arial,Helvetica,sans-serif;">
        Your Password Reset Code
      </h1>

      <p style="margin:0 0 32px;font-size:15px;line-height:1.7;color:${C.textMuted};font-family:Arial,Helvetica,sans-serif;">
        We received a request to reset your Elora password. Use the one-time code below.
        It is valid for <strong style="color:${C.textPrimary};font-family:Arial,Helvetica,sans-serif;">30 minutes</strong>.
      </p>

      <!-- OTP box -->
      <div style="display:inline-block;background-color:${C.containerBg};border:2px solid ${C.teal};border-radius:14px;padding:24px 48px;margin-bottom:32px;">
        <p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:${C.teal};font-family:Arial,Helvetica,sans-serif;">One-Time Code</p>
        <p style="margin:0;font-size:48px;font-weight:800;letter-spacing:0.22em;color:${C.white};font-family:'Courier New',Courier,monospace;line-height:1;">${otp}</p>
      </div>

      <!-- Warning box -->
      <div style="background-color:rgba(139,126,200,0.08);border:1px solid ${C.border};border-radius:10px;padding:16px 20px;margin-bottom:24px;text-align:left;">
        <p style="margin:0;font-size:13px;color:${C.textMuted};line-height:1.7;font-family:Arial,Helvetica,sans-serif;">
          &#9203;&nbsp; This code expires in <strong style="color:${C.textPrimary};font-family:Arial,Helvetica,sans-serif;">30 minutes</strong>. Do not share it with anyone.
        </p>
        <p style="margin:10px 0 0;font-size:13px;color:${C.textMuted};line-height:1.7;font-family:Arial,Helvetica,sans-serif;">
          &#128737;&nbsp; If you did not request a password reset, you can safely
          <strong style="color:${C.textPrimary};font-family:Arial,Helvetica,sans-serif;">ignore this email</strong>.
          Your account remains secure and no changes have been made.
        </p>
      </div>

      <p style="margin:0;font-size:12px;color:${C.textDim};line-height:1.6;font-family:Arial,Helvetica,sans-serif;">
        Never share this code with Elora support or anyone else.
      </p>
    </td>
  </tr>
  <tr><td style="height:32px;"></td></tr>
</table>`;

// ─── Dispatch Functions ───────────────────────────────────────────────────────

/**
 * Send a warm welcome email immediately after new user registration.
 * Non-fatal: errors are logged but should not block the signup response.
 */
export const sendWelcomeEmail = async (
    toEmail: string,
    userName: string,
): Promise<void> => {
    if (!process.env.RESEND_API_KEY || process.env.RESEND_API_KEY === 're_mock_dev_key') {
        console.log(`[Dev Mailer] Simulated welcome email for ${toEmail} (${userName})`);
        return;
    }
    const html = htmlWrapper(welcomeBody(userName));
    try {
        const { error } = await resend.emails.send({
            from: FROM_ADDRESS,
            to: toEmail,
            subject: 'Welcome to Elora! \uD83C\uDF89',
            html,
        });
        if (error) {
            console.error('[Resend] Welcome email error:', error);
            throw new Error(error.message);
        }
        console.log(`[Resend] Welcome email dispatched \u2192 ${toEmail}`);
    } catch (err) {
        console.error('[Resend] sendWelcomeEmail error:', err);
        // Rethrow so the caller can decide whether to surface the error
        throw err;
    }
};

/**
 * Send the 6-digit OTP for password reset.
 * The OTP must already be persisted to the DB before calling this.
 */
export const sendPasswordResetOtpEmail = async (
    toEmail: string,
    otp: string,
): Promise<void> => {
    if (!process.env.RESEND_API_KEY || process.env.RESEND_API_KEY === 're_mock_dev_key') {
        console.log(`[Dev Mailer] Simulated OTP password reset code for ${toEmail}: ${otp}`);
        return;
    }
    const html = htmlWrapper(otpBody(otp));
    try {
        const { error } = await resend.emails.send({
            from: FROM_ADDRESS,
            to: toEmail,
            subject: 'Your Elora Password Reset Code',
            html,
        });
        if (error) {
            console.error('[Resend] OTP email error:', error);
            throw new Error(error.message);
        }
        console.log(`[Resend] OTP email dispatched \u2192 ${toEmail}`);
    } catch (err) {
        console.error('[Resend] sendPasswordResetOtpEmail error:', err);
        throw err;
    }
};
