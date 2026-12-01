<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/board_exam_directory.php';

session_start();
$user = $_SESSION['user'] ?? null;
if (!$user) {
    http_response_code(401);
    echo json_encode(['error' => 'Sign in to access this workspace.']);
    exit;
}
if (($user['role'] ?? '') !== 'vpaa' && ($user['role'] ?? '') !== 'iqa' && !in_array(($user['role'] ?? ''), ['cet_dean', 'cet_chair', 'cte_dean', 'cte_chair'], true)) {
    http_response_code(403);
    echo json_encode(['error' => 'This workspace is available to VPAA accounts.']);
    exit;
}

$section = (string) ($_GET['section'] ?? '');
$yearValue = trim((string) ($_GET['year'] ?? ''));
$selectedYear = $yearValue !== '' && ctype_digit($yearValue) && (int) $yearValue >= 1900 && (int) $yearValue <= 2200 ? (int) $yearValue : null;
$departmentFilterId = isset($_GET['department_id']) && ctype_digit((string) $_GET['department_id']) ? (int) $_GET['department_id'] : 0;
$programFilterId = isset($_GET['program_id']) && ctype_digit((string) $_GET['program_id']) ? (int) $_GET['program_id'] : 0;
$isDepartmentAccount = in_array(($user['role'] ?? ''), ['cet_dean', 'cet_chair', 'cte_dean', 'cte_chair'], true);
$isIqaAccount = ($user['role'] ?? '') === 'iqa';
$iqaSections = ['dashboard', 'faculty', 'accreditation', 'reports'];
if ($isIqaAccount && !in_array($section, $iqaSections, true)) {
    http_response_code(403);
    echo json_encode(['error' => 'IQA accounts can access university-wide faculty and accreditation records only.']);
    exit;
}
$departmentName = in_array(($user['role'] ?? ''), ['cte_dean', 'cte_chair'], true) ? 'College of Teacher Education' : 'College of Engineering and Technology';
if ($isDepartmentAccount && !in_array($section, ['board-exams', 'assignments', 'reports'], true)) {
    http_response_code(403);
    echo json_encode(['error' => 'College accounts can access board exam records only.']);
    exit;
}
$pdo = db();

