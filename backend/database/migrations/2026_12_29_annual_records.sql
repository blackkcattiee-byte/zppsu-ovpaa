ALTER TABLE licensure_attempts
    ADD COLUMN examinee_number VARCHAR(80) CHECK (examinee_number IS NULL OR btrim(examinee_number) <> ''),
    ADD COLUMN needs_examinee_verification BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN created_at TIMESTAMPTZ,
    ADD COLUMN updated_at TIMESTAMPTZ;
UPDATE licensure_attempts b SET created_at = l.created_at, updated_at = l.updated_at
FROM (
    SELECT entity_id, min(created_at) AS created_at, max(created_at) AS updated_at
    FROM audit_logs WHERE entity = 'licensure_attempt' GROUP BY entity_id
) l WHERE b.id = l.entity_id;
UPDATE licensure_attempts b SET created_at = COALESCE(source.created_at, b.created_at),
    updated_at = GREATEST(b.updated_at, source.created_at)
FROM board_exam_records source WHERE b.legacy_record_id = source.id;
ALTER TABLE licensure_attempts ALTER COLUMN created_at SET DEFAULT now(),
    ALTER COLUMN updated_at SET DEFAULT now(),
    ALTER COLUMN needs_examinee_verification SET DEFAULT FALSE,
    DROP CONSTRAINT licensure_attempts_exam_batch_check,
    ADD CHECK (exam_batch > 0),
    ADD CHECK (examinee_number IS NOT NULL OR needs_examinee_verification OR result = 'absent');

ALTER TABLE licensure_students ADD COLUMN updated_at TIMESTAMPTZ;
UPDATE licensure_students s SET updated_at = l.updated_at
FROM (
    SELECT entity_id, max(created_at) AS updated_at FROM audit_logs
    WHERE entity = 'licensure_student' GROUP BY entity_id
) l WHERE s.id = l.entity_id;
ALTER TABLE licensure_students ALTER COLUMN updated_at SET DEFAULT now();

-- Discover the original constraint by its columns so upgrades can also use its
-- server-generated name on PostgreSQL installations with shorter identifiers.
DO $$
DECLARE old_key NAME;
BEGIN
    SELECT conname INTO STRICT old_key FROM pg_constraint
    WHERE conrelid = 'licensure_attempts'::regclass AND contype = 'u'
      AND pg_get_constraintdef(oid) = 'UNIQUE (program_id, student_key, exam_year, schedule_key)';
    EXECUTE format('ALTER TABLE licensure_attempts DROP CONSTRAINT %I', old_key);
END $$;
DROP INDEX idx_licensure_unknown_year;
CREATE UNIQUE INDEX licensure_active_student_schedule
    ON licensure_attempts (program_id, student_key, COALESCE(exam_year, 0), schedule_key)
    WHERE archived_at IS NULL;
CREATE UNIQUE INDEX licensure_active_examinee_schedule
    ON licensure_attempts (program_id, COALESCE(exam_year, 0), schedule_key, lower(btrim(examinee_number)))
    WHERE archived_at IS NULL AND examinee_number IS NOT NULL;

ALTER TABLE faculty DROP CONSTRAINT IF EXISTS faculty_employee_no_key,
    ALTER COLUMN studying_masters DROP NOT NULL,
    ALTER COLUMN studying_doctorate DROP NOT NULL,
    ALTER COLUMN studying_post_doctorate DROP NOT NULL,
    ADD COLUMN academic_year VARCHAR(20),
    ADD COLUMN academic_year_inferred BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN source_faculty_id BIGINT REFERENCES faculty(id),
    ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD COLUMN deleted_at TIMESTAMPTZ,
    ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
WITH identities AS (
    SELECT id, min(id) OVER (PARTITION BY lower(btrim(employee_no))) AS source_id
    FROM faculty WHERE NULLIF(btrim(employee_no), '') IS NOT NULL
)
UPDATE faculty f SET source_faculty_id = i.source_id FROM identities i WHERE f.id = i.id AND i.id <> i.source_id;
ALTER TABLE faculty ADD COLUMN faculty_key BIGINT GENERATED ALWAYS AS (COALESCE(source_faculty_id, id)) STORED;
UPDATE faculty SET academic_year = EXTRACT(YEAR FROM application_date)::int || '-' ||
    (EXTRACT(YEAR FROM application_date)::int + 1), academic_year_inferred = TRUE
