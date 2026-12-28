ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_role_check;
UPDATE accounts SET role = 'iqa' WHERE role = 'qia';
UPDATE accounts SET display_name = 'Institutional Quality Assurance'
WHERE role = 'iqa' AND lower(display_name) = 'quality improvement and accreditation';
INSERT INTO audit_logs (account_id, action, entity, entity_id, details)
SELECT id, 'retired', 'account', id, jsonb_build_object('previous_role', role)
FROM accounts WHERE role IN ('cet_dean', 'cet_chair', 'cte_dean', 'cte_chair');
UPDATE accounts SET role = 'archived', active = FALSE, password_reset_version = password_reset_version + 1
WHERE role IN ('cet_dean', 'cet_chair', 'cte_dean', 'cte_chair');
ALTER TABLE accounts ADD CONSTRAINT accounts_role_check
    CHECK (role IN ('vpaa', 'iqa', 'lemu') OR (role = 'archived' AND NOT active));

CREATE TABLE licensure_students (
    id BIGSERIAL PRIMARY KEY,
    student_number VARCHAR(80),
    legacy_identity TEXT,
    student_key TEXT GENERATED ALWAYS AS (
        CASE WHEN student_number IS NOT NULL THEN 'id:' || lower(btrim(student_number)) ELSE legacy_identity END
    ) STORED NOT NULL,
    full_name VARCHAR(180) NOT NULL CHECK (btrim(full_name) <> ''),
    program_id BIGINT NOT NULL REFERENCES programs(id),
    academic_year VARCHAR(20) NOT NULL,
    graduation_year SMALLINT CHECK (graduation_year BETWEEN 1900 AND 2200),
    planned_exam_year SMALLINT CHECK (planned_exam_year BETWEEN 1900 AND 2200),
    planned_schedule VARCHAR(120),
    version INTEGER NOT NULL DEFAULT 1,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (program_id, academic_year, student_key),
    UNIQUE (id, program_id, student_key),
    CHECK (student_number IS NULL OR btrim(student_number) <> ''),
    CHECK (planned_schedule IS NULL OR planned_exam_year IS NOT NULL)
);

CREATE TABLE licensure_attempts (
    id BIGSERIAL PRIMARY KEY,
    student_id BIGINT NOT NULL,
    program_id BIGINT NOT NULL,
    student_key TEXT NOT NULL,
    exam_year SMALLINT CHECK (exam_year BETWEEN 1900 AND 2200),
    schedule VARCHAR(120) NOT NULL CHECK (btrim(schedule) <> ''),
    schedule_key TEXT GENERATED ALWAYS AS (lower(btrim(schedule))) STORED,
    exam_date DATE CHECK (exam_date IS NULL OR EXTRACT(YEAR FROM exam_date) = exam_year),
    exam_batch SMALLINT CHECK (exam_batch IN (1, 2)),
    exam_name VARCHAR(180),
    student_email VARCHAR(254),
    enrollment_year SMALLINT CHECK (enrollment_year BETWEEN 1900 AND 2200),
    attempt_count SMALLINT CHECK (attempt_count BETWEEN 1 AND 99),
    campus_id BIGINT REFERENCES campuses(id),
    first_time BOOLEAN NOT NULL,
    result VARCHAR(20) NOT NULL CHECK (result IN ('passed','failed','pending','absent')),
    percentile NUMERIC(5,2) CHECK (percentile BETWEEN 0 AND 100),
    version INTEGER NOT NULL DEFAULT 1,
    legacy_record_id BIGINT UNIQUE REFERENCES board_exam_records(id),
    FOREIGN KEY (student_id, program_id, student_key)
        REFERENCES licensure_students(id, program_id, student_key) ON UPDATE CASCADE,
    UNIQUE (program_id, student_key, exam_year, schedule_key)
);