function write_audit(PDO $pdo, array $user, string $action, string $entity, int $id, array $details = []): void
{
    $stmt = $pdo->prepare('INSERT INTO audit_logs (account_id, action, entity, entity_id, details) VALUES (?, ?, ?, ?, ?::jsonb)');
    $stmt->execute([$user['id'], $action, $entity, $id, json_encode($details, JSON_THROW_ON_ERROR)]);
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    respond(function () use ($pdo, $section, $isDepartmentAccount, $isIqaAccount, $departmentName, $selectedYear, $departmentFilterId, $programFilterId): array {
        $lookups = [
            'departments' => $pdo->query('SELECT id, name FROM departments ORDER BY name')->fetchAll(),
            'campuses' => $pdo->query('SELECT id, name FROM campuses ORDER BY name')->fetchAll(),
            'programs' => $pdo->query('SELECT p.id, p.name, p.board_exam, p.department_id, d.name AS department FROM programs p JOIN departments d ON d.id = p.department_id ORDER BY d.name, p.name')->fetchAll(),
        ];
        switch ($section) {
            case 'dashboard':
                if (!$isIqaAccount) return ['error' => 'Workspace section not found.'];
                return ['counts' => [
                    'faculty' => (int) $pdo->query('SELECT COUNT(*) FROM faculty')->fetchColumn(),
                    'programs' => (int) $pdo->query('SELECT COUNT(*) FROM programs')->fetchColumn(),
                    'accredited_programs' => (int) $pdo->query("SELECT COUNT(DISTINCT (program_id, campus_id)) FROM program_accreditations WHERE status = 'current'")->fetchColumn(),
                ]];
            case 'faculty':
                $facultySql = 'SELECT f.id, f.employee_no, f.full_name, f.department_id, f.program_id, f.campus_id, f.application_date, f.studying_masters::int AS studying_masters, f.studying_doctorate::int AS studying_doctorate, f.studying_post_doctorate::int AS studying_post_doctorate, d.name AS department, p.name AS program, c.name AS campus, f.appointment_type, f.academic_rank, COALESCE(string_agg(DISTINCT q.degree_name, \' · \' ORDER BY q.degree_name), \'\') AS qualifications, COALESCE(string_agg(DISTINCT q.degree_level || \' | \' || q.degree_name || \' | \' || COALESCE(q.field_of_study, \'\') || \' | \' || COALESCE(q.institution, \'\') || \' | \' || COALESCE(q.year_completed::text, \'\'), E\'\\n\' ORDER BY q.degree_level || \' | \' || q.degree_name || \' | \' || COALESCE(q.field_of_study, \'\') || \' | \' || COALESCE(q.institution, \'\') || \' | \' || COALESCE(q.year_completed::text, \'\')), \'\') AS qualification_details, COALESCE(string_agg(DISTINCT q.degree_level, \',\' ORDER BY q.degree_level), \'\') AS attainment_levels, string_agg(DISTINCT q.year_completed::text, \' · \' ORDER BY q.year_completed::text) AS qualification_years FROM faculty f JOIN departments d ON d.id=f.department_id LEFT JOIN programs p ON p.id=f.program_id LEFT JOIN campuses c ON c.id=f.campus_id LEFT JOIN faculty_qualifications q ON q.faculty_id=f.id';
                if ($selectedYear !== null) $facultySql .= ' WHERE EXTRACT(YEAR FROM f.application_date) = ' . $selectedYear;
                $items = $pdo->query($facultySql . ' GROUP BY f.id, d.name, p.name, c.name ORDER BY lower(f.full_name), f.id')->fetchAll();
                return ['items' => $items, 'lookups' => $lookups];
            case 'board-exams':
                [$scope, $params] = board_exam_directory_scope(
                    $selectedYear, $isDepartmentAccount ? $departmentName : null, $departmentFilterId, $programFilterId
                );
                $statement = $pdo->prepare(
                    'SELECT b.id,b.student_name,b.student_number,b.graduation_year,b.exam_date,b.exam_batch,b.first_time,b.percentile,p.name AS program,d.name AS department,c.name AS campus,r.title AS request_title'
                    . $scope . ' ORDER BY b.created_at DESC'
                );
                $statement->execute($params);
                $items = $statement->fetchAll();
                $rankingConditions = ["p.board_exam=TRUE", "b.result IN ('passed','failed')"];
                $rankingParams = [];
                if ($selectedYear !== null) {
                    $rankingConditions[] = '(b.graduation_year = ? OR EXTRACT(YEAR FROM b.exam_date) = ?)';
                    array_push($rankingParams, $selectedYear, $selectedYear);
                }
                if ($isDepartmentAccount) {
                    $rankingConditions[] = 'd.name = ?';
                    $rankingParams[] = $departmentName;
                }
                $rankingWhere = ' WHERE ' . implode(' AND ', $rankingConditions);
                $departmentRankings = $pdo->prepare(
                    "SELECT d.id,d.name AS label,COUNT(*) FILTER (WHERE b.result='passed')::int AS passers,COUNT(*)::int AS total_examinees,COUNT(*) FILTER (WHERE b.result='failed')::int AS failures,ROUND(100.0*COUNT(*) FILTER (WHERE b.result='passed')/NULLIF(COUNT(*),0),2) AS pass_rate,COUNT(DISTINCT p.id)::int AS program_count FROM board_exam_records b JOIN programs p ON p.id=b.program_id JOIN departments d ON d.id=p.department_id{$rankingWhere} GROUP BY d.id,d.name ORDER BY passers DESC,pass_rate DESC NULLS LAST,d.name"
                );
                $departmentRankings->execute($rankingParams);
                $programRankings = $pdo->prepare(
                    "SELECT p.id,p.name AS label,d.name AS department,COUNT(*) FILTER (WHERE b.result='passed')::int AS passers,COUNT(*)::int AS total_examinees,COUNT(*) FILTER (WHERE b.result='failed')::int AS failures,ROUND(100.0*COUNT(*) FILTER (WHERE b.result='passed')/NULLIF(COUNT(*),0),2) AS pass_rate FROM board_exam_records b JOIN programs p ON p.id=b.program_id JOIN departments d ON d.id=p.department_id{$rankingWhere} GROUP BY p.id,p.name,d.name ORDER BY passers DESC,pass_rate DESC NULLS LAST,p.name"
                );
                $programRankings->execute($rankingParams);
                $rankings = ['departments' => $departmentRankings->fetchAll(), 'programs' => $programRankings->fetchAll()];
                $requestConditions = ["status='open'"];
                if ($selectedYear !== null) $requestConditions[] = "academic_year ~ '(^|[^0-9]){$selectedYear}([^0-9]|$)'";
                if ($isDepartmentAccount) {
                    $departmentIdQuery = $pdo->prepare('SELECT id FROM departments WHERE name=?');
                    $departmentIdQuery->execute([$departmentName]);
                    $requestConditions[] = '(department_id IS NULL OR department_id = ' . (int) $departmentIdQuery->fetchColumn() . ')';
                } elseif ($departmentFilterId > 0) $requestConditions[] = '(department_id IS NULL OR department_id = ' . $departmentFilterId . ')';
                if ($programFilterId > 0) $requestConditions[] = '(program_id IS NULL OR program_id = ' . $programFilterId . ')';
                $requests = $pdo->query('SELECT id,title,academic_year,exam_name,department_id,program_id FROM kpi_requests WHERE ' . implode(' AND ', $requestConditions) . ' ORDER BY due_date NULLS LAST, created_at DESC')->fetchAll();
                $programSql = 'SELECT p.id,p.name,p.department_id,p.board_exam FROM programs p JOIN departments d ON d.id=p.department_id WHERE p.board_exam=TRUE';
                if ($isDepartmentAccount) $programSql .= ' AND d.name = ' . $pdo->quote($departmentName);
                elseif ($departmentFilterId > 0) $programSql .= ' AND d.id = ' . $departmentFilterId;
                $lookups['programs'] = $pdo->query($programSql . ' ORDER BY p.name')->fetchAll();
                return ['items' => $items, 'lookups' => $lookups, 'requests' => $requests, 'rankings' => $rankings];
            case 'accreditation':
                $accreditationSql = 'SELECT a.id,a.program_id,a.campus_id,p.department_id,a.accreditation_level,a.accrediting_body,a.status,a.valid_from,a.valid_until,a.notes,p.name AS program,d.name AS department,c.name AS campus FROM program_accreditations a JOIN programs p ON p.id=a.program_id JOIN departments d ON d.id=p.department_id JOIN campuses c ON c.id=a.campus_id';
                if ($selectedYear !== null) $accreditationSql .= ' WHERE (a.valid_from IS NULL OR a.valid_from <= make_date(' . $selectedYear . ',12,31)) AND (a.valid_until IS NULL OR a.valid_until >= make_date(' . $selectedYear . ',1,1))';
                $items = $pdo->query($accreditationSql . ' ORDER BY a.updated_at DESC')->fetchAll();
                return ['items' => $items, 'lookups' => $lookups];
            case 'assignments':
                if ($isDepartmentAccount) {
                    $departmentLiteral = $pdo->quote($departmentName);
                    $yearCondition = $selectedYear === null ? '' : " AND r.academic_year ~ '(^|[^0-9]){$selectedYear}([^0-9]|$)'";
                    $items = $pdo->query("SELECT r.id,r.title,r.instructions,r.academic_year,r.exam_name,r.due_date,r.status,a.display_name AS created_by,rd.name AS department,rp.name AS program,COUNT(b.id) FILTER (WHERE d.name={$departmentLiteral})::int AS records_entered FROM kpi_requests r JOIN accounts a ON a.id=r.created_by LEFT JOIN departments rd ON rd.id=r.department_id LEFT JOIN programs rp ON rp.id=r.program_id LEFT JOIN board_exam_records b ON b.request_id=r.id LEFT JOIN programs p ON p.id=b.program_id LEFT JOIN departments d ON d.id=p.department_id WHERE (r.department_id IS NULL OR rd.name={$departmentLiteral}){$yearCondition} GROUP BY r.id,a.display_name,rd.name,rp.name ORDER BY r.created_at DESC")->fetchAll();
                } else {
                    $yearCondition = $selectedYear === null ? '' : " WHERE r.academic_year ~ '(^|[^0-9]){$selectedYear}([^0-9]|$)'";
                    $items = $pdo->query('SELECT r.id,r.title,r.instructions,r.academic_year,r.exam_name,r.due_date,r.status,a.display_name AS created_by,rd.name AS department,rp.name AS program,COUNT(b.id)::int AS records_entered FROM kpi_requests r JOIN accounts a ON a.id=r.created_by LEFT JOIN departments rd ON rd.id=r.department_id LEFT JOIN programs rp ON rp.id=r.program_id LEFT JOIN board_exam_records b ON b.request_id=r.id' . $yearCondition . ' GROUP BY r.id,a.display_name,rd.name,rp.name ORDER BY r.created_at DESC')->fetchAll();
                }
                return ['items' => $items, 'lookups' => $lookups];
            case 'users':
                $yearCondition = $selectedYear === null ? '' : ' WHERE EXTRACT(YEAR FROM created_at) = ' . $selectedYear;
                $items = $pdo->query('SELECT id,display_name,email,role,active,created_at FROM accounts' . $yearCondition . ' ORDER BY display_name')->fetchAll();
                return ['items' => $items, 'roles' => ['vpaa','iqa','cet_dean','cet_chair','cte_dean','cte_chair']];
            case 'audit':
                $yearCondition = $selectedYear === null ? '' : ' WHERE EXTRACT(YEAR FROM l.created_at) = ' . $selectedYear;
                $items = $pdo->query('SELECT l.id,l.action,l.entity,l.entity_id,l.details,l.created_at,a.display_name,a.email FROM audit_logs l LEFT JOIN accounts a ON a.id=l.account_id' . $yearCondition . ' ORDER BY l.created_at DESC LIMIT 200')->fetchAll();
                return ['items' => $items];
            case 'reports':
                if ($isIqaAccount) {
                    $yearCondition = $selectedYear === null ? '' : ' AND (a.valid_from IS NULL OR a.valid_from <= make_date(' . $selectedYear . ',12,31)) AND (a.valid_until IS NULL OR a.valid_until >= make_date(' . $selectedYear . ',1,1))';
                    $items = $pdo->query('SELECT CONCAT(p.id,\':\',c.id,\':\',COALESCE(a.id,0)) AS id,p.name AS program,c.name AS campus,a.accreditation_level,a.status,a.accrediting_body,a.valid_until FROM program_campuses pc JOIN programs p ON p.id=pc.program_id JOIN campuses c ON c.id=pc.campus_id LEFT JOIN program_accreditations a ON a.program_id=pc.program_id AND a.campus_id=pc.campus_id' . $yearCondition . ' ORDER BY c.name,p.name')->fetchAll();
                    return ['items' => $items];
                }
                $reportSql = "SELECT CONCAT(p.id,':',c.id) AS id,p.name AS program,c.name AS campus,COUNT(b.id)::int AS total_examinees,COUNT(*) FILTER (WHERE b.result='passed')::int AS passed,COUNT(*) FILTER (WHERE b.result='failed')::int AS failed,CASE WHEN COUNT(*) FILTER (WHERE b.result IN ('passed','failed'))=0 THEN NULL ELSE ROUND(100.0*COUNT(*) FILTER (WHERE b.result='passed')/COUNT(*) FILTER (WHERE b.result IN ('passed','failed')),1) END AS passing_rate FROM programs p JOIN departments d ON d.id=p.department_id JOIN program_campuses pc ON pc.program_id=p.id JOIN campuses c ON c.id=pc.campus_id LEFT JOIN board_exam_records b ON b.program_id=p.id AND b.campus_id=c.id";
                if ($selectedYear !== null) $reportSql .= ' AND b.graduation_year = ' . $selectedYear;
                $reportSql .= ' WHERE p.board_exam=TRUE';
                if ($isDepartmentAccount) $reportSql .= ' AND d.name = ' . $pdo->quote($departmentName);
                $items = $pdo->query($reportSql . ' GROUP BY p.id,c.id ORDER BY p.name,c.name')->fetchAll();
                return ['items' => $items];
            case 'ai-support':
                $facultyCount = (int) $pdo->query('SELECT COUNT(*) FROM faculty')->fetchColumn();
                $qualificationYearCondition = $selectedYear === null ? '' : ' AND q.year_completed=' . $selectedYear;
                $unqualifiedSql = $selectedYear === null
                    ? "SELECT COUNT(*) FROM faculty f WHERE NOT EXISTS (SELECT 1 FROM faculty_qualifications q WHERE q.faculty_id=f.id)"
                    : 'SELECT COUNT(*) FROM faculty f WHERE NOT EXISTS (SELECT 1 FROM faculty_qualifications q WHERE q.faculty_id=f.id' . $qualificationYearCondition . ')';
                $unqualified = (int) $pdo->query($unqualifiedSql)->fetchColumn();
                $requestYearCondition = $selectedYear === null ? '' : " AND academic_year ~ '(^|[^0-9]){$selectedYear}([^0-9]|$)'";
                $openRequests = (int) $pdo->query("SELECT COUNT(*) FROM kpi_requests WHERE status='open'{$requestYearCondition}")->fetchColumn();
                if ($selectedYear === null) {
                    $missingAccreditationSql = "SELECT COUNT(*) FROM program_campuses pc JOIN programs p ON p.id=pc.program_id WHERE NOT EXISTS (SELECT 1 FROM program_accreditations a WHERE a.program_id=pc.program_id AND a.campus_id=pc.campus_id AND a.status='current')";
                } else {
                    $missingAccreditationSql = 'SELECT COUNT(*) FROM program_campuses pc JOIN programs p ON p.id=pc.program_id WHERE NOT EXISTS (SELECT 1 FROM program_accreditations a WHERE a.program_id=pc.program_id AND a.campus_id=pc.campus_id AND a.status<>\'planned\' AND (a.valid_from IS NULL OR a.valid_from<=make_date(' . $selectedYear . ',12,31)) AND (a.valid_until IS NULL OR a.valid_until>=make_date(' . $selectedYear . ',1,1)))';
                }
                $missingAccreditation = (int) $pdo->query($missingAccreditationSql)->fetchColumn();
                return ['drafts' => [
                    ['title' => 'Faculty qualification coverage', 'finding' => $facultyCount === 0 ? 'No faculty profiles are recorded yet.' : ($selectedYear === null ? "{$unqualified} of {$facultyCount} faculty profiles have no qualification record." : "{$unqualified} of {$facultyCount} faculty profiles have no qualification completed in {$selectedYear}."), 'action' => 'Review faculty qualification records before using this measure in planning.'],
                    ['title' => 'KPI submission follow-up', 'finding' => "{$openRequests} KPI requests are currently open.", 'action' => 'Review requests and contact units with missing board exam submissions.'],
                    ['title' => 'Accreditation coverage', 'finding' => "{$missingAccreditation} offered program and campus combinations have no current accreditation record.", 'action' => 'Confirm the IQA record and evidence for each listed program before reporting.'],
                ], 'notice' => 'These are rule-based draft observations from current records, not AI-generated recommendations. A VPAA reviewer must verify the source data and wording before acting.' ];
            default:
                http_response_code(404);
                return ['error' => 'Workspace section not found.'];
        }
    });
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: GET, POST');
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed.']);
    exit;
}

