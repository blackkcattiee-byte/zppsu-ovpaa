ALTER TABLE accounts ADD COLUMN IF NOT EXISTS password_reset_version BIGINT NOT NULL DEFAULT 0;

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
