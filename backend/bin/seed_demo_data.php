<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || getenv('APP_DEMO_DATA') !== '1') {
    if (PHP_SAPI === 'cli') fwrite(STDERR, "Enable APP_DEMO_DATA only on a separate demo database.\n");
    exit(1);
}
if (!getenv('DATABASE_URL') && (!getenv('DB_HOST') || !getenv('DB_NAME'))) {
    fwrite(STDERR, "Set the database connection explicitly for the demo database.\n");
    exit(1);
}

require_once __DIR__ . '/../src/db.php';

try {
    $pdo = db();
    $pdo->beginTransaction();
    $pdo->exec("SELECT pg_advisory_xact_lock(hashtext('zppsu_demo_seed'))");
    $password = getenv('ZPPSU_DEMO_PASSWORD') ?: bin2hex(random_bytes(12));
    $create = $pdo->prepare('INSERT INTO accounts (display_name, email, password_hash, role)
        VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING');
    $newLogins = [];
    foreach (['vpaa', 'iqa', 'lemu'] as $role) {
        $email = "zppsu.{$role}@example.test";
        $create->execute(['Demo ' . strtoupper($role), $email, password_hash($password, PASSWORD_DEFAULT), $role]);
        if ($create->rowCount()) $newLogins[] = $email;
    }

    $pdo->exec("CREATE TEMP TABLE demo_faculty_seed ON COMMIT DROP AS
        SELECT o.campus_id, o.program_id, p.department_id, slot,
            'DEMO-ROSTER-' || o.program_id || '-' || CASE WHEN slot = 1 THEN 0 ELSE o.campus_id END || '-' || slot AS employee_no,
            majors.major_id
        FROM program_catalog_offerings o JOIN programs p ON p.id = o.program_id
        CROSS JOIN generate_series(1, 10) slot
        LEFT JOIN LATERAL (
            SELECT (array_agg(x.choice_program_id ORDER BY x.major_name))[
                1 + ((slot - 1)::int % NULLIF(COUNT(*)::int, 0))] AS major_id
            FROM program_catalog_choices x WHERE x.program_id = o.program_id AND x.campus_id = o.campus_id AND x.major_name IS NOT NULL
        ) majors ON TRUE");
    $pdo->exec("INSERT INTO faculty (employee_no, full_name, department_id, appointment_type, academic_rank, academic_year)
        SELECT DISTINCT employee_no, 'Demo Faculty ' || substr(employee_no, length('DEMO-ROSTER-') + 1), department_id,
            CASE WHEN slot = 10 THEN 'visiting' ELSE 'regular' END,
            CASE WHEN slot <= 2 THEN 'Professor' WHEN slot <= 5 THEN 'Associate Professor' ELSE 'Instructor' END, '2025-2026'
        FROM demo_faculty_seed ON CONFLICT DO NOTHING");
    $pdo->exec("INSERT INTO faculty_roster_assignments (faculty_id, campus_id, program_id, major_id)
        SELECT f.id, x.campus_id, x.program_id, x.major_id FROM demo_faculty_seed x JOIN faculty f
            ON f.employee_no = x.employee_no AND f.academic_year = '2025-2026' AND f.deleted_at IS NULL
        ON CONFLICT DO NOTHING");

    $pdo->exec("CREATE TEMP TABLE demo_exams_seed ON COMMIT DROP AS
        SELECT x.choice_program_id AS program_id, x.campus_id, x.exam_name, slot,
            'DEMO-EXAM-' || x.campus_id || '-' || x.choice_program_id || '-' || slot AS student_number
        FROM program_catalog_choices x CROSS JOIN generate_series(1, 2) slot WHERE x.exam_source IS NOT NULL");
    $pdo->exec("INSERT INTO licensure_students (student_number, full_name, program_id, academic_year, graduation_year, is_demo)
        SELECT student_number, 'Demo Examinee ' || substr(student_number, length('DEMO-EXAM-') + 1),
            program_id, '2025-2026', 2026, TRUE FROM demo_exams_seed
        ON CONFLICT (program_id, academic_year, student_key) DO NOTHING");
    $pdo->exec("INSERT INTO licensure_attempts (student_id, program_id, student_key, exam_year, schedule, exam_date,
        exam_name, exam_batch, campus_id, first_time, result, examinee_number)
        SELECT s.id, x.program_id, s.student_key, 2026, 'Demo November 2026 session', DATE '2026-11-15',
            x.exam_name, 2, x.campus_id, TRUE, CASE WHEN x.slot = 1 THEN 'passed' ELSE 'failed' END, x.student_number
        FROM demo_exams_seed x JOIN licensure_students s ON s.program_id = x.program_id
            AND s.student_number = x.student_number AND s.academic_year = '2025-2026' AND s.is_demo
        WHERE NOT EXISTS (SELECT 1 FROM licensure_attempts b WHERE b.student_id = s.id AND b.campus_id = x.campus_id
            AND b.exam_year = 2026 AND b.schedule_key = 'demo november 2026 session')
        ON CONFLICT DO NOTHING");

    $pdo->commit();
    fwrite(STDOUT, "Demo Data for S.Y. 2025–2026 is ready.\n");
    if ($newLogins && !getenv('ZPPSU_DEMO_PASSWORD')) {
        fwrite(STDOUT, "Password for newly created demo accounts: {$password}\n");
        foreach ($newLogins as $email) fwrite(STDOUT, "{$email}\n");
    }
} catch (Throwable $error) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    error_log((string) $error);
    fwrite(STDERR, "Demo seed failed. Confirm the base schema is installed.\n");
    exit(1);
}
