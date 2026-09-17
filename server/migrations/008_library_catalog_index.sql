-- server/migrations/008_library_catalog_index.sql
-- Adds an index to speed up library catalog item lookups by ID prefix.
-- Library items seeded on-demand use a 'lib-' prefix convention.
-- No new tables required: assignments.class_id already models the assignment→class relation.

CREATE INDEX IF NOT EXISTS idx_assignments_library_item
  ON assignments(id, teacher_id, class_id, status)
  WHERE id LIKE 'lib-%';