CREATE TABLE licensure_attachments (
    id BIGSERIAL PRIMARY KEY,
    attempt_id BIGINT NOT NULL REFERENCES licensure_attempts(id),
    kind VARCHAR(10) NOT NULL CHECK (kind IN ('photo', 'evidence')),
    title VARCHAR(180) NOT NULL,
    source_url TEXT,
    file_name VARCHAR(255),
    mime_type VARCHAR(120),
    file_data BYTEA,
    uploaded_by BIGINT REFERENCES accounts(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((source_url IS NOT NULL AND file_data IS NULL)
        OR (source_url IS NULL AND file_data IS NOT NULL AND mime_type IS NOT NULL))
);
CREATE UNIQUE INDEX idx_licensure_attachment_photo ON licensure_attachments (attempt_id) WHERE kind = 'photo';
CREATE INDEX idx_licensure_attachments_attempt ON licensure_attachments (attempt_id, id);

CREATE UNIQUE INDEX idx_licensure_unknown_year
    ON licensure_attempts (program_id, student_key, schedule_key) WHERE exam_year IS NULL;
CREATE INDEX idx_licensure_attempts_year ON licensure_attempts (exam_year, program_id);
CREATE INDEX idx_licensure_attempts_student ON licensure_attempts (student_id);
CREATE INDEX idx_licensure_audit_recent ON audit_logs (id DESC)
    WHERE entity IN ('licensure_student', 'licensure_attempt', 'licensure_import');

-- Keep source rows and their references intact. Prefer a known exam date over a batch label.
CREATE TEMP TABLE legacy_licensure_source ON COMMIT DROP AS
SELECT b.id, b.program_id, b.campus_id, NULLIF(btrim(b.student_number), '') AS student_number,
    b.student_name AS full_name,
    CASE WHEN NULLIF(btrim(b.student_number), '') IS NOT NULL
        THEN 'id:' || lower(btrim(b.student_number))
        ELSE 'legacy:exam:' || b.id END AS student_key,
    CASE WHEN btrim(r.academic_year) ~ '^[0-9]{4}[[:space:]]*[-–][[:space:]]*[0-9]{4}$'
        THEN regexp_replace(btrim(r.academic_year), '[[:space:]]*[-–][[:space:]]*', '-')
        ELSE COALESCE(NULLIF(btrim(r.academic_year), ''), 'Unspecified') END AS academic_year,
    CASE WHEN b.graduation_year BETWEEN 1900 AND 2200 THEN b.graduation_year END AS graduation_year,
    COALESCE(CASE WHEN EXTRACT(YEAR FROM b.exam_date) BETWEEN 1900 AND 2200
        THEN EXTRACT(YEAR FROM b.exam_date)::smallint END,
        SUBSTRING(r.academic_year FROM '((19|20|21)[0-9]{2}|2200)[^0-9]*$')::smallint) AS exam_year,
    COALESCE(to_char(b.exam_date, 'YYYY-MM-DD'), 'Batch ' || b.exam_batch, 'Unspecified') AS schedule,
    b.exam_date, b.exam_batch, b.first_time, b.review_status,
    CASE WHEN b.review_status IN ('legacy', 'approved') OR b.result = 'absent' THEN b.result ELSE 'pending' END AS result,
    b.percentile, r.exam_name, b.student_email, b.enrollment_year, b.attempt_count,
    ((r.title LIKE '[DEMO] %' OR r.title LIKE '[ZPPSU] %') AND COALESCE(b.student_number, '') ~
        '^(DEMO|ZPPSU-SAMPLE)-([0-9]{4}-[0-9]+(-C[0-9]+)?|2026-DEC-[0-9]+-[0-9]+)$') AS is_demo
FROM board_exam_records b JOIN kpi_requests r ON r.id = b.request_id;

INSERT INTO licensure_students
    (student_number, legacy_identity, full_name, program_id, academic_year, graduation_year, is_demo)
SELECT DISTINCT ON (program_id, academic_year, student_key)
    student_number, CASE WHEN student_number IS NULL THEN student_key END,
    COALESCE(NULLIF(btrim(full_name), ''), 'Name unavailable'), program_id, academic_year, graduation_year, is_demo
FROM legacy_licensure_source
ORDER BY program_id, academic_year, student_key, is_demo, (graduation_year IS NULL), id DESC;

INSERT INTO licensure_attempts
    (student_id, program_id, student_key, exam_year, schedule, exam_date, exam_batch, exam_name,
     campus_id, first_time, result, percentile, student_email, enrollment_year, attempt_count, legacy_record_id)
SELECT DISTINCT ON (b.program_id, b.student_key, b.exam_year, lower(b.schedule))
    s.id, b.program_id, b.student_key, b.exam_year, b.schedule,
    CASE WHEN EXTRACT(YEAR FROM b.exam_date) = b.exam_year THEN b.exam_date END,
    b.exam_batch, b.exam_name, b.campus_id, b.first_time, b.result, b.percentile, b.student_email, b.enrollment_year, b.attempt_count, b.id
FROM legacy_licensure_source b JOIN licensure_students s USING (program_id, academic_year, student_key)
ORDER BY b.program_id, b.student_key, b.exam_year, lower(b.schedule),
    b.is_demo, (b.review_status NOT IN ('legacy', 'approved')), CASE b.result WHEN 'passed' THEN 0 WHEN 'failed' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, b.id DESC;

-- Append all supporting evidence to its matching examination attempt. Original records
-- remain available in the archive even when several source entries describe one attempt.
CREATE TEMP TABLE legacy_licensure_attempt_map ON COMMIT DROP AS
SELECT l.id AS legacy_id, a.id AS attempt_id
FROM legacy_licensure_source l JOIN licensure_attempts a
    ON a.program_id = l.program_id AND a.student_key = l.student_key
    AND a.exam_year IS NOT DISTINCT FROM l.exam_year AND a.schedule_key = lower(l.schedule);

INSERT INTO licensure_attachments
    (attempt_id, kind, title, file_name, mime_type, file_data, uploaded_by, created_at)
SELECT DISTINCT ON (m.attempt_id)
    m.attempt_id, 'photo', 'Student photo', b.student_photo_name, b.student_photo_mime,
    b.student_photo_data, b.entered_by, b.created_at
FROM legacy_licensure_attempt_map m JOIN board_exam_records b ON b.id = m.legacy_id
WHERE b.student_photo_data IS NOT NULL AND b.student_photo_mime IN ('image/jpeg','image/png','image/webp')
ORDER BY m.attempt_id, m.legacy_id DESC;

INSERT INTO licensure_attachments
    (attempt_id, kind, title, source_url, file_name, mime_type, file_data, uploaded_by, created_at)
SELECT m.attempt_id, 'evidence', e.title, e.source_url, e.file_name,
    CASE WHEN e.file_data IS NOT NULL THEN COALESCE(e.mime_type, 'application/octet-stream') END,
    e.file_data, e.uploaded_by, e.created_at
FROM legacy_licensure_attempt_map m JOIN board_exam_evidence e ON e.record_id = m.legacy_id;

-- Submission snapshots without an exam record can establish a roster entry only.
-- They do not establish an exam year, a schedule, or an outcome.
WITH snapshots AS (
    SELECT v.id, NULLIF(btrim(v.student_number), '') AS student_number, v.student_name, p.id AS program_id,
        CASE WHEN NULLIF(btrim(v.student_number), '') IS NOT NULL THEN 'id:' || lower(btrim(v.student_number))
            ELSE 'legacy:submission:' || v.id END AS student_key
    FROM vp_student_submission_students v
    JOIN vp_student_submissions s ON s.id = v.submission_id
    JOIN departments d ON d.name = CASE s.college_code WHEN 'CET' THEN 'College of Engineering and Technology'
        WHEN 'CTE' THEN 'College of Teacher Education' END
    JOIN programs p ON p.department_id = d.id AND lower(p.name) = lower(btrim(v.program))
    WHERE v.board_exam_record_id IS NULL
)
INSERT INTO licensure_students (student_number, legacy_identity, full_name, program_id, academic_year)
SELECT DISTINCT ON (v.program_id, v.student_key)
    v.student_number, CASE WHEN v.student_number IS NULL THEN v.student_key END,
    COALESCE(NULLIF(btrim(v.student_name), ''), 'Name unavailable'), v.program_id, 'Unspecified'
FROM snapshots v
WHERE NOT EXISTS (
    SELECT 1 FROM licensure_students s WHERE s.program_id = v.program_id AND s.student_key = v.student_key
)
ORDER BY v.program_id, v.student_key, v.id DESC;
