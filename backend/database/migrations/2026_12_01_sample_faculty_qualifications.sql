-- Add illustrative completed qualifications to synthetic sample faculty only.
-- These values populate the demo directory and dashboard; real faculty records
-- continue to use qualifications entered by IQA from source documents.
INSERT INTO faculty_qualifications
    (faculty_id, degree_level, degree_name, field_of_study, institution, year_completed)
SELECT f.id,
       CASE WHEN s.slot_no % 10 = 9 THEN 'post_doctorate'
            WHEN s.slot_no % 10 >= 6 THEN 'doctorate'
            ELSE 'masters' END,
       CASE WHEN s.slot_no % 10 = 9 THEN 'Postdoctoral Certificate (Demo)'
            WHEN s.slot_no % 10 >= 6 THEN 'Doctor of Philosophy (Demo)'
            ELSE 'Master of Arts (Demo)' END,
       CASE WHEN s.slot_no % 10 = 9 THEN 'Educational Leadership'
            WHEN s.slot_no % 10 >= 6 THEN 'Applied Research'
            ELSE 'Education' END,
       'ZPPSU Demo Records',
       (2010 + ((s.program_id + s.slot_no) % 17))::smallint
FROM faculty f
CROSS JOIN LATERAL (
    SELECT split_part(f.employee_no, '-', 3)::bigint AS program_id,
           split_part(f.employee_no, '-', 4)::int AS slot_no
) s
WHERE f.employee_no LIKE 'SAMPLE-F-%'
  AND NOT EXISTS (
      SELECT 1 FROM faculty_qualifications q WHERE q.faculty_id = f.id
  );
