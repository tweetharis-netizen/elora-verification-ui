-- server/migrations/004_password_reset_otps.sql
-- Password reset OTP table for authentication recovery

CREATE TABLE IF NOT EXISTS password_reset_otps (
  id         SERIAL PRIMARY KEY,
  email      TEXT        NOT NULL,
  otp        TEXT        NOT NULL,
  expires_at TIMESTAMP   NOT NULL,
  used       BOOLEAN     NOT NULL DEFAULT false,
  created_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_prot_email ON password_reset_otps (email);
