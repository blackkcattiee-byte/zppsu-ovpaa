-- ZPPSU KPI and institutional records starter schema (PostgreSQL)
CREATE TABLE IF NOT EXISTS campuses (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(180) NOT NULL UNIQUE,
    campus_type VARCHAR(30) NOT NULL DEFAULT 'main' CHECK (campus_type IN ('main','extension'))
);

CREATE TABLE IF NOT EXISTS departments (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(180) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS programs (
    id BIGSERIAL PRIMARY KEY,
    department_id BIGINT NOT NULL REFERENCES departments(id),
    name VARCHAR(240) NOT NULL,
    degree_level VARCHAR(40) NOT NULL CHECK (degree_level IN ('doctorate','masters','baccalaureate','associate','diploma','trade','other')),
    board_exam BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (department_id, name)
);

CREATE TABLE IF NOT EXISTS program_campuses (
    program_id BIGINT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
    campus_id BIGINT NOT NULL REFERENCES campuses(id) ON DELETE CASCADE,
    PRIMARY KEY (program_id, campus_id)
);

CREATE TABLE IF NOT EXISTS accounts (
    id BIGSERIAL PRIMARY KEY,
    display_name VARCHAR(160) NOT NULL,
    email VARCHAR(254) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_reset_version BIGINT NOT NULL DEFAULT 0,
    role VARCHAR(30) NOT NULL CONSTRAINT accounts_role_check CHECK (role IN ('vpaa','iqa','lemu') OR (role = 'archived' AND NOT active)),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS account_photos (
    account_id BIGINT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    media_type VARCHAR(20) NOT NULL CHECK (media_type IN ('image/jpeg', 'image/png', 'image/webp')),
    image_data BYTEA NOT NULL,
    version CHAR(64) NOT NULL
);

CREATE TABLE IF NOT EXISTS password_reset_codes (
    challenge_hash CHAR(64) PRIMARY KEY,
    account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    account_email VARCHAR(254) NOT NULL,
    password_fingerprint CHAR(64) NOT NULL,
    code_hash CHAR(64) NOT NULL,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_password_reset_codes_account ON password_reset_codes(account_id);
CREATE INDEX IF NOT EXISTS idx_password_reset_codes_expiry ON password_reset_codes(expires_at);

CREATE TABLE IF NOT EXISTS password_reset_limits (
    request_key CHAR(64) PRIMARY KEY,
    attempts INTEGER NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_password_reset_limits_expiry ON password_reset_limits(expires_at);

CREATE TABLE IF NOT EXISTS app_sessions (
    session_key CHAR(64) PRIMARY KEY,
    session_data TEXT NOT NULL,
    last_activity TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS faculty (
    id BIGSERIAL PRIMARY KEY,
    employee_no VARCHAR(60) UNIQUE,
    full_name VARCHAR(180) NOT NULL,
    department_id BIGINT NOT NULL REFERENCES departments(id),
    program_id BIGINT REFERENCES programs(id),
    campus_id BIGINT REFERENCES campuses(id),
    appointment_type VARCHAR(20) NOT NULL CHECK (appointment_type IN ('regular','visiting')),
    academic_rank VARCHAR(120),
    application_date DATE,
    studying_masters BOOLEAN NOT NULL DEFAULT FALSE,
    studying_doctorate BOOLEAN NOT NULL DEFAULT FALSE,
    studying_post_doctorate BOOLEAN NOT NULL DEFAULT FALSE,
    photo_data BYTEA,
    photo_mime VARCHAR(40),
    photo_name VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS faculty_qualifications (
    id BIGSERIAL PRIMARY KEY,
    faculty_id BIGINT NOT NULL REFERENCES faculty(id) ON DELETE CASCADE,
    degree_level VARCHAR(30) NOT NULL CHECK (degree_level IN ('bachelors','masters','doctorate','post_doctorate','other')),
    degree_name VARCHAR(200) NOT NULL,
    field_of_study VARCHAR(200),
    institution VARCHAR(200),
    year_completed SMALLINT CHECK (year_completed IS NULL OR year_completed BETWEEN 1900 AND 2200),
    graduation_date DATE
);

CREATE TABLE IF NOT EXISTS program_accreditations (
    id BIGSERIAL PRIMARY KEY,
    program_id BIGINT NOT NULL REFERENCES programs(id),
    campus_id BIGINT NOT NULL REFERENCES campuses(id),
    accreditation_level VARCHAR(100) NOT NULL,
    accrediting_body VARCHAR(180),
    status VARCHAR(30) NOT NULL DEFAULT 'current' CHECK (status IN ('current','candidate','expired','planned')),
    valid_from DATE,
    valid_until DATE,
    evidence_url TEXT,
    notes TEXT,
    updated_by BIGINT REFERENCES accounts(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kpi_requests (
    id BIGSERIAL PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    instructions TEXT,
    department_id BIGINT REFERENCES departments(id),
    program_id BIGINT REFERENCES programs(id),
    academic_year VARCHAR(20) NOT NULL,
    exam_name VARCHAR(180) NOT NULL,
    due_date DATE,
    status VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
    created_by BIGINT NOT NULL REFERENCES accounts(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS institutional_scorecards (
    id BIGSERIAL PRIMARY KEY,
    indicator VARCHAR(200) NOT NULL,
    strategic_area VARCHAR(120) NOT NULL DEFAULT 'Institutional Performance',
    academic_year VARCHAR(20) NOT NULL,
    target_value NUMERIC(14, 2) NOT NULL CHECK (target_value >= 0),
    actual_value NUMERIC(14, 2) CHECK (actual_value IS NULL OR actual_value >= 0),
    unit VARCHAR(40) NOT NULL DEFAULT '%',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by BIGINT REFERENCES accounts(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scorecards_active_year
    ON institutional_scorecards(active, academic_year);

CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGSERIAL PRIMARY KEY,
    account_id BIGINT REFERENCES accounts(id),
    action VARCHAR(80) NOT NULL,
    entity VARCHAR(80) NOT NULL,
    entity_id BIGINT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS board_exam_records (
    id BIGSERIAL PRIMARY KEY,
    request_id BIGINT NOT NULL REFERENCES kpi_requests(id) ON DELETE CASCADE,
    program_id BIGINT NOT NULL REFERENCES programs(id),
    campus_id BIGINT NOT NULL REFERENCES campuses(id),
    student_number VARCHAR(80),
    student_name VARCHAR(180) NOT NULL,
    student_email VARCHAR(254),
    enrollment_year SMALLINT,
    attempt_count SMALLINT,
    CONSTRAINT board_exam_enrollment_year_range CHECK (enrollment_year IS NULL OR enrollment_year BETWEEN 1900 AND 2200),
    CONSTRAINT board_exam_attempt_count_range CHECK (attempt_count IS NULL OR attempt_count BETWEEN 1 AND 99),
    student_photo_data BYTEA,
    student_photo_mime VARCHAR(40),
    student_photo_name VARCHAR(255),
    graduation_year SMALLINT,
    exam_date DATE,
    exam_batch SMALLINT CHECK (exam_batch IN (1, 2)),
    first_time BOOLEAN NOT NULL DEFAULT TRUE,
    result VARCHAR(20) NOT NULL CHECK (result IN ('passed','failed','pending','absent')),
    percentile NUMERIC(5,2) CHECK (percentile IS NULL OR (percentile >= 0 AND percentile <= 100)),
    entered_by BIGINT NOT NULL REFERENCES accounts(id),
    review_status VARCHAR(12) NOT NULL DEFAULT 'legacy' CHECK (review_status IN ('legacy', 'draft', 'pending', 'approved', 'returned')),
    review_version INTEGER NOT NULL DEFAULT 1 CHECK (review_version > 0),
    review_note TEXT,
    reviewed_by BIGINT REFERENCES accounts(id),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_faculty_department ON faculty(department_id);
CREATE INDEX IF NOT EXISTS idx_accreditation_program ON program_accreditations(program_id, campus_id);
CREATE INDEX IF NOT EXISTS idx_board_exam_request ON board_exam_records(request_id, program_id);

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

CREATE INDEX IF NOT EXISTS idx_board_exam_evidence_record ON board_exam_evidence(record_id, created_at DESC);

CREATE TABLE IF NOT EXISTS vp_student_requests (
    id BIGSERIAL PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    instructions TEXT NOT NULL,
    created_by BIGINT NOT NULL REFERENCES accounts(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vp_student_submissions (
    id BIGSERIAL PRIMARY KEY,
    request_id BIGINT NOT NULL REFERENCES vp_student_requests(id) ON DELETE CASCADE,
    college_code VARCHAR(3) NOT NULL CHECK (college_code IN ('CET', 'CTE')),
    status VARCHAR(24) NOT NULL DEFAULT 'awaiting_submission'
        CHECK (status IN ('awaiting_submission', 'draft', 'pending_review', 'approved', 'declined')),
    decline_reason TEXT CHECK (decline_reason IS NULL OR btrim(decline_reason) <> ''),
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (request_id, college_code),
    CHECK (status <> 'declined' OR decline_reason IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_vp_student_submissions_college
    ON vp_student_submissions(college_code, updated_at DESC);

CREATE TABLE IF NOT EXISTS vp_student_submission_students (
    id BIGSERIAL PRIMARY KEY,
    submission_id BIGINT NOT NULL REFERENCES vp_student_submissions(id) ON DELETE CASCADE,
    board_exam_record_id BIGINT REFERENCES board_exam_records(id) ON DELETE SET NULL,
    student_key TEXT NOT NULL,
    student_name VARCHAR(180) NOT NULL,
    student_number VARCHAR(80),
    program VARCHAR(240) NOT NULL,
    UNIQUE (submission_id, student_key)
);

INSERT INTO campuses (name, campus_type) VALUES
 ('Main Campus','main'), ('Vitalli Gregorio Campus','extension'),
 ('Kabasalan Katrina Balladares Campus','extension'), ('Siay Timuay Tubod M. Mandi Campus','extension'),
 ('Malangas Ana M. Bacquial Campus','extension'), ('Bayog Campus','extension')
ON CONFLICT (name) DO NOTHING;

INSERT INTO departments (name) VALUES
 ('Graduate Programs'), ('College of Teacher Education'), ('College of Physical Education and Sports'),
 ('College of Maritime Education'), ('College of Information and Computing Sciences'),
 ('College of Engineering and Technology'), ('College of Arts, Humanities, and Social Sciences'),
 ('School of Business Administration'), ('Institute of Technical Education')
ON CONFLICT (name) DO NOTHING;

-- Programs that take licensure/board examinations, used for KPI data entry.
INSERT INTO programs (department_id, name, degree_level, board_exam)
SELECT d.id, p.name, 'baccalaureate', TRUE
FROM (VALUES
 ('College of Teacher Education','Bachelor of Elementary Education (BEEd)'),
 ('College of Teacher Education','Bachelor of Secondary Education (BSEd)'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education (BTVTEd)'),
 ('College of Teacher Education','Bachelor of Technology and Livelihood Education (BTLEd)'),
 ('College of Physical Education and Sports','Bachelor of Physical Education (BPED)'),
 ('College of Engineering and Technology','Bachelor of Science in Civil Engineering'),
 ('College of Maritime Education','Bachelor of Science in Marine Engineering')
) AS p(department_name, name)
JOIN departments d ON d.name = p.department_name
ON CONFLICT (department_id, name) DO NOTHING;

INSERT INTO program_campuses (program_id, campus_id)
SELECT p.id, c.id FROM programs p CROSS JOIN campuses c WHERE c.campus_type = 'main'
ON CONFLICT DO NOTHING;
