-- server/migrations/007_learner_intelligence_v1_2.sql
-- Granular Learner Evidence Records for Elora Learner Intelligence V1.2

CREATE TABLE IF NOT EXISTS learner_evidence_records (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assignment_id TEXT,
  question_id TEXT,
  attempt_id TEXT,
  concept_id TEXT NOT NULL,
  concept_name TEXT,
  objective TEXT,
  outcome TEXT NOT NULL, -- 'correct' | 'partial' | 'incorrect' | 'needs_review'
  awarded_points REAL DEFAULT 0,
  max_points REAL DEFAULT 100,
  source_type TEXT NOT NULL, -- 'mcq' | 'open_ended_rubric' | 'game' | 'hybrid' | 'teacher_review' | 'library'
  grading_source TEXT NOT NULL DEFAULT 'system', -- 'ai' | 'teacher' | 'system' | 'game'
  confidence_class TEXT DEFAULT 'high', -- 'high' | 'medium' | 'low'
  is_teacher_override BOOLEAN DEFAULT false,
  misconception_signal TEXT,
  missing_elements TEXT,
  feedback TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(student_id, assignment_id, question_id, attempt_id)
);

CREATE INDEX IF NOT EXISTS idx_ler_student_concept ON learner_evidence_records (student_id, concept_id);
CREATE INDEX IF NOT EXISTS idx_ler_student_created ON learner_evidence_records (student_id, created_at DESC);

-- Derived aggregate columns for learner_evidence
ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS signal_status TEXT DEFAULT 'INSUFFICIENT_EVIDENCE';
ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS trend TEXT DEFAULT 'INSUFFICIENT_DATA';
ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS confidence TEXT DEFAULT 'medium';
ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS concept_name TEXT;
ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS partial_attempts INTEGER DEFAULT 0;
ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS incorrect_attempts INTEGER DEFAULT 0;
ALTER TABLE learner_evidence ADD COLUMN IF NOT EXISTS recent_accuracy REAL DEFAULT 0.0;

-- Additional audit and teacher override fields on submission_answers
ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS is_teacher_override BOOLEAN DEFAULT false;
ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS teacher_score INTEGER;
ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS teacher_feedback TEXT;
ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS grading_source TEXT DEFAULT 'system';
ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS misconception_signal TEXT;
ALTER TABLE submission_answers ADD COLUMN IF NOT EXISTS missing_elements TEXT;
