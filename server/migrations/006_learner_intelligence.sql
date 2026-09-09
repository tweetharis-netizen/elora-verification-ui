-- Add confidence and review flags to submission_answers
ALTER TABLE submission_answers ADD COLUMN confidence_score INTEGER;
ALTER TABLE submission_answers ADD COLUMN needs_review BOOLEAN DEFAULT false;

-- Create learner_evidence table
CREATE TABLE IF NOT EXISTS learner_evidence (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  concept_id TEXT NOT NULL,
  total_attempts INTEGER DEFAULT 0,
  successful_attempts INTEGER DEFAULT 0,
  mastery_score REAL DEFAULT 0.0,
  last_assessed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(student_id, concept_id)
);
