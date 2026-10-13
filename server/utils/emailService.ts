import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'localhost',
    port: parseInt(process.env.SMTP_PORT || '1025', 10),
    secure: process.env.SMTP_SECURE === 'true', // true for 465, false for other ports
    auth: process.env.SMTP_USER && process.env.SMTP_PASS ? {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
    } : undefined,
});

export const sendVerificationEmail = async (toEmail: string, token: string) => {
    // Integration tests assert the persisted verification token directly. Do not
    // attempt SMTP connections from CI or test processes.
    if (process.env.NODE_ENV === 'test') {
        console.log(`[Test Mailer] Verification email stubbed for ${toEmail}`);
        return;
    }
    const isProd = process.env.NODE_ENV === 'production';
    const appUrl = (process.env.APP_URL || process.env.FRONTEND_URL || process.env.NEXT_PUBLIC_SITE_URL || (isProd ? 'https://e-lora.dev' : 'http://localhost:3000')).replace(/\/+$/, '');
    const verificationUrl = `${appUrl}/api/auth/verify?token=${token}`;

    const htmlContent = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Verify your email - Elora</title>
        <style>
            body {
                margin: 0;
                padding: 0;
                background-color: #09090b;
                color: #e4e4e7;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            }
            .container {
                max-width: 600px;
                margin: 40px auto;
                background-color: #18181b;
                border: 1px solid #27272a;
                border-radius: 12px;
                overflow: hidden;
            }
            .header {
                padding: 40px 40px 20px;
                text-align: center;
            }
            .header h1 {
                margin: 0;
                font-size: 28px;
                font-weight: 500;
                letter-spacing: -0.02em;
                color: #ffffff;
            }
            .content {
                padding: 20px 40px 40px;
                text-align: center;
                line-height: 1.6;
            }
            .content p {
                margin-top: 0;
                margin-bottom: 24px;
                color: #a1a1aa;
                font-size: 16px;
            }
            .btn {
                display: inline-block;
                padding: 14px 28px;
                background-color: #ffffff;
                color: #09090b;
                text-decoration: none;
                font-weight: 600;
                font-size: 15px;
                border-radius: 8px;
                transition: opacity 0.2s;
            }
            .btn:hover {
                opacity: 0.9;
            }
            .footer {
                padding: 20px 40px;
                background-color: #09090b;
                text-align: center;
                font-size: 13px;
                color: #52525b;
            }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1>Verify your email</h1>
            </div>
            <div class="content">
                <p>Welcome to Elora. To get started, please confirm your email address by clicking the button below.</p>
                <a href="${verificationUrl}" class="btn">Verify Email Address</a>
                <p style="margin-top: 32px; font-size: 14px;">If you didn't create an account, you can safely ignore this email.</p>
            </div>
            <div class="footer">
                &copy; ${new Date().getFullYear()} Elora. All rights reserved.
            </div>
        </div>
    </body>
    </html>
    `;

    try {
        await transporter.sendMail({
            from: process.env.SMTP_FROM || '"Elora" <noreply@elora.test>',
            to: toEmail,
            subject: 'Verify your email - Elora',
            html: htmlContent,
        });
        console.log(`[Email Dispatcher] Live verification email sent to ${toEmail}`);
    } catch (error) {
        console.error(`[Email Dispatcher] Failed to send email to ${toEmail}:`, error);
        throw error;
    }
};
