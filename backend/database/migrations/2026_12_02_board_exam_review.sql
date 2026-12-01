-- Existing outcomes remain available for reporting as historical records.
ALTER TABLE board_exam_records
    ADD COLUMN IF NOT EXISTS review_status VARCHAR(12) NOT NULL DEFAULT 'legacy'
        CHECK (review_status IN ('legacy', 'pending', 'approved', 'returned')),
    ADD COLUMN IF NOT EXISTS review_version INTEGER NOT NULL DEFAULT 1 CHECK (review_version > 0),
    ADD COLUMN IF NOT EXISTS review_note TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_by BIGINT REFERENCES accounts(id),
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
