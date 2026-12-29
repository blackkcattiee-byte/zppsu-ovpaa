ALTER TABLE licensure_attempts
    ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS archived_by BIGINT REFERENCES accounts(id);
