-- server/migrations/003_assignment_updated_at.sql
-- Adds updated_at timestamp column to assignments table

ALTER TABLE assignments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
