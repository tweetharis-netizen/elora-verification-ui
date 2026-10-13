ALTER TABLE practice_attempts ADD COLUMN IF NOT EXISTS answers TEXT;
ALTER TABLE practice_attempts ADD COLUMN IF NOT EXISTS objective_correct INTEGER;
ALTER TABLE practice_attempts ADD COLUMN IF NOT EXISTS objective_total INTEGER;
ALTER TABLE practice_attempts ADD COLUMN IF NOT EXISTS earned_xp INTEGER NOT NULL DEFAULT 0;
