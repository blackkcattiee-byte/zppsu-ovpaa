<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

if (getenv('APP_DEMO_DATA') !== '1') {
    fwrite(STDERR, "Enable APP_DEMO_DATA only on the isolated demo database before seeding.\n");
    exit(1);
}

if (!getenv('DATABASE_URL') && (!getenv('DB_HOST') || !getenv('DB_NAME'))) {
    fwrite(STDERR, "Set DATABASE_URL or DB_HOST and DB_NAME explicitly for the demo database.\n");
    exit(1);
}

require_once __DIR__ . '/../src/db.php';

try {
    $pdo = db();
    $pdo->beginTransaction();
    $pdo->exec("SELECT pg_advisory_xact_lock(hashtext('zppsu_demo_seed'))");

    $roles = [
        ['Demo VPAA', 'vpaa'], ['Demo IQA', 'iqa'],
        ['Demo LEMU', 'lemu'],
    ];
    $accountInsert = $pdo->prepare(
        'INSERT INTO accounts (display_name,email,password_hash,role) VALUES (?,?,?,?) ON CONFLICT (email) DO NOTHING RETURNING id'
    );
    $lookup = $pdo->prepare('SELECT id FROM accounts WHERE email=? AND role=?');
    $accountIds = [];
    $newLogins = [];
    $password = bin2hex(random_bytes(12));
    foreach ($roles as [$name, $role]) {
        $email = "zppsu.{$role}@example.test";
        $accountInsert->execute([$name, $email, password_hash($password, PASSWORD_DEFAULT), $role]);
        $newId = $accountInsert->fetchColumn();
        if ($newId !== false) $newLogins[] = $email;
        $lookup->execute([$email, $role]);
        $id = $lookup->fetchColumn();
        if ($id === false) throw new RuntimeException("Demo account has an unexpected role: {$email}");
        $accountIds[$role] = (int) $id;
    }

    $programCount = (int) $pdo->query('SELECT COUNT(*) FROM programs WHERE board_exam=TRUE')->fetchColumn();
    if ((int) $pdo->query('SELECT COUNT(*) FROM departments')->fetchColumn() === 0
        || (int) $pdo->query('SELECT COUNT(*) FROM campuses')->fetchColumn() === 0 || $programCount === 0) {
        throw new RuntimeException('Apply backend/database/schema.sql before running the demo seeder.');
    }
    $vpaaId = $accountIds['vpaa'];
    $iqaId = $accountIds['iqa'];
    $lemuId = $accountIds['lemu'];
    $pdo->exec("WITH offerings AS (
        SELECT p.department_id,p.id AS program_id,c.id AS campus_id,
            row_number() OVER (ORDER BY c.campus_type DESC,p.id,c.id)-1 AS slot,
            COUNT(*) OVER () AS total
        FROM program_campuses pc JOIN programs p ON p.id=pc.program_id JOIN campuses c ON c.id=pc.campus_id
    )
        INSERT INTO faculty (employee_no,full_name,department_id,program_id,campus_id,appointment_type,academic_rank,application_date,studying_masters,studying_doctorate,academic_year)
        SELECT 'ZPPSU-SAMPLE-F-'||y, 'Demo Faculty '||y, o.department_id,o.program_id,o.campus_id,
            CASE WHEN y%4=0 THEN 'visiting' ELSE 'regular' END,
            CASE WHEN y%3=0 THEN 'Professor' ELSE 'Assistant Professor' END,
            make_date(y,8,15),y<2009,y BETWEEN 2009 AND 2017,y||'-'||(y+1)
        FROM generate_series(2000,2026) y JOIN offerings o ON o.slot=((y-2000)*7)%o.total
        WHERE NOT EXISTS (SELECT 1 FROM faculty f WHERE f.employee_no='ZPPSU-SAMPLE-F-'||y)
        ON CONFLICT DO NOTHING");
    $pdo->exec("UPDATE faculty SET application_date=make_date(y,8,15), academic_year=COALESCE(academic_year,y||'-'||(y+1))
        FROM generate_series(2000,2026) y
        WHERE employee_no='ZPPSU-SAMPLE-F-'||y AND full_name='Demo Faculty '||y AND application_date IS NULL");
    $pdo->exec("INSERT INTO faculty_qualifications (faculty_id,degree_level,degree_name,field_of_study,institution,year_completed)
        SELECT f.id, CASE WHEN y<2009 THEN 'bachelors' WHEN y<2018 THEN 'masters' ELSE 'doctorate' END,
        CASE WHEN y<2009 THEN 'Bachelor' WHEN y<2018 THEN 'Master' ELSE 'Doctorate' END||' degree (Demo)',d.name,'ZPPSU Demo Records',y
        FROM faculty f JOIN generate_series(2000,2026) y ON f.employee_no='ZPPSU-SAMPLE-F-'||y JOIN departments d ON d.id=f.department_id
        WHERE NOT EXISTS (SELECT 1 FROM faculty_qualifications q WHERE q.faculty_id=f.id AND q.degree_name=CASE WHEN y<2009 THEN 'Bachelor' WHEN y<2018 THEN 'Master' ELSE 'Doctorate' END||' degree (Demo)')");
    $pdo->exec("INSERT INTO faculty_qualifications (faculty_id,degree_level,degree_name,field_of_study,institution,year_completed)
        SELECT f.id,'bachelors','Bachelor degree (Demo)',d.name,'ZPPSU Demo Records',y-4
        FROM generate_series(2009,2026) y JOIN faculty f ON f.employee_no='ZPPSU-SAMPLE-F-'||y
        JOIN departments d ON d.id=f.department_id
        WHERE NOT EXISTS (SELECT 1 FROM faculty_qualifications q WHERE q.faculty_id=f.id AND q.degree_level='bachelors')");
    $pdo->exec("CREATE TEMP TABLE demo_licensure_seed ON COMMIT DROP AS
        SELECT p.id AS program_id, c.id AS campus_id, y AS exam_year, make_date(y,6,15) AS exam_date,
            'ZPPSU-SAMPLE-'||y||'-'||lpad(p.id::text,3,'0')||campus.suffix AS student_number,
            'Demo Examinee '||y||'-'||p.id||campus.suffix AS full_name, ((p.id+y)%2=0) AS first_time,
            CASE WHEN (p.id+y+campus.offset_no)%5<3 THEN 'passed' ELSE 'failed' END AS result,
            (60+((y+p.id*7+campus.offset_no)%41))::numeric AS percentile
        FROM programs p JOIN program_campuses pc ON pc.program_id=p.id JOIN campuses c ON c.id=pc.campus_id
        CROSS JOIN generate_series(2000,2026) y
        CROSS JOIN LATERAL (VALUES (
            CASE WHEN c.campus_type='main' THEN '' ELSE '-C'||c.id END,
            CASE WHEN c.campus_type='main' THEN 0 ELSE c.id END
        )) AS campus(suffix, offset_no)
        WHERE p.board_exam
        UNION ALL
        SELECT p.id, c.id, 2026, entry.exam_date, 'ZPPSU-SAMPLE-2026-DEC-'||p.id||'-'||entry.slot,
            'Demo December Examinee '||p.id||'-'||entry.slot, entry.first_time, entry.result, entry.percentile
        FROM programs p JOIN program_campuses pc ON pc.program_id=p.id
        JOIN campuses c ON c.id=pc.campus_id AND c.campus_type='main'
        CROSS JOIN (VALUES (1,DATE '2026-06-15',TRUE,'passed',92.50),
            (2,DATE '2026-11-15',FALSE,'passed',86.25),(3,DATE '2026-11-15',TRUE,'failed',NULL),
            (4,DATE '2026-11-15',TRUE,'pending',NULL)) entry(slot,exam_date,first_time,result,percentile)
        WHERE p.board_exam");
    $pdo->exec("INSERT INTO licensure_students (student_number, full_name, program_id, academic_year, graduation_year, is_demo)
        SELECT student_number, full_name, program_id, exam_year::text, exam_year, TRUE FROM demo_licensure_seed
        ON CONFLICT (program_id, academic_year, student_key) DO NOTHING");
    $pdo->exec("WITH entered AS (
        INSERT INTO licensure_attempts (student_id,program_id,student_key,exam_year,schedule,exam_date,exam_name,
            campus_id,first_time,result,percentile,exam_batch,needs_examinee_verification)
        SELECT s.id,b.program_id,s.student_key,b.exam_year,to_char(b.exam_date,'YYYY-MM-DD'),b.exam_date,
            'Licensure examination',b.campus_id,b.first_time,b.result,b.percentile,
            CASE WHEN EXTRACT(MONTH FROM b.exam_date) <= 6 THEN 1 ELSE 2 END,TRUE
        FROM demo_licensure_seed b JOIN licensure_students s ON s.program_id=b.program_id
            AND s.academic_year=b.exam_year::text AND s.student_key='id:'||lower(b.student_number) AND s.is_demo
        WHERE NOT EXISTS (SELECT 1 FROM licensure_attempts prior WHERE prior.student_id=s.id
            AND prior.exam_year=b.exam_year AND prior.schedule_key=to_char(b.exam_date,'YYYY-MM-DD'))
        ON CONFLICT DO NOTHING RETURNING exam_year
    )
    INSERT INTO audit_logs (account_id, action, entity, details)
        SELECT {$lemuId},'imported','licensure_import',jsonb_build_object('rows',COUNT(*),'mode','takers')
        FROM entered HAVING COUNT(*) > 0");
    $pdo->exec("INSERT INTO institutional_scorecards (indicator,strategic_area,academic_year,target_value,actual_value,unit,active,updated_by)
        SELECT '[ZPPSU] Board exam pass rate','Institutional Performance',b.exam_year::text,75,
            ROUND(100.0*COUNT(*) FILTER (WHERE b.result='passed')/NULLIF(COUNT(*) FILTER (WHERE b.result<>'absent'),0),2),
            '%',TRUE,{$vpaaId}
        FROM licensure_attempts b JOIN licensure_students s ON s.id=b.student_id
        WHERE s.is_demo AND b.archived_at IS NULL AND b.exam_year IS NOT NULL AND NOT EXISTS (SELECT 1 FROM institutional_scorecards measures
            WHERE measures.indicator='[ZPPSU] Board exam pass rate' AND measures.academic_year=b.exam_year::text)
        GROUP BY b.exam_year");
    $pdo->exec("WITH offerings AS (
        SELECT pc.*,row_number() OVER (ORDER BY c.campus_type DESC,pc.program_id,pc.campus_id)-1 AS slot,COUNT(*) OVER () AS total
        FROM program_campuses pc JOIN campuses c ON c.id=pc.campus_id
    )
        INSERT INTO program_accreditations (program_id,campus_id,accreditation_level,accrediting_body,status,valid_from,valid_until,notes,updated_by,accreditation_year)
        SELECT o.program_id,o.campus_id,CASE WHEN y>=2020 THEN 'Level III' ELSE 'Level I' END,'Demo Accrediting Body',
            CASE WHEN y=2026 THEN 'candidate' WHEN y>=2023 THEN 'current' ELSE 'expired' END,
            make_date(y,1,1),make_date(y+3,12,31),'[ZPPSU] synthetic accreditation year='||y,{$iqaId},y
        FROM generate_series(2000,2026) y JOIN offerings o ON o.slot=((y-2000)*7)%o.total
        WHERE NOT EXISTS (SELECT 1 FROM program_accreditations a WHERE a.notes='[ZPPSU] synthetic accreditation year='||y)
        ON CONFLICT DO NOTHING");
    $pdo->exec("INSERT INTO audit_logs (account_id,action,entity,entity_id,details,created_at)
        SELECT {$vpaaId},'created','demo_seed',NULL,jsonb_build_object('seed_year',y,'synthetic',TRUE),
            make_timestamptz(y,11,20,12,0,0,'Asia/Manila')
        FROM generate_series(2000,2026) y WHERE NOT EXISTS (SELECT 1 FROM audit_logs l WHERE l.entity='demo_seed' AND l.details->>'seed_year'=y::text)");

    $pdo->commit();
    fwrite(STDOUT, "Demo data is ready for 2000–2026.\n");
    if ($newLogins) {
        fwrite(STDOUT, "Password for accounts created in this run: {$password}\n");
        foreach ($newLogins as $email) fwrite(STDOUT, "{$email}\n");
    }
} catch (Throwable $error) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        try { $pdo->rollBack(); } catch (Throwable) { /* Connection may have been dropped. */ }
    }
    error_log((string) $error);
    fwrite(STDERR, "Demo seeding failed. Confirm schema.sql is applied and PHP has pdo_pgsql enabled. No partial transaction was committed.\n");
    exit(1);
}
