ALTER TABLE practice_attempts ADD COLUMN answers TEXT;
ALTER TABLE practice_attempts ADD COLUMN objective_correct INTEGER;
ALTER TABLE practice_attempts ADD COLUMN objective_total INTEGER;
ALTER TABLE practice_attempts ADD COLUMN earned_xp INTEGER NOT NULL DEFAULT 0;
