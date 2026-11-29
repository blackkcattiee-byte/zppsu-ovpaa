-- Add fields needed by the faculty directory. Existing records remain valid;
-- application dates and program assignments can be filled by IQA over time.
ALTER TABLE faculty ADD COLUMN IF NOT EXISTS program_id BIGINT REFERENCES programs(id);
ALTER TABLE faculty ADD COLUMN IF NOT EXISTS application_date DATE;

CREATE INDEX IF NOT EXISTS idx_faculty_program ON faculty(program_id);
CREATE INDEX IF NOT EXISTS idx_faculty_application_date ON faculty(application_date);
