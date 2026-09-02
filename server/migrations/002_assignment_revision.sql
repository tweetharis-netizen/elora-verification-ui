-- server/migrations/002_assignment_revision.sql
-- Adds optimistic concurrency control revision column to assignments table

ALTER TABLE assignments ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;
