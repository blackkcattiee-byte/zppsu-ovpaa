-- Populate illustrative scores only for synthetic demo students.
-- Real student percentile values remain entered from their official results.
UPDATE board_exam_records
SET percentile = 60 + ((graduation_year::bigint + program_id * 7) % 41)
WHERE student_number LIKE 'DEMO-%'
  AND percentile IS NULL
  AND graduation_year IS NOT NULL;
