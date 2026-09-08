-- server/migrations/005_assignment_rubric.sql
-- Adds rubric text column to assignments table for storing grading criteria and assignment rubrics

ALTER TABLE assignments ADD COLUMN IF NOT EXISTS rubric TEXT;