if ($section === 'accreditation' && !$isIqaAccount) {
    http_response_code(403);
    echo json_encode(['error' => 'Only IQA accounts can add accreditation records.']);
    exit;
}
if ($section === 'faculty' && !$isIqaAccount) {
    http_response_code(403);
    echo json_encode(['error' => 'Only IQA accounts can add or update faculty records.']);
    exit;
}
if ($section === 'board-exams' && !$isDepartmentAccount) {
    http_response_code(403);
    echo json_encode(['error' => 'Only CET and CTE accounts can enter board exam outcomes. VPAA accounts must request records from the responsible department.']);
    exit;
}
if ($section === 'assignments' && ($user['role'] ?? '') !== 'vpaa') {
    http_response_code(403);
    echo json_encode(['error' => 'Only VPAA accounts can send board exam record requests.']);
    exit;
}

$input = json_input();
try {
    $pdo->beginTransaction();
    $id = 0;
    switch ($section) {
        case 'faculty':
            $name = trim((string) ($input['full_name'] ?? ''));
            $departmentId = (int) ($input['department_id'] ?? 0);
            $appointment = (string) ($input['appointment_type'] ?? '');
            if ($name === '' || !$departmentId || !in_array($appointment, ['regular','visiting'], true)) throw new InvalidArgumentException('Name, department, and appointment type are required.');
            $programId = ($input['program_id'] ?? '') !== '' ? (int) $input['program_id'] : null;
            $campusId = ($input['campus_id'] ?? '') !== '' ? (int) $input['campus_id'] : null;
            $recordId = !empty($input['id']) ? (int) $input['id'] : 0;
            $employeeNo = trim((string) ($input['employee_no'] ?? '')) ?: null;
            $academicRank = trim((string) ($input['academic_rank'] ?? '')) ?: null;
            $applicationDate = trim((string) ($input['application_date'] ?? '')) ?: null;
            if (!in_array($appointment, ['regular','visiting'], true)) throw new InvalidArgumentException('Choose Regular or VL employment status.');
            $sameProgram = false;
            if ($recordId > 0) {
                $currentProgram = $pdo->prepare('SELECT program_id FROM faculty WHERE id = ?');
                $currentProgram->execute([$recordId]);
                $currentProgramId = $currentProgram->fetchColumn();
                if ($currentProgramId === false) throw new InvalidArgumentException('Faculty record was not found.');
                $sameProgram = $programId !== null && (int) $currentProgramId === $programId;
            }
            if ($programId !== null) {
                $programCheck = $pdo->prepare('SELECT 1 FROM programs WHERE id = ? AND department_id = ?');
                $programCheck->execute([$programId, $departmentId]);
                if (!$programCheck->fetchColumn()) throw new InvalidArgumentException('Choose a program offered by the selected department.');
                if (!$sameProgram) {
                    $programLock = $pdo->prepare('SELECT pg_advisory_xact_lock(hashtextextended(CAST(? AS TEXT), 0))');
                    $programLock->execute(['faculty_program_' . $programId]);
                    $capacityCheck = $pdo->prepare('SELECT COUNT(*) FROM faculty WHERE program_id = ? AND id <> ?');
                    $capacityCheck->execute([$programId, $recordId]);
                    if ((int) $capacityCheck->fetchColumn() >= 10) throw new InvalidArgumentException('A program can have at most 10 faculty records.');
                }
            }
            if (!empty($input['id'])) {
                $id = $recordId;
                $exists = $pdo->prepare('SELECT 1 FROM faculty WHERE id=?');
                $exists->execute([$id]);
                if (!$exists->fetchColumn()) throw new InvalidArgumentException('Faculty record was not found.');
                $stmt = $pdo->prepare('UPDATE faculty SET employee_no=?, full_name=?, department_id=?, program_id=?, campus_id=?, appointment_type=?, academic_rank=?, application_date=NULLIF(?,\'\')::date WHERE id=?');
                $stmt->execute([$employeeNo, $name, $departmentId, $programId, $campusId, $appointment, $academicRank, $applicationDate ?? '', $id]);
                $pdo->prepare('DELETE FROM faculty_qualifications WHERE faculty_id=?')->execute([$id]);
                $action = 'updated';
            } else {
                $stmt = $pdo->prepare('INSERT INTO faculty (employee_no,full_name,department_id,program_id,campus_id,appointment_type,academic_rank,application_date) VALUES (?,?,?,?,?,?,?,NULLIF(?,\'\')::date) RETURNING id');
                $stmt->execute([$employeeNo, $name, $departmentId, $programId, $campusId, $appointment, $academicRank, $applicationDate ?? '']);
                $id = (int) $stmt->fetchColumn();
                $action = 'created';
            }
            $studyStatuses = [];
            foreach (['studying_masters', 'studying_doctorate', 'studying_post_doctorate'] as $field) {
                if (array_key_exists($field, $input) && !is_bool($input[$field])) {
                    throw new InvalidArgumentException('Choose which graduate studies are in progress.');
                }
                $studyStatuses[] = isset($input[$field]) ? ($input[$field] ? 'true' : 'false') : null;
            }
            $studyUpdate = $pdo->prepare(
                'UPDATE faculty SET studying_masters = COALESCE(CAST(? AS boolean), studying_masters),
                     studying_doctorate = COALESCE(CAST(? AS boolean), studying_doctorate),
                     studying_post_doctorate = COALESCE(CAST(? AS boolean), studying_post_doctorate)
                 WHERE id = ?'
            );
            $studyUpdate->execute([...$studyStatuses, $id]);
            if (trim((string) ($input['degree_name'] ?? '')) !== '') {
                $q = $pdo->prepare('INSERT INTO faculty_qualifications (faculty_id,degree_level,degree_name,field_of_study,institution,year_completed) VALUES (?,?,?,?,?,NULLIF(?,\'\')::smallint)');
                $q->execute([$id, $input['degree_level'] ?? 'masters', trim((string) $input['degree_name']), trim((string) ($input['field_of_study'] ?? '')) ?: null, trim((string) ($input['institution'] ?? '')) ?: null, (string) ($input['year_completed'] ?? '')]);
            }
            $levelAliases = ['bachelors' => 'bachelors', 'bachelor' => 'bachelors', 'masters' => 'masters', 'masteral' => 'masters', 'doctorate' => 'doctorate', 'doctoral' => 'doctorate', 'post_doctorate' => 'post_doctorate', 'post doctorate' => 'post_doctorate', 'other' => 'other'];
            $qualificationInsert = $pdo->prepare('INSERT INTO faculty_qualifications (faculty_id,degree_level,degree_name,field_of_study,institution,year_completed) VALUES (?,?,?,?,?,NULLIF(?,\'\')::smallint)');
            foreach (preg_split('/\\r?\\n/', (string) ($input['additional_qualifications'] ?? '')) as $line) {
                if (trim($line) === '') continue;
                $parts = array_map('trim', explode('|', $line));
                $levelKey = strtolower($parts[0] ?? '');
                $degreeName = $parts[1] ?? '';
                if (!isset($levelAliases[$levelKey]) || $degreeName === '') throw new InvalidArgumentException('Additional qualifications must use: degree level | degree name | field | institution | year.');
                $year = $parts[4] ?? '';
                if ($year !== '' && (!ctype_digit($year) || (int) $year < 1900 || (int) $year > 2200)) throw new InvalidArgumentException('Qualification year must be between 1900 and 2200.');
                $qualificationInsert->execute([$id, $levelAliases[$levelKey], $degreeName, ($parts[2] ?? '') ?: null, ($parts[3] ?? '') ?: null, $year]);
            }
            write_audit($pdo,$user,$action,'faculty',$id,['full_name'=>$name]);
            break;
        case 'board-exams':
            $name = trim((string) ($input['student_name'] ?? ''));
            $percentileInput = trim((string) ($input['percentile'] ?? ''));
            if ($name === '' || empty($input['request_id']) || empty($input['program_id']) || empty($input['campus_id']) || $percentileInput === '' || !is_numeric($percentileInput) || (float)$percentileInput < 0 || (float)$percentileInput > 100) throw new InvalidArgumentException('Request, program, campus, student name, and a percentile from 0 to 100 are required.');
            $batch = $input['exam_batch'] ?? null;
            if (!in_array($batch, [1, 2, '1', '2'], true)) throw new InvalidArgumentException('Choose Batch 1 or Batch 2.');
            $recordYear = trim((string)($input['graduation_year'] ?? ''));
            if (!ctype_digit($recordYear) || (int)$recordYear < 2000 || (int)$recordYear > (int)date('Y')) throw new InvalidArgumentException('Choose the year specified by the record request.');
            $requestCheck = $pdo->prepare('SELECT r.status,r.department_id,r.program_id,r.academic_year,p.department_id AS record_department_id FROM kpi_requests r JOIN programs p ON p.id=? WHERE r.id=? AND p.board_exam=TRUE');
            $requestCheck->execute([(int) $input['program_id'], (int) $input['request_id']]);
            $request = $requestCheck->fetch();
            $departmentIdCheck = $pdo->prepare('SELECT id FROM departments WHERE name=?');
            $departmentIdCheck->execute([$departmentName]);
            $departmentId = (int) $departmentIdCheck->fetchColumn();
            if (!$request || $request['status'] !== 'open') throw new InvalidArgumentException('Choose an open board exam record request.');
            if ((int) $request['record_department_id'] !== $departmentId) throw new InvalidArgumentException('Choose a board exam program under your college.');
            if ($request['department_id'] !== null && (int) $request['department_id'] !== $departmentId) throw new InvalidArgumentException('This record request belongs to another department.');
            if ($request['program_id'] !== null && (int) $request['program_id'] !== (int) $input['program_id']) throw new InvalidArgumentException('Choose the program specified by this record request.');
            if (preg_match('/\b\d{4}\b/', (string)$request['academic_year'], $requestedYear) && $recordYear !== $requestedYear[0]) throw new InvalidArgumentException('Enter student outcomes for the year specified by this record request.');
            $stmt = $pdo->prepare('INSERT INTO board_exam_records (request_id,program_id,campus_id,student_number,student_name,graduation_year,exam_date,exam_batch,first_time,result,percentile,entered_by) VALUES (?,?,?,?,?,NULLIF(?,\'\')::smallint,NULLIF(?,\'\')::date,?, ?,\'passed\',?,?) RETURNING id');
            $stmt->execute([(int)$input['request_id'],(int)$input['program_id'],(int)$input['campus_id'],trim((string)($input['student_number']??''))?:null,$name,(string)($input['graduation_year']??''),(string)($input['exam_date']??''),(int)$batch,filter_var($input['first_time']??true,FILTER_VALIDATE_BOOL),(float)$percentileInput,(int)$user['id']]);
            $id=(int)$stmt->fetchColumn();
            write_audit($pdo,$user,'created','board_exam_record',$id,['student_name'=>$name]);
            break;
        case 'accreditation':
            if (empty($input['program_id']) || empty($input['campus_id']) || trim((string)($input['accreditation_level']??''))==='') throw new InvalidArgumentException('Program, campus, and accreditation level are required.');
            if (!in_array($input['status']??'current',['current','candidate','expired','planned'],true)) throw new InvalidArgumentException('Choose a valid accreditation status.');
            $stmt=$pdo->prepare('INSERT INTO program_accreditations (program_id,campus_id,accreditation_level,accrediting_body,status,valid_from,valid_until,evidence_url,notes,updated_by) VALUES (?,?,?,?,?,NULLIF(?,\'\')::date,NULLIF(?,\'\')::date,NULLIF(?,\'\'),NULLIF(?,\'\'),?) RETURNING id');
            $stmt->execute([(int)$input['program_id'],(int)$input['campus_id'],trim($input['accreditation_level']),trim((string)($input['accrediting_body']??''))?:null,$input['status'],(string)($input['valid_from']??''),(string)($input['valid_until']??''),trim((string)($input['evidence_url']??'')),trim((string)($input['notes']??'')),(int)$user['id']]);
            $id=(int)$stmt->fetchColumn();
            write_audit($pdo,$user,'created','program_accreditation',$id,['level'=>$input['accreditation_level']]);
            break;
        case 'assignments':
            $title=trim((string)($input['title']??'')); $year=trim((string)($input['academic_year']??'')); $exam=trim((string)($input['exam_name']??''));
            $departmentId=(int)($input['department_id']??0); $programId=(int)($input['program_id']??0);
            if ($title===''||$year===''||$exam===''||!$departmentId||!$programId) throw new InvalidArgumentException('Department, program, year, request title, and board exam are required.');
            if (!ctype_digit($year) || (int)$year < 2000 || (int)$year > (int)date('Y')) throw new InvalidArgumentException('Choose a valid year.');
            $scopeCheck=$pdo->prepare("SELECT 1 FROM programs p JOIN departments d ON d.id=p.department_id WHERE p.id=? AND p.department_id=? AND p.board_exam=TRUE AND d.name IN ('College of Engineering and Technology','College of Teacher Education')");
            $scopeCheck->execute([$programId,$departmentId]);
            if (!$scopeCheck->fetchColumn()) throw new InvalidArgumentException('Choose a board exam program under CET or CTE.');
            $stmt=$pdo->prepare('INSERT INTO kpi_requests (title,instructions,department_id,program_id,academic_year,exam_name,due_date,status,created_by) VALUES (?,?,?,?,?,?,NULLIF(?,\'\')::date,\'open\',?) RETURNING id');
            $stmt->execute([$title,trim((string)($input['instructions']??''))?:null,$departmentId,$programId,$year,$exam,(string)($input['due_date']??''),(int)$user['id']]);
            $id=(int)$stmt->fetchColumn();
            write_audit($pdo,$user,'created','kpi_request',$id,['title'=>$title]);
            break;
        case 'users':
            $name=trim((string)($input['display_name']??'')); $email=trim((string)($input['email']??'')); $password=(string)($input['password']??''); $role=(string)($input['role']??'');
            if ($name===''||!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($password)<8||!in_array($role,['vpaa','iqa','cet_dean','cet_chair','cte_dean','cte_chair'],true)) throw new InvalidArgumentException('Provide a name, valid email, password of at least 8 characters, and valid role.');
            $stmt=$pdo->prepare('INSERT INTO accounts (display_name,email,password_hash,role) VALUES (?,?,?,?) RETURNING id');
            $stmt->execute([$name,$email,password_hash($password,PASSWORD_DEFAULT),$role]);
            $id=(int)$stmt->fetchColumn();
            write_audit($pdo,$user,'created','account',$id,['email'=>$email,'role'=>$role]);
            break;
        default:
            throw new InvalidArgumentException('This section does not accept new records.');
    }
    $pdo->commit();
    http_response_code(201);
    echo json_encode(['ok'=>true,'id'=>$id]);
} catch (InvalidArgumentException $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    http_response_code(422);
    echo json_encode(['error'=>$error->getMessage()]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log((string)$error);
    http_response_code(500);
    echo json_encode(['error'=>'Could not save this record. Check that the supplied options are valid.']);
}