WHERE EXTRACT(YEAR FROM application_date) BETWEEN 1900 AND 2199;
ALTER TABLE faculty ADD COLUMN legacy_year_duplicate BOOLEAN NOT NULL DEFAULT FALSE;
WITH duplicates AS (
    SELECT id, row_number() OVER (PARTITION BY faculty_key, academic_year ORDER BY id DESC) AS position
    FROM faculty WHERE academic_year IS NOT NULL
)
UPDATE faculty f SET legacy_year_duplicate = TRUE FROM duplicates d WHERE f.id = d.id AND d.position > 1;
CREATE UNIQUE INDEX faculty_active_identity_year ON faculty (faculty_key, academic_year)
    WHERE deleted_at IS NULL AND NOT legacy_year_duplicate;
CREATE UNIQUE INDEX faculty_active_number_year ON faculty (lower(btrim(employee_no)), academic_year)
    WHERE deleted_at IS NULL AND NOT legacy_year_duplicate AND NULLIF(btrim(employee_no), '') IS NOT NULL;
CREATE INDEX faculty_active_academic_year ON faculty (academic_year DESC, faculty_key) WHERE deleted_at IS NULL;

ALTER TABLE program_accreditations
    ADD COLUMN accreditation_year SMALLINT CHECK (accreditation_year BETWEEN 1900 AND 2200),
    ADD COLUMN accreditation_year_inferred BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN legacy_year_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN deleted_at TIMESTAMPTZ,
    ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
UPDATE program_accreditations SET accreditation_year =
    EXTRACT(YEAR FROM COALESCE(valid_from, valid_until, updated_at::date)), accreditation_year_inferred = TRUE
WHERE EXTRACT(YEAR FROM COALESCE(valid_from, valid_until, updated_at::date)) BETWEEN 1900 AND 2200;
WITH duplicates AS (
    SELECT id, row_number() OVER (
        PARTITION BY program_id, campus_id, accreditation_year
        ORDER BY valid_from DESC NULLS LAST, updated_at DESC, id DESC
    ) AS position FROM program_accreditations
)
UPDATE program_accreditations a SET legacy_year_duplicate = TRUE FROM duplicates d WHERE a.id = d.id AND d.position > 1;
CREATE UNIQUE INDEX accreditation_active_offering_year
    ON program_accreditations (program_id, campus_id, accreditation_year)
    WHERE deleted_at IS NULL AND NOT legacy_year_duplicate;
CREATE INDEX accreditation_active_year ON program_accreditations (accreditation_year DESC) WHERE deleted_at IS NULL;

CREATE TABLE accreditation_documents (
    id BIGSERIAL PRIMARY KEY,
    accreditation_id BIGINT NOT NULL REFERENCES program_accreditations(id),
    filename VARCHAR(180) NOT NULL,
    contents BYTEA NOT NULL CHECK (octet_length(contents) BETWEEN 1 AND 5242880),
    UNIQUE (accreditation_id, filename)
);

CREATE TABLE portal_record_revision (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    revision BIGINT NOT NULL DEFAULT 0
);
INSERT INTO portal_record_revision DEFAULT VALUES;

CREATE FUNCTION advance_portal_record_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE portal_record_revision SET revision = revision + 1;
    RETURN NULL;
END
$$;

-- Before-statement triggers use one lock order and publish only committed changes.
DO $$
DECLARE table_name TEXT;
BEGIN
    FOREACH table_name IN ARRAY ARRAY['licensure_students', 'licensure_attempts', 'licensure_attachments', 'faculty',
        'faculty_qualifications', 'program_accreditations', 'accreditation_documents',
        'institutional_scorecards', 'programs', 'departments', 'campuses', 'program_campuses']
    LOOP
        EXECUTE format('CREATE TRIGGER portal_record_revision_trigger
            BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH STATEMENT
            EXECUTE FUNCTION advance_portal_record_revision()', table_name);
    END LOOP;
END
$$;
