ALTER TABLE board_exam_records
    ADD COLUMN IF NOT EXISTS student_email VARCHAR(254),
    ADD COLUMN IF NOT EXISTS enrollment_year SMALLINT,
    ADD COLUMN IF NOT EXISTS attempt_count SMALLINT,
    ADD COLUMN IF NOT EXISTS student_photo_data BYTEA,
    ADD COLUMN IF NOT EXISTS student_photo_mime VARCHAR(40),
    ADD COLUMN IF NOT EXISTS student_photo_name VARCHAR(255);

UPDATE board_exam_records SET attempt_count = 1 WHERE first_time = TRUE AND attempt_count IS NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'board_exam_enrollment_year_range') THEN
        ALTER TABLE board_exam_records ADD CONSTRAINT board_exam_enrollment_year_range
            CHECK (enrollment_year IS NULL OR enrollment_year BETWEEN 1900 AND 2200);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'board_exam_attempt_count_range') THEN
        ALTER TABLE board_exam_records ADD CONSTRAINT board_exam_attempt_count_range
            CHECK (attempt_count IS NULL OR attempt_count BETWEEN 1 AND 99);
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS board_exam_evidence (
    id BIGSERIAL PRIMARY KEY,
    record_id BIGINT NOT NULL REFERENCES board_exam_records(id) ON DELETE CASCADE,
    title VARCHAR(180) NOT NULL,
    source_url TEXT,
    file_name VARCHAR(255),
    mime_type VARCHAR(120),
    file_data BYTEA,
    uploaded_by BIGINT NOT NULL REFERENCES accounts(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((source_url IS NOT NULL AND file_data IS NULL)
        OR (source_url IS NULL AND file_data IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_board_exam_evidence_record
    ON board_exam_evidence(record_id, created_at DESC);
