ALTER TABLE board_exam_records
    ADD COLUMN IF NOT EXISTS exam_batch SMALLINT CHECK (exam_batch IN (1, 2));

-- Existing outcomes remain unassigned until their official exam batch is confirmed.
