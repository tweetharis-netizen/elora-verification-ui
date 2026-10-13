import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const originalCwd = process.cwd();
const envKeys = [
  'NODE_ENV', 'DATABASE_URL', 'SUPABASE_DB_URL', 'SUPABASE_URL',
  'SUPABASE_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY', 'JWT_SECRET', 'PASSWORD_RESET_OTP_SECRET',
] as const;
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'elora-password-reset-'));
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-only-jwt-secret-with-sufficient-entropy';
process.env.PASSWORD_RESET_OTP_SECRET = 'test-only-password-reset-hmac-secret';
for (const key of envKeys.filter((key) => !['NODE_ENV', 'JWT_SECRET', 'PASSWORD_RESET_OTP_SECRET'].includes(key))) {
  delete process.env[key];
}
process.chdir(tempDir);

try {
  const { db } = await import('../server/database.js');
  const {
    ensurePasswordResetOtpsTable,
    hashPasswordResetOtp,
    matchesPasswordResetOtp,
    incrementPasswordResetOtpAttempts,
  } = await import('../server/routes/auth.routes.js');

  await ensurePasswordResetOtpsTable();

  const email = 'Learner@example.com';
  const otp = '482915';
  const hash = hashPasswordResetOtp(email, otp);
  assert.notEqual(hash, otp, 'The database value must not be the six-digit OTP');
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(matchesPasswordResetOtp(email, otp, hash), true);
  assert.equal(matchesPasswordResetOtp('other@example.com', otp, hash), false);
  assert.equal(matchesPasswordResetOtp(email, '482916', hash), false);
  assert.equal(matchesPasswordResetOtp(email, otp, otp), false, 'Legacy plaintext codes must not be accepted');

  await db.run(
    `INSERT INTO password_reset_otps (email, otp, expires_at) VALUES (?, ?, ?)`,
    email.toLowerCase(),
    hash,
    new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  );
  const record = await db.get(
    `SELECT id, attempts FROM password_reset_otps WHERE LOWER(email) = LOWER(?) ORDER BY created_at DESC LIMIT 1`,
    email,
  ) as { id: number; attempts: number } | undefined;
  assert.ok(record?.id, 'A disposable OTP record should be created');

  for (let attempt = 1; attempt < 5; attempt += 1) {
    await incrementPasswordResetOtpAttempts(record!.id);
    const current = await db.get(
      `SELECT attempts FROM password_reset_otps WHERE id = ?`,
      record!.id,
    ) as { attempts: number } | undefined;
    assert.equal(Number(current?.attempts), attempt);
  }

  await incrementPasswordResetOtpAttempts(record!.id);
  const locked = await db.get(
    `SELECT id FROM password_reset_otps WHERE id = ?`,
    record!.id,
  );
  assert.equal(locked, undefined, 'The fifth failed attempt must invalidate the code');

  console.log('Password reset OTP security tests passed.');
} finally {
  process.chdir(originalCwd);
  await fs.rm(tempDir, { recursive: true, force: true });
  for (const key of envKeys) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
