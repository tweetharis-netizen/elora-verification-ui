CREATE TABLE IF NOT EXISTS teacher_onboardings (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','activated')),
  activation_challenge TEXT,
  challenge_expires_at TIMESTAMP,
  attempts INTEGER DEFAULT 0,
  activated_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_teacher_onboardings_user
  ON teacher_onboardings(user_id);
