ALTER TABLE kpi_requests
    ADD COLUMN IF NOT EXISTS department_id BIGINT REFERENCES departments(id),
    ADD COLUMN IF NOT EXISTS program_id BIGINT REFERENCES programs(id);

CREATE INDEX IF NOT EXISTS idx_kpi_requests_scope
    ON kpi_requests(department_id, program_id, academic_year, status);
