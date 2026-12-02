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
