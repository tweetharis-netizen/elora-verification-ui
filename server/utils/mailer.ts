import nodemailer from 'nodemailer';

/**
 * Sends an email using the SMTP settings in .env
 */
export async function sendEmail({ to, subject, text, html }: { to: string, subject: string, text?: string, html?: string }) {
  if (!process.env.EMAIL_SMTP_HOST || !process.env.EMAIL_SMTP_USER) {
    console.warn('[mailer] EMAIL_SMTP_HOST or EMAIL_SMTP_USER is not set in environment variables. Email sending skipped.');
    return { skipped: true };
  }

  const transporter = nodemailer.createTransport({
    host: process.env.EMAIL_SMTP_HOST,
    port: parseInt(process.env.EMAIL_SMTP_PORT || '465'),
    secure: process.env.EMAIL_SMTP_SECURE === 'true',
    connectionTimeout: 5000, // 5 second timeout so it fails fast if server is unreachable
    greetingTimeout: 5000,
    socketTimeout: 5000,
    auth: {
      user: process.env.EMAIL_SMTP_USER,
      pass: process.env.EMAIL_SMTP_PASS,
    },
    tls: {
      rejectUnauthorized: false
    }
  });

  const info = await transporter.sendMail({
    from: process.env.EMAIL_FROM || process.env.EMAIL_SMTP_USER,
    to,
    subject,
    text,
    html,
  });

  return info;
}
