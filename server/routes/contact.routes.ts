import { Router, Request, Response } from 'express';
import { sendEmail } from '../utils/mailer.js';

const router = Router();

/**
 * POST /api/contact/faq-question
 * Accepts { email, question } and forwards to tweetharis@gmail.com
 */
router.post('/faq-question', async (req: Request, res: Response): Promise<void> => {
  const { email, question } = req.body ?? {};

  if (!email || typeof email !== 'string' || !email.includes('@')) {
    res.status(400).json({ error: 'A valid email address is required.' });
    return;
  }

  if (!question || typeof question !== 'string' || question.trim().length < 5) {
    res.status(400).json({ error: 'A question of at least 5 characters is required.' });
    return;
  }

  // Always log the submitted question to server logs so no question is ever lost
  console.log(`[FAQ Question Received] From: ${email} | Question: ${question.trim()}`);

  try {
    await sendEmail({
      to: 'tweetharis@gmail.com',
      subject: `❓ FAQ Question from ${email}`,
      text: `Someone submitted a question via the Elora FAQ form.\n\nFrom: ${email}\n\nQuestion:\n${question.trim()}`,
      html: `
        <div style="font-family:sans-serif;max-width:600px;margin:0 auto;background:#f9f9fb;padding:32px;border-radius:12px;">
          <h2 style="color:#3d2c5a;margin-top:0;">New FAQ Question</h2>
          <p style="color:#666;font-size:14px;">Someone submitted a question via the Elora homepage FAQ form.</p>
          <div style="background:#fff;border-radius:8px;padding:20px;border:1px solid #e8e0f0;margin:20px 0;">
            <p style="margin:0 0 8px;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;color:#9c8fb0;">From</p>
            <p style="margin:0;font-weight:600;color:#3d2c5a;">${email}</p>
          </div>
          <div style="background:#fff;border-radius:8px;padding:20px;border:1px solid #e8e0f0;">
            <p style="margin:0 0 8px;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;color:#9c8fb0;">Their question</p>
            <p style="margin:0;color:#3d2c5a;line-height:1.6;">${question.trim()}</p>
          </div>
          <p style="color:#aaa;font-size:12px;margin-top:24px;">Sent via Elora homepage</p>
        </div>
      `,
    });
  } catch (err: any) {
    console.error('[contact/faq-question] Failed to send email (check SMTP env vars):', err?.message || err);
    // Don't fail the user request if email fails — question is saved to logs
  }

  res.json({ ok: true });
});

export default router;
