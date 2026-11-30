ALTER TABLE board_exam_records
    ADD COLUMN IF NOT EXISTS percentile NUMERIC(5,2);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'board_exam_records_percentile_range'
          AND conrelid = 'board_exam_records'::regclass
    ) THEN
        ALTER TABLE board_exam_records
            ADD CONSTRAINT board_exam_records_percentile_range
            CHECK (percentile IS NULL OR (percentile >= 0 AND percentile <= 100));
    END IF;
END $$;
