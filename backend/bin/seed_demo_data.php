<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

if (getenv('APP_DEMO_DATA') !== '1') {
    fwrite(STDERR, "Enable APP_DEMO_DATA only on the isolated sample database before seeding.\n");
    exit(1);
}

// Load the project .env for local CLI use without printing secrets.
if (!getenv('DATABASE_URL')) {
    $envFile = dirname(__DIR__, 2) . '/.env';
    if (is_file($envFile)) {
        foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
            if (str_starts_with(trim($line), '#') || !str_contains($line, '=')) continue;
            [$key, $value] = explode('=', $line, 2);
            $key = trim($key);
            $value = trim(trim($value), "\"'");
            if ($key !== '' && getenv($key) === false) putenv("{$key}={$value}");
        }
    }
}

require_once __DIR__ . '/../src/db.php';

const DEMO_PASSWORD = 'ZppsuDemo2026!';

try {
    $pdo = db();
    $pdo->beginTransaction();
    $pdo->exec("SELECT pg_advisory_xact_lock(hashtext('zppsu_demo_seed'))");

    $roles = [
        ['ZPPSU VPAA', 'vpaa'], ['ZPPSU IQA', 'iqa'],
        ['ZPPSU CET Dean', 'cet_dean'], ['ZPPSU CET Chair', 'cet_chair'],
        ['ZPPSU CTE Dean', 'cte_dean'], ['ZPPSU CTE Chair', 'cte_chair'],
    ];
    $accountInsert = $pdo->prepare(
        'INSERT INTO accounts (display_name,email,password_hash,role) VALUES (?,?,?,?) ON CONFLICT (email) DO NOTHING'
    );
    $accountIds = [];
    foreach ($roles as [$name, $role]) {
        $email = "zppsu.{$role}@example.test";
        $accountInsert->execute([$name, $email, password_hash(DEMO_PASSWORD, PASSWORD_DEFAULT), $role]);
        $lookup = $pdo->prepare('SELECT id FROM accounts WHERE email=?');
        $lookup->execute([$email]);
        $accountIds[$role] = (int) $lookup->fetchColumn();
    }

    $programCount = (int) $pdo->query('SELECT COUNT(*) FROM programs WHERE board_exam=TRUE')->fetchColumn();
    if ((int) $pdo->query('SELECT COUNT(*) FROM departments')->fetchColumn() === 0
        || (int) $pdo->query('SELECT COUNT(*) FROM campuses')->fetchColumn() === 0 || $programCount === 0) {
        throw new RuntimeException('Apply backend/database/schema.sql before running the sample-data seeder.');
    }
    $vpaaId = $accountIds['vpaa'];
    $iqaId = $accountIds['iqa'];
    $cetChairId = $accountIds['cet_chair'];
    $cteChairId = $accountIds['cte_chair'];
    $pdo->exec("INSERT INTO faculty (employee_no,full_name,department_id,campus_id,appointment_type,academic_rank)
        SELECT 'ZPPSU-SAMPLE-F-'||y,
               (ARRAY['Maria','Jose','Juan','Ana','Miguel','Angela','Carlo','Andrea','Mark','Catherine','John','Mary','Roberto','Josephine','Antonio','Lourdes','Emmanuel','Maricel','Daniel','Kristine','Ramon','Teresa','Alejandro','Rose','Gabriel','Patricia','Francis','Liza','Benjamin','Cecilia','Rafael','Cristina','Paolo','Grace','Eduardo','Nina','Dominic','Janine','Noel','Arlene','Ferdinand']::text[])[((y-2000)%41)+1]
               || ' ' || (ARRAY['Dela Cruz','Santos','Reyes','Garcia','Mendoza','Bautista','Ramos','Flores','Gonzales','Aquino','Castro','Villanueva','Fernandez','Cruz','Lopez','Mercado','Navarro','Perez','Morales','Santiago']::text[])[(((y-2000)*7)%20)+1],
               d.id, c.id, CASE WHEN y%4=0 THEN 'visiting' ELSE 'regular' END, CASE WHEN y%3=0 THEN 'Professor' ELSE 'Assistant Professor' END
        FROM generate_series(2000,2026) y
        JOIN (SELECT id,row_number() OVER (ORDER BY id)-1 AS n FROM departments) d ON d.n=(y-2000)%(SELECT COUNT(*) FROM departments)
        JOIN (SELECT id,row_number() OVER (ORDER BY id)-1 AS n FROM campuses) c ON c.n=(y-2000)%(SELECT COUNT(*) FROM campuses)
        ON CONFLICT (employee_no) DO NOTHING");
    $pdo->exec("INSERT INTO faculty_qualifications (faculty_id,degree_level,degree_name,field_of_study,institution,year_completed,graduation_date)
        SELECT f.id, CASE WHEN y<2009 THEN 'bachelors' WHEN y<2018 THEN 'masters' ELSE 'doctorate' END,
        CASE WHEN y<2009 THEN 'Bachelor' WHEN y<2018 THEN 'Master' ELSE 'Doctorate' END||' degree (ZPPSU Sample)',d.name,'ZPPSU Records',y,make_date(y,6,30)
        FROM faculty f JOIN generate_series(2000,2026) y ON f.employee_no='ZPPSU-SAMPLE-F-'||y JOIN departments d ON d.id=f.department_id
        WHERE NOT EXISTS (SELECT 1 FROM faculty_qualifications q WHERE q.faculty_id=f.id AND q.degree_name=CASE WHEN y<2009 THEN 'Bachelor' WHEN y<2018 THEN 'Master' ELSE 'Doctorate' END||' degree (ZPPSU Sample)')");
    $pdo->exec("INSERT INTO kpi_requests (title,instructions,academic_year,exam_name,due_date,status,created_by)
        SELECT '[ZPPSU] Board exam KPI '||y,'ZPPSU sample data for workflow testing. Contains fictional records.',y::text,'Licensure examination',make_date(y,12,15),CASE WHEN y=2026 THEN 'open' ELSE 'closed' END,{$vpaaId}
        FROM generate_series(2000,2026) y WHERE NOT EXISTS (SELECT 1 FROM kpi_requests r WHERE r.title='[ZPPSU] Board exam KPI '||y)");
    $pdo->exec("WITH name_pool AS (
        SELECT ARRAY['Christine','Maria','Jose','Juan','Ana','Miguel','Angela','Carlo','Andrea','Mark','Catherine','John','Mary','Roberto','Josephine','Antonio','Lourdes','Emmanuel','Maricel','Daniel','Kristine','Ramon','Teresa','Alejandro','Rose','Gabriel','Patricia','Francis','Liza','Benjamin','Cecilia','Rafael','Cristina','Paolo','Grace','Eduardo','Nina','Dominic','Janine','Noel','Arlene','Ferdinand','Joshua','Stephanie','Rochelle','Anthony','Mikaela','Renato','Camille','Isabel']::text[] AS given_names,
               ARRAY['Laurente','Dela Cruz','Santos','Reyes','Garcia','Mendoza','Bautista','Ramos','Flores','Gonzales','Aquino','Castro','Villanueva','Fernandez','Cruz','Lopez','Mercado','Navarro','Perez','Morales','Santiago','Tan','Rivera','Torres','Valdez','Manalo','Padilla','Salazar','Domingo','Rosales','Pascual','Delos Reyes','Abad','Alcantara','Bernardo','Cabrera','Dizon','Estrada','Francisco','Luna']::text[] AS surnames
    ), exam_samples AS (
        SELECT r.id AS request_id,p.id AS program_id,c.id AS campus_id,sample.student_number,
               ROW_NUMBER() OVER (ORDER BY y,p.id,c.id)::integer AS sample_number,y,
               make_date(y,6,15) AS exam_date,1+((p.id+y+sample.campus_offset)%2) AS exam_batch,
               ((p.id+y)%2=0) AS first_time,
               CASE WHEN (p.id+y+sample.campus_offset)%5<3 THEN 'passed' ELSE 'failed' END AS result,
               60+((y+p.id*7+sample.campus_offset)%41) AS percentile,
               CASE WHEN d.name='College of Teacher Education' THEN {$cteChairId} ELSE {$cetChairId} END AS entered_by
        FROM generate_series(2000,2026) y JOIN kpi_requests r ON r.title='[ZPPSU] Board exam KPI '||y
        CROSS JOIN programs p JOIN departments d ON d.id=p.department_id
        JOIN program_campuses pc ON pc.program_id=p.id JOIN campuses c ON c.id=pc.campus_id
        CROSS JOIN LATERAL (
            SELECT 'ZPPSU-SAMPLE-'||y||'-'||lpad(p.id::text,3,'0')||suffix AS student_number,
                   y||'-'||p.id||suffix AS label, campus_offset
            FROM (VALUES (CASE WHEN c.campus_type='main' THEN '' ELSE '-C'||c.id END,
                          CASE WHEN c.campus_type='main' THEN 0 ELSE c.id END)) AS campus(suffix, campus_offset)
        ) sample
        WHERE p.board_exam=TRUE AND NOT EXISTS (SELECT 1 FROM board_exam_records b WHERE b.student_number=sample.student_number)
    )
    INSERT INTO board_exam_records (request_id,program_id,campus_id,student_number,student_name,graduation_year,exam_date,exam_batch,first_time,result,percentile,entered_by)
        SELECT sample.request_id,sample.program_id,sample.campus_id,sample.student_number,
               names.given_names[((sample.sample_number-1)%cardinality(names.given_names))+1]||' '||names.surnames[(((sample.sample_number-1)/cardinality(names.given_names))%cardinality(names.surnames))+1],
               sample.y,sample.exam_date,sample.exam_batch,sample.first_time,sample.result,sample.percentile,sample.entered_by
        FROM exam_samples sample CROSS JOIN name_pool names");
    $boardExamOfferingCount = (int) $pdo->query(
        'SELECT COUNT(*) FROM program_campuses pc JOIN programs p ON p.id=pc.program_id WHERE p.board_exam=TRUE'
    )->fetchColumn();
    $pdo->exec("INSERT INTO institutional_scorecards (indicator,strategic_area,academic_year,target_value,actual_value,unit,active,updated_by)
        SELECT '[ZPPSU] Board exam pass rate','Institutional Performance',y::text,70+((y-2000)%16),55+((y-2000)%40),'%',TRUE,{$vpaaId}
        FROM generate_series(2000,2026) y WHERE NOT EXISTS (SELECT 1 FROM institutional_scorecards s WHERE s.indicator='[ZPPSU] Board exam pass rate' AND s.academic_year=y::text)");
    $pdo->exec("WITH numbered_programs AS (SELECT p.id,row_number() OVER (ORDER BY p.id)-1 AS n FROM programs p WHERE p.board_exam=TRUE), numbered_campuses AS (SELECT c.id,row_number() OVER (ORDER BY c.id)-1 AS n FROM campuses c)
        INSERT INTO program_accreditations (program_id,campus_id,accreditation_level,accrediting_body,status,valid_from,valid_until,notes,updated_by)
        SELECT p.id,c.id,CASE WHEN y>=2020 THEN 'Level III' ELSE 'Level I' END,'ZPPSU Sample Accrediting Body',CASE WHEN y>=2024 THEN 'current' ELSE 'expired' END,make_date(y,1,1),make_date(LEAST(y+3,2026),12,31),'[ZPPSU] sample accreditation year='||y,{$iqaId}
        FROM generate_series(2000,2026) y JOIN numbered_programs p ON p.n=(y-2000)%{$programCount} JOIN numbered_campuses c ON c.n=y%(SELECT COUNT(*) FROM campuses)
        WHERE NOT EXISTS (SELECT 1 FROM program_accreditations a WHERE a.program_id=p.id AND a.campus_id=c.id AND a.notes='[ZPPSU] sample accreditation year='||y)");
    $pdo->exec("INSERT INTO audit_logs (account_id,action,entity,entity_id,details)
        SELECT {$vpaaId},'created','zppsu_sample_seed',NULL,jsonb_build_object('seed_year',y,'synthetic',TRUE)
        FROM generate_series(2000,2026) y WHERE NOT EXISTS (SELECT 1 FROM audit_logs l WHERE l.entity='zppsu_sample_seed' AND l.details->>'seed_year'=y::text)");

    $pdo->commit();
    fwrite(STDOUT, "ZPPSU sample data is ready for 2000–2026. Accounts: " . count($roles) . "; faculty: 27; KPI assignments: 27; board-exam samples: " . (27 * $boardExamOfferingCount) . "; scorecards: 27.\n");
    fwrite(STDOUT, "Use the configured sample-account password for all six accounts.\n");
    foreach ($roles as [$name, $role]) fwrite(STDOUT, "zppsu.{$role}@example.test ({$role})\n");
} catch (Throwable $error) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        try { $pdo->rollBack(); } catch (Throwable) { /* Connection may have been dropped. */ }
    }
    error_log((string) $error);
    fwrite(STDERR, "ZPPSU sample-data seeding failed. Confirm schema.sql is applied and PHP has pdo_pgsql enabled. No partial transaction was committed.\n");
    exit(1);
}
