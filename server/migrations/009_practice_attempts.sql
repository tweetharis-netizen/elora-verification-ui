CREATE TABLE IF NOT EXISTS practice_attempts (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
  topic TEXT NOT NULL,
  concept_id TEXT,
  questions TEXT NOT NULL,
  answers TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','submitted','needs_review')),
  score INTEGER,
  total_questions INTEGER,
  percentage INTEGER,
  submission_id TEXT,
  objective_correct INTEGER,
  objective_total INTEGER,
  earned_xp INTEGER NOT NULL DEFAULT 0,
  submitted_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_practice_attempts_student
  ON practice_attempts(student_id, created_at DESC);
