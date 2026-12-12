-- Brand generated records as ZPPSU sample data while retaining their synthetic nature.
UPDATE accounts
SET email = regexp_replace(email, '^demo\.', 'zppsu.'),
    display_name = CASE role
        WHEN 'vpaa' THEN 'ZPPSU VPAA'
        WHEN 'iqa' THEN 'ZPPSU IQA'
        WHEN 'cet_dean' THEN 'ZPPSU CET Dean'
        WHEN 'cet_chair' THEN 'ZPPSU CET Chair'
        WHEN 'cte_dean' THEN 'ZPPSU CTE Dean'
        WHEN 'cte_chair' THEN 'ZPPSU CTE Chair'
        ELSE display_name
    END
WHERE email ~ '^demo\.(vpaa|iqa|cet_dean|cet_chair|cte_dean|cte_chair)@example\.test$';

UPDATE kpi_requests
SET title = replace(title, '[DEMO]', '[ZPPSU]'),
    instructions = replace(
        instructions,
        'Synthetic sample data for workflow testing. No real student information.',
        'ZPPSU sample data for workflow testing. Contains fictional records.'
    )
WHERE title LIKE '[DEMO] %';

UPDATE board_exam_records
SET student_number = regexp_replace(student_number, '^DEMO-', 'ZPPSU-SAMPLE-')
WHERE student_number LIKE 'DEMO-%';

UPDATE faculty_qualifications AS qualification
SET degree_name = replace(qualification.degree_name, ' (Demo)', ' (ZPPSU Sample)'),
    institution = replace(qualification.institution, 'ZPPSU Demo Records', 'ZPPSU Records')
FROM faculty
WHERE faculty.id = qualification.faculty_id
  AND (faculty.employee_no LIKE 'DEMO-F-%' OR faculty.employee_no LIKE 'SAMPLE-F-%');

UPDATE faculty
SET employee_no = regexp_replace(employee_no, '^DEMO-F-', 'ZPPSU-SAMPLE-F-')
WHERE employee_no LIKE 'DEMO-F-%';

UPDATE institutional_scorecards
SET indicator = replace(indicator, '[DEMO]', '[ZPPSU]')
WHERE indicator LIKE '[DEMO] %';

UPDATE program_accreditations
SET accrediting_body = replace(accrediting_body, 'Demo Accrediting Body', 'ZPPSU Sample Accrediting Body'),
    notes = replace(replace(notes, '[DEMO]', '[ZPPSU]'), 'synthetic accreditation', 'sample accreditation')
WHERE accrediting_body = 'Demo Accrediting Body' OR notes LIKE '[DEMO] %';

UPDATE audit_logs
SET entity = 'zppsu_sample_seed'
WHERE entity = 'demo_seed';
