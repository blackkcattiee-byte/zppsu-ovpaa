<?php
declare(strict_types=1);

const DEMO_FACULTY_NUMBER = '^(DEMO-F-[0-9]{4}|SAMPLE-F-[0-9]+-[0-9]+|ZPPSU-SAMPLE-F-.+|DEMO-ROSTER-[0-9]+-[0-9]+-[0-9]+)$';

function faculty_record_scope(bool $includeLegacyDuplicates = false): string
{
    return "f.deleted_at IS NULL" . ($includeLegacyDuplicates ? '' : ' AND NOT f.legacy_year_duplicate')
        . (getenv('APP_DEMO_DATA') === '1' ? ''
        : " AND COALESCE(f.employee_no, '') !~ '" . DEMO_FACULTY_NUMBER . "'");
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) return $pdo;

    $url = getenv('DATABASE_URL');
    if ($url) {
        $parts = parse_url($url);
        if ($parts === false) throw new RuntimeException('Invalid DATABASE_URL');
        $host = $parts['host'] ?? 'localhost';
        $port = $parts['port'] ?? 5432;
        $name = ltrim($parts['path'] ?? '', '/');
        $user = rawurldecode($parts['user'] ?? '');
        $pass = rawurldecode($parts['pass'] ?? '');
        $options = [];
        parse_str($parts['query'] ?? '', $options);
        $sslmode = $options['sslmode'] ?? null;
    } else {
        $host = getenv('DB_HOST') ?: 'localhost';
        $port = getenv('DB_PORT') ?: '5432';
        $name = getenv('DB_NAME') ?: 'starter';
        $user = getenv('DB_USER') ?: 'starter';
        $pass = getenv('DB_PASSWORD') ?: '';
        $sslmode = getenv('DB_SSLMODE') ?: null;
    }

    $dsn = "pgsql:host={$host};port={$port};dbname={$name}";
    if ($sslmode) $dsn .= ";sslmode={$sslmode}";
    $libpqOptions = (string) ($options['options'] ?? '');
    if ($libpqOptions !== '') $dsn .= ";options=" . str_replace(';', '\\;', $libpqOptions);
    $pdoOptions = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        // Parameterized unnamed statements avoid stale prepared statements on pooled connections.
        PDO::PGSQL_ATTR_DISABLE_PREPARES => true,
    ];
    $pdo = new PDO($dsn, $user, $pass, $pdoOptions);
    $migrationNames = ['2026_11_30_program_catalog.sql', '2026_11_30_extension_program_offerings.sql',
        '2026_11_30_board_exam_percentiles.sql', '2026_12_01_faculty_study_status.sql',
        '2026_12_01_demo_board_exam_percentiles.sql', '2026_12_01_sample_faculty_qualifications.sql',
        '2026_12_01_board_exam_batches.sql', '2026_12_02_board_exam_review.sql',
        '2026_12_03_qualification_graduation_dates.sql', '2026_12_03_board_exam_student_details.sql',
        '2026_12_03_vp_student_requests.sql', '2026_12_03_password_reset_codes.sql',
        '2026_12_12_faculty_sample_names.sql', '2026_12_12_board_exam_filipino_names.sql',
        '2026_12_12_faculty_profile_photos.sql', '2026_12_12_account_photos.sql',
        '2026_12_13_zppsu_sample_branding.sql', '2026_12_13_board_exam_drafts.sql',
        '2026_12_28_lemu_licensure.sql', '2026_12_29_lemu_record_management.sql',
        '2026_12_29_annual_records.sql', '2027_01_02_campus_monitoring.sql'];
    if ($pdo->query("SELECT to_regclass('app_schema_migrations')")->fetchColumn()) {
        $applied = $pdo->query('SELECT name FROM app_schema_migrations')->fetchAll(PDO::FETCH_COLUMN);
        if (!array_diff($migrationNames, $applied)) return $pdo;
    }
    // Temporary CRUD demo table used by the starter screen and items API.
    $pdo->exec("CREATE TABLE IF NOT EXISTS items (
        id BIGSERIAL PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )");
    $pdo->exec("CREATE TABLE IF NOT EXISTS institutional_scorecards (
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
    )");
    $pdo->exec("CREATE TABLE IF NOT EXISTS audit_logs (
        id BIGSERIAL PRIMARY KEY,
        account_id BIGINT REFERENCES accounts(id),
        action VARCHAR(80) NOT NULL,
        entity VARCHAR(80) NOT NULL,
        entity_id BIGINT,
        details JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )");
    $pdo->exec("CREATE TABLE IF NOT EXISTS app_sessions (
        session_key CHAR(64) PRIMARY KEY,
        session_data TEXT NOT NULL,
        last_activity TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )");
    // Keep existing hosted databases compatible with the faculty directory.
    $pdo->exec('ALTER TABLE faculty ADD COLUMN IF NOT EXISTS program_id BIGINT REFERENCES programs(id)');
    $pdo->exec('ALTER TABLE faculty ADD COLUMN IF NOT EXISTS application_date DATE');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_faculty_program ON faculty(program_id)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_faculty_application_date ON faculty(application_date)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS app_schema_migrations (name VARCHAR(200) PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
    $migrationCheck = $pdo->prepare('SELECT 1 FROM app_schema_migrations WHERE name = ?');
    foreach ($migrationNames as $migrationName) {
        $migrationCheck->execute([$migrationName]);
        if ($migrationCheck->fetchColumn()) continue;
        $migrationPath = dirname(__DIR__) . '/database/migrations/' . $migrationName;
        if (!is_file($migrationPath)) throw new RuntimeException('A required database migration is missing: ' . $migrationName);
        $pdo->beginTransaction();
        try {
            $pdo->exec("SELECT pg_advisory_xact_lock(hashtext('zppsu_schema_migrations'))");
            $migrationCheck->execute([$migrationName]);
            if ($migrationCheck->fetchColumn()) {
                $pdo->commit();
                continue;
            }
            $pdo->exec((string) file_get_contents($migrationPath));
            $markMigration = $pdo->prepare('INSERT INTO app_schema_migrations (name) VALUES (?) ON CONFLICT (name) DO NOTHING');
            $markMigration->execute([$migrationName]);
            $pdo->commit();
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $error;
        }
    }
    return $pdo;
}

function portal_record_revision(PDO $pdo): string
{
    return (string) $pdo->query("SELECT revision || ':' || CURRENT_DATE FROM portal_record_revision")->fetchColumn();
}

function portal_lock_records(PDO $pdo): void
{
    $pdo->query('SELECT revision FROM portal_record_revision FOR UPDATE')->closeCursor();
}
