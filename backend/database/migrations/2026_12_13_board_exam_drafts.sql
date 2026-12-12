ALTER TABLE board_exam_records
    DROP CONSTRAINT IF EXISTS board_exam_records_review_status_check,
    ADD CONSTRAINT board_exam_records_review_status_check
        CHECK (review_status IN ('legacy', 'draft', 'pending', 'approved', 'returned'));
