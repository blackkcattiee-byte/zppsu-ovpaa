<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/board_exam_directory.php';
require_once dirname($bootstrap) . '/board_exam_review.php';
require_once dirname($bootstrap) . '/board_exam_student_details.php';
require_once dirname($bootstrap) . '/decision_support.php';

session_start();
$user = portal_session_user();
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
$recordId = isset($_GET['record_id']) && ctype_digit((string) $_GET['record_id']) ? (int) $_GET['record_id'] : 0;
$attachmentId = isset($_GET['attachment_id']) && ctype_digit((string) $_GET['attachment_id']) ? (int) $_GET['attachment_id'] : 0;
$facultyPhotoId = isset($_GET['photo_id']) && ctype_digit((string) $_GET['photo_id']) ? (int) $_GET['photo_id'] : 0;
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

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET' && $section === 'board-exams' && $attachmentId > 0) {
    $sql = "SELECT encode(e.file_data, 'base64') AS file_base64,e.file_name,e.mime_type,d.name AS department
            FROM board_exam_evidence e
            JOIN board_exam_records b ON b.id=e.record_id
            JOIN programs p ON p.id=b.program_id
            JOIN departments d ON d.id=p.department_id
            WHERE e.id=? AND d.name IN ('College of Engineering and Technology','College of Teacher Education')";
    $params = [$attachmentId];
    if ($isDepartmentAccount) {
        $sql .= ' AND d.name=?';
        $params[] = $departmentName;
    } else {
        $sql .= " AND b.review_status <> 'draft'";
    }
    $file = $pdo->prepare($sql);
    $file->execute($params);
    $attachment = $file->fetch();
    if (!$attachment || !is_string($attachment['file_base64'])) {
        http_response_code(404);
        echo json_encode(['error' => 'Evidence file was not found.']);
        exit;
    }
    $bytes = base64_decode($attachment['file_base64'], true);
    if ($bytes === false) {
        http_response_code(500);
        echo json_encode(['error' => 'Evidence file could not be read.']);
        exit;
    }
    header('Content-Type: ' . $attachment['mime_type']);
    header("Content-Disposition: attachment; filename*=UTF-8''" . rawurlencode($attachment['file_name']));
    header('X-Content-Type-Options: nosniff');
    echo $bytes;
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET' && $section === 'faculty' && $facultyPhotoId > 0) {
    $photoQuery = $pdo->prepare("SELECT encode(photo_data, 'base64') AS photo_base64, photo_mime FROM faculty WHERE id=? AND photo_data IS NOT NULL");
    $photoQuery->execute([$facultyPhotoId]);
    $photo = $photoQuery->fetch();
    $photoBytes = $photo ? base64_decode((string) $photo['photo_base64'], true) : false;
    if (!$photo || $photoBytes === false) {
        http_response_code(404);
        echo json_encode(['error' => 'Faculty photo was not found.']);
        exit;
    }
    header('Content-Type: ' . $photo['photo_mime']);
    header('Cache-Control: private, max-age=300');
    header('X-Content-Type-Options: nosniff');
    echo $photoBytes;
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    respond(function () use ($pdo, $section, $isDepartmentAccount, $isIqaAccount, $departmentName, $selectedYear, $departmentFilterId, $programFilterId, $recordId): array {
        if ($section === 'ai-support') {
            $drafts = decision_support_drafts($pdo, $selectedYear);
            return [
                'drafts' => $drafts,
                'recommendations' => array_values(decision_support_recommendations($drafts)),
                'notice' => 'Verify these rule-based observations against the source records before acting.',
                'ai_available' => decision_support_ai_available(),
            ];
        }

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
                $facultySql = 'SELECT f.id, f.employee_no, f.full_name, f.department_id, f.program_id, f.campus_id, f.application_date, f.studying_masters::int AS studying_masters, f.studying_doctorate::int AS studying_doctorate, f.studying_post_doctorate::int AS studying_post_doctorate, d.name AS department, p.name AS program, c.name AS campus, f.appointment_type, f.academic_rank, COALESCE(string_agg(DISTINCT q.degree_name, \' · \' ORDER BY q.degree_name), \'\') AS qualifications, COALESCE(string_agg(DISTINCT q.degree_level || \' | \' || q.degree_name || \' | \' || COALESCE(q.field_of_study, \'\') || \' | \' || COALESCE(q.institution, \'\') || \' | \' || COALESCE(q.graduation_date::text, q.year_completed::text, \'\'), E\'\\n\' ORDER BY q.degree_level || \' | \' || q.degree_name || \' | \' || COALESCE(q.field_of_study, \'\') || \' | \' || COALESCE(q.institution, \'\') || \' | \' || COALESCE(q.graduation_date::text, q.year_completed::text, \'\')), \'\') AS qualification_details, COALESCE(string_agg(DISTINCT q.degree_level, \',\' ORDER BY q.degree_level), \'\') AS attainment_levels, string_agg(DISTINCT q.year_completed::text, \' · \' ORDER BY q.year_completed::text) AS qualification_years, (SELECT qh.degree_level || \' | \' || qh.degree_name || \' | \' || COALESCE(qh.institution, \'\') || \' | \' || COALESCE(qh.graduation_date::text, qh.year_completed::text, \'\') FROM faculty_qualifications qh WHERE qh.faculty_id=f.id ORDER BY CASE qh.degree_level WHEN \'post_doctorate\' THEN 4 WHEN \'doctorate\' THEN 3 WHEN \'masters\' THEN 2 WHEN \'bachelors\' THEN 1 ELSE 0 END DESC, qh.graduation_date DESC NULLS LAST, qh.year_completed DESC NULLS LAST, qh.id DESC LIMIT 1) AS highest_education_detail FROM faculty f JOIN departments d ON d.id=f.department_id LEFT JOIN programs p ON p.id=f.program_id LEFT JOIN campuses c ON c.id=f.campus_id LEFT JOIN faculty_qualifications q ON q.faculty_id=f.id';
                if ($selectedYear !== null) $facultySql .= ' WHERE EXTRACT(YEAR FROM f.application_date) = ' . $selectedYear;
                $items = $pdo->query($facultySql . ' GROUP BY f.id, d.name, p.name, c.name ORDER BY lower(f.full_name), f.id')->fetchAll();
                return ['items' => $items, 'lookups' => $lookups];
            case 'board-exams':
                if ($recordId > 0) {
                    $detailSql = "SELECT b.id,b.student_name,b.student_number,b.student_email,b.enrollment_year,b.graduation_year,b.exam_date,b.exam_batch,b.first_time,b.attempt_count,b.percentile,b.result,b.review_status,
                                         b.program_id,b.campus_id,p.name AS program,d.name AS department,c.name AS campus,r.title AS request_title,
                                         encode(b.student_photo_data,'base64') AS student_photo_base64,b.student_photo_mime,b.student_photo_name
                                  FROM board_exam_records b
                                  JOIN programs p ON p.id=b.program_id
                                  JOIN departments d ON d.id=p.department_id
                                  JOIN campuses c ON c.id=b.campus_id
                                  JOIN kpi_requests r ON r.id=b.request_id
                                  WHERE b.id=? AND d.name IN ('College of Engineering and Technology','College of Teacher Education')";
                    $detailParams = [$recordId];
                    if ($isDepartmentAccount) {
                        $detailSql .= ' AND d.name=?';
                        $detailParams[] = $departmentName;
                    } else {
                        $detailSql .= " AND b.review_status <> 'draft'";
                    }
                    $detailStatement = $pdo->prepare($detailSql);
                    $detailStatement->execute($detailParams);
                    $detail = $detailStatement->fetch();
                    if (!$detail) {
                        http_response_code(404);
                        return ['error' => 'Student outcome was not found.'];
                    }
                    $evidenceStatement = $pdo->prepare('SELECT e.id,e.title,e.source_url,e.file_name,e.mime_type,e.uploaded_by,e.created_at,a.display_name AS uploaded_by_name FROM board_exam_evidence e JOIN accounts a ON a.id=e.uploaded_by WHERE e.record_id=? ORDER BY e.created_at DESC,e.id DESC');
                    $evidenceStatement->execute([$recordId]);
                    return ['record' => $detail, 'evidence' => $evidenceStatement->fetchAll()];
                }
                [$scope, $params] = board_exam_directory_scope(
                    $selectedYear, $isDepartmentAccount ? $departmentName : null, $departmentFilterId, $programFilterId,
                    passingOnly: false, publishedOnly: false
                );
                $scope .= $isDepartmentAccount ? " AND (b.result = 'passed' OR b.review_status IN ('draft', 'pending', 'returned'))"
                    : " AND b.review_status <> 'draft' AND (b.result = 'passed' OR b.review_status IN ('pending', 'returned'))";
                $items = board_exam_workspace_records($pdo, $scope, $params);
                $rankingConditions = ["d.name IN ('College of Engineering and Technology', 'College of Teacher Education')", "p.board_exam=TRUE", "b.result IN ('passed','failed')", "b.review_status IN ('legacy', 'approved')"];
                $rankingParams = [];
                if ($selectedYear !== null) {
                    $rankingConditions[] = '(' . BOARD_EXAM_REPORTING_YEAR_SQL . ' = ? OR EXTRACT(YEAR FROM b.exam_date) = ?)';
                    array_push($rankingParams, $selectedYear, $selectedYear);
                }
                if ($isDepartmentAccount) {
                    $rankingConditions[] = 'd.name = ?';
                    $rankingParams[] = $departmentName;
                }
                $rankingWhere = ' WHERE ' . implode(' AND ', $rankingConditions);
                $rankingFrom = ' FROM board_exam_records b JOIN programs p ON p.id=b.program_id JOIN departments d ON d.id=p.department_id JOIN kpi_requests r ON r.id=b.request_id';
                $departmentRankings = $pdo->prepare(
                    "SELECT d.id,d.name AS label,COUNT(*) FILTER (WHERE b.result='passed')::int AS passers,COUNT(*)::int AS total_examinees,COUNT(*) FILTER (WHERE b.result='failed')::int AS failures,ROUND(100.0*COUNT(*) FILTER (WHERE b.result='passed')/NULLIF(COUNT(*),0),2) AS pass_rate,COUNT(DISTINCT p.id)::int AS program_count{$rankingFrom}{$rankingWhere} GROUP BY d.id,d.name ORDER BY passers DESC,pass_rate DESC NULLS LAST,d.name"
                );
                $departmentRankings->execute($rankingParams);
                $programRankings = $pdo->prepare(
                    "SELECT p.id,p.name AS label,d.name AS department,COUNT(*) FILTER (WHERE b.result='passed')::int AS passers,COUNT(*)::int AS total_examinees,COUNT(*) FILTER (WHERE b.result='failed')::int AS failures,ROUND(100.0*COUNT(*) FILTER (WHERE b.result='passed')/NULLIF(COUNT(*),0),2) AS pass_rate{$rankingFrom}{$rankingWhere} GROUP BY p.id,p.name,d.name ORDER BY passers DESC,pass_rate DESC NULLS LAST,p.name"
                );
                $programRankings->execute($rankingParams);
                $rankings = ['departments' => $departmentRankings->fetchAll(), 'programs' => $programRankings->fetchAll()];
                $requestConditions = [
                    "r.status='open'", BOARD_EXAM_REQUEST_PROGRAM_SCOPE_SQL,
                ];
                if ($selectedYear !== null) $requestConditions[] = "r.academic_year ~ '(^|[^0-9]){$selectedYear}([^0-9]|$)'";
                if ($isDepartmentAccount) {
                    $requestConditions[] = 'recipient.name = ' . $pdo->quote($departmentName);
                } elseif ($departmentFilterId > 0) $requestConditions[] = 'recipient.id = ' . $departmentFilterId;
                if ($programFilterId > 0) {
                    $requestConditions[] = '(r.program_id IS NULL OR r.program_id = ' . $programFilterId . ')';
                    $requestConditions[] = '(recipient.id = (SELECT department_id FROM programs WHERE id = ' . $programFilterId . '))';
                }
                $requests = $pdo->query('SELECT DISTINCT r.id,r.title,r.academic_year,r.exam_name,r.department_id,r.program_id,r.due_date,r.created_at
                    FROM kpi_requests r' . BOARD_EXAM_REQUEST_RECIPIENTS_SQL . ' WHERE ' . implode(' AND ', $requestConditions)
                    . ' ORDER BY r.due_date NULLS LAST, r.created_at DESC, r.id DESC')->fetchAll();
                $programSql = "SELECT p.id,p.name,p.department_id,p.board_exam,d.name AS department FROM programs p JOIN departments d ON d.id=p.department_id WHERE p.board_exam=TRUE AND d.name IN ('College of Engineering and Technology', 'College of Teacher Education')";
                if ($isDepartmentAccount) $programSql .= ' AND d.name = ' . $pdo->quote($departmentName);
                elseif ($departmentFilterId > 0) $programSql .= ' AND d.id = ' . $departmentFilterId;
                $lookups['programs'] = $pdo->query($programSql . ' ORDER BY p.name')->fetchAll();
                $lookups['program_campuses'] = $pdo->query('SELECT program_id, campus_id FROM program_campuses')->fetchAll();
                return ['items' => $items, 'lookups' => $lookups, 'requests' => $requests, 'rankings' => $rankings, 'review_enabled' => true];
            case 'accreditation':
                $accreditationSql = 'SELECT a.id,a.program_id,a.campus_id,p.department_id,a.accreditation_level,a.accrediting_body,a.status,a.valid_from,a.valid_until,a.notes,p.name AS program,d.name AS department,c.name AS campus FROM program_accreditations a JOIN programs p ON p.id=a.program_id JOIN departments d ON d.id=p.department_id JOIN campuses c ON c.id=a.campus_id';
                if ($selectedYear !== null) $accreditationSql .= ' WHERE (a.valid_from IS NULL OR a.valid_from <= make_date(' . $selectedYear . ',12,31)) AND (a.valid_until IS NULL OR a.valid_until >= make_date(' . $selectedYear . ',1,1))';
                $items = $pdo->query($accreditationSql . ' ORDER BY a.updated_at DESC')->fetchAll();
                return ['items' => $items, 'lookups' => $lookups];
            case 'assignments':
                $requestId = null;
                if (isset($_GET['request_id'])) {
                    $requestId = board_exam_positive_integer($_GET['request_id']);
                    if (!$requestId) {
                        http_response_code(400);
                        return ['error' => 'Choose a valid board exam request.'];
                    }
                }
                $conditions = [BOARD_EXAM_REQUEST_PROGRAM_SCOPE_SQL];
                $params = [];
                if ($isDepartmentAccount) {
                    $conditions[] = 'recipient.name = ?';
                    $params[] = $departmentName;
                }
                if ($requestId !== null && isset($_GET['department_id'])) {
                    if ($departmentFilterId === 0) {
                        http_response_code(400);
                        return ['error' => 'Choose a valid department.'];
                    }
                    $conditions[] = 'recipient.id = ?';
                    $params[] = $departmentFilterId;
                }
                if ($selectedYear !== null) {
                    $conditions[] = 'r.academic_year ~ ?';
                    $params[] = "(^|[^0-9]){$selectedYear}([^0-9]|$)";
                }
                if ($requestId !== null) {
                    $conditions[] = 'r.id = ?';
                    $params[] = $requestId;
                }
                $receivers = BOARD_EXAM_REQUEST_RECIPIENTS_SQL;
                $recordVisibility = $isDepartmentAccount ? '' : "AND b.review_status <> 'draft'";
                $where = implode(' AND ', $conditions);
                $statement = $pdo->prepare("SELECT r.id, r.title, r.instructions, r.academic_year, r.exam_name, r.due_date, r.status,
                        r.program_id, recipient.id AS department_id, recipient.name AS department,
                        a.display_name AS created_by,
                        COALESCE(rp.name, scope.programs, 'All board exam programs') AS program,
                        submissions.records_entered,
                        CASE
                            WHEN submissions.has_returned THEN 'returned'
                            WHEN submissions.has_pending THEN 'pending'
                            WHEN submissions.has_draft THEN 'draft'
                            WHEN submissions.has_approval THEN 'approved'
                            WHEN submissions.records_entered > 0 THEN 'legacy'
                            WHEN r.status = 'open' THEN 'awaiting_submission'
                            ELSE 'closed'
                        END AS submission_status,
                        CASE
                            WHEN submissions.has_returned OR submissions.has_pending OR submissions.has_draft THEN 'current'
                            WHEN submissions.has_approval THEN 'approved'
                            WHEN r.status = 'open' THEN 'current'
                            ELSE 'closed'
                        END AS request_group
                    FROM kpi_requests r
                    JOIN accounts a ON a.id = r.created_by
                    {$receivers}
                    LEFT JOIN LATERAL (
                        SELECT STRING_AGG(p.name, ' · ' ORDER BY p.name) AS programs
                        FROM programs p
                        WHERE p.board_exam = TRUE AND p.department_id = recipient.id
                    ) scope ON r.program_id IS NULL
                    CROSS JOIN LATERAL (
                        SELECT COUNT(*)::int AS records_entered,
                               BOOL_OR(b.review_status = 'returned') AS has_returned,
                               BOOL_OR(b.review_status = 'pending') AS has_pending,
                               BOOL_OR(b.review_status = 'draft') AS has_draft,
                               BOOL_OR(b.review_status = 'approved') AS has_approval
                        FROM board_exam_records b
                        JOIN programs p ON p.id = b.program_id
                        WHERE b.request_id = r.id AND p.department_id = recipient.id {$recordVisibility}
                    ) submissions
                    WHERE {$where}
                    ORDER BY r.created_at DESC, r.id DESC, recipient.name");
                $statement->execute($params);
                if ($requestId !== null) {
                    $request = $statement->fetch();
                    if (!$request) {
                        http_response_code(404);
                        return ['error' => $isDepartmentAccount ? 'Board exam request not found for your college.' : 'Board exam request not found.'];
                    }
                    if ($statement->fetch()) {
                        http_response_code(400);
                        return ['error' => 'Choose the department for this board exam request.'];
                    }
                    [$scope, $recordParams] = board_exam_directory_scope(
                        null, $request['department'], passingOnly: false, publishedOnly: false, requestId: $requestId
                    );
                    $students = board_exam_workspace_records($pdo, $scope . ' ' . $recordVisibility, $recordParams);
                    if (!$isDepartmentAccount) {
                        return ['request' => $request, 'students' => $students];
                    }
                    $lookups['programs'] = array_values(array_filter(
                        $lookups['programs'], static fn (array $program) => $program['department'] === $departmentName
                    ));
                    $programCampuses = $pdo->prepare('SELECT pc.program_id, pc.campus_id FROM program_campuses pc
                        JOIN programs p ON p.id = pc.program_id JOIN departments d ON d.id = p.department_id WHERE d.name = ?');
                    $programCampuses->execute([$departmentName]);
                    $lookups['program_campuses'] = $programCampuses->fetchAll();
                    return ['request' => $request, 'students' => $students, 'lookups' => $lookups];
                }
                return ['items' => $statement->fetchAll(), 'lookups' => $lookups];
            case 'users':
                $yearCondition = $selectedYear === null ? '' : ' WHERE EXTRACT(YEAR FROM created_at) = ' . $selectedYear;
                $items = $pdo->query('SELECT id,display_name,email,role,active,created_at FROM accounts' . $yearCondition . ' ORDER BY display_name')->fetchAll();
                $items = array_values(array_filter($items, static fn ($account) => portal_account_allowed($account['email'])));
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
                $demoData = getenv('APP_DEMO_DATA') === '1';
                $outcomeScope = board_exam_outcome_scope();
                $yearCondition = $selectedYear === null ? '' : 'AND ' . BOARD_EXAM_REPORTING_YEAR_SQL . ' = ?';
                $departmentCondition = $isDepartmentAccount ? 'AND d.name = ?' : '';
                $report = $pdo->prepare(
                    "WITH outcomes AS (
                        SELECT b.program_id, b.campus_id,
                            COUNT(*) FILTER (WHERE b.result <> 'absent')::int AS total_examinees,
                            COUNT(*) FILTER (WHERE b.result = 'passed')::int AS passed,
                            COUNT(*) FILTER (WHERE b.result = 'failed')::int AS failed
                        FROM board_exam_records b
                        JOIN kpi_requests r ON r.id = b.request_id
                        WHERE b.review_status IN ('legacy', 'approved') AND {$outcomeScope} {$yearCondition}
                        GROUP BY b.program_id, b.campus_id
                    ), offerings AS (
                        SELECT program_id, campus_id FROM program_campuses
                        UNION
                        SELECT program_id, campus_id FROM outcomes
                    )
                    SELECT CONCAT(p.id, ':', c.id) AS id, p.name AS program, c.name AS campus,
                        o.total_examinees, o.passed, o.failed,
                        ROUND(100.0 * o.passed / NULLIF(o.passed + o.failed, 0), 1) AS passing_rate
                    FROM offerings pc
                    JOIN programs p ON p.id = pc.program_id
                    JOIN departments d ON d.id = p.department_id
                    JOIN campuses c ON c.id = pc.campus_id
                    LEFT JOIN outcomes o ON o.program_id = pc.program_id AND o.campus_id = pc.campus_id
                    WHERE p.board_exam = TRUE AND d.name IN ('College of Engineering and Technology', 'College of Teacher Education')
                        {$departmentCondition}
                    ORDER BY p.name, c.name"
                );
                $reportParams = $selectedYear === null ? [] : [$selectedYear];
                if ($isDepartmentAccount) $reportParams[] = $departmentName;
                $report->execute($reportParams);
                return ['items' => $report->fetchAll(), 'demo_data' => $demoData];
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

if ($section === 'ai-support') {
    respond(function () use ($pdo, $selectedYear): array {
        if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '', 2)[0])) !== 'application/json') {
            http_response_code(415);
            return ['error' => 'Send the request as JSON.'];
        }
        if (!decision_support_ai_available()) {
            http_response_code(503);
            return ['error' => 'AI briefing is unavailable. Configure Gemini on the backend.'];
        }
        if (time() - ($_SESSION['last_ai_briefing'] ?? 0) < 20) {
            http_response_code(429);
            header('Retry-After: 20');
            return ['error' => 'Wait 20 seconds before requesting another AI briefing.'];
        }
        $_SESSION['last_ai_briefing'] = time();
        session_write_close();

        $recommendations = decision_support_recommendations(decision_support_drafts($pdo, $selectedYear));
        if (!$recommendations) {
            return ['briefing' => 'No follow-up actions were flagged for this reporting period.', 'recommendations' => []];
        }
        $briefing = decision_support_briefing($recommendations, $selectedYear);
        if ($briefing === null) {
            http_response_code(502);
            return ['error' => 'Gemini could not generate the briefing. Try again shortly. If the issue persists, ask your administrator to check the API key and quota.'];
        }
        return [
            'briefing' => implode("\n", array_column($briefing, 'action')),
            'recommendations' => $briefing,
        ];
    });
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
if ($section === 'assignments' && ($user['role'] ?? '') !== 'vpaa') {
    http_response_code(403);
    echo json_encode(['error' => 'Only VPAA accounts can send board exam record requests.']);
    exit;
}

$input = json_input();
$boardAction = $input['action'] ?? 'create';
if ($boardAction === 'save-draft') $boardAction = 'create';
$isBoardReview = in_array($boardAction, ['approve', 'return'], true);
$canPerformBoardAction = $isBoardReview ? $user['role'] === 'vpaa' : $isDepartmentAccount;
if ($section === 'board-exams' && !$canPerformBoardAction) {
    http_response_code(403);
    echo json_encode(['error' => $isBoardReview
        ? 'Only VPAA accounts can review board examination submissions.'
        : 'Only CET and CTE accounts can manage board examination submissions.']);
    exit;
}

try {
    $pdo->beginTransaction();
    $id = 0;
    $reviewResult = null;
    $includeSavedOutcome = false;
    $responseCode = 201;
    switch ($section) {
        case 'faculty':
            if (($input['action'] ?? '') === 'upload-photo') {
                $responseCode = 200;
                $facultyId = filter_var($input['record_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
                if (!$facultyId) throw new InvalidArgumentException('Choose a faculty record for this photo.');
                [$encodedPhoto, $photoBytes, $photoMime, $photoName] = board_exam_decode_upload(
                    $input['file_base64'] ?? null,
                    is_string($input['file_name'] ?? null) ? $input['file_name'] : 'faculty-photo',
                    ['image/jpeg', 'image/png', 'image/webp'],
                    'photo'
                );
                $photoUpdate = $pdo->prepare("UPDATE faculty SET photo_data=decode(?, 'base64'), photo_mime=?, photo_name=? WHERE id=? RETURNING id");
                $photoUpdate->execute([$encodedPhoto, $photoMime, $photoName, $facultyId]);
                $id = (int) $photoUpdate->fetchColumn();
                if (!$id) throw new InvalidArgumentException('Faculty record was not found.');
                write_audit($pdo, $user, 'uploaded', 'faculty_photo', $id, ['file_name' => $photoName, 'mime_type' => $photoMime, 'size_bytes' => strlen($photoBytes)]);
                break;
            }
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
                $graduationDate = trim((string) ($input['graduation_date'] ?? ''));
                if ($graduationDate !== '' && !preg_match('/^(19|20|21|22)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/', $graduationDate)) throw new InvalidArgumentException('Enter a valid graduation date.');
                if ($graduationDate !== '' && !checkdate((int) substr($graduationDate, 5, 2), (int) substr($graduationDate, 8, 2), (int) substr($graduationDate, 0, 4))) throw new InvalidArgumentException('Enter a valid graduation date.');
                $completedYear = $graduationDate !== '' ? substr($graduationDate, 0, 4) : trim((string) ($input['year_completed'] ?? ''));
                if ($completedYear !== '' && (!ctype_digit($completedYear) || (int) $completedYear < 1900 || (int) $completedYear > 2200)) throw new InvalidArgumentException('Graduation year must be between 1900 and 2200.');
                $q = $pdo->prepare('INSERT INTO faculty_qualifications (faculty_id,degree_level,degree_name,field_of_study,institution,year_completed,graduation_date) VALUES (?,?,?,?,?,NULLIF(?,\'\')::smallint,NULLIF(?,\'\')::date)');
                $q->execute([$id, $input['degree_level'] ?? 'masters', trim((string) $input['degree_name']), trim((string) ($input['field_of_study'] ?? '')) ?: null, trim((string) ($input['institution'] ?? '')) ?: null, $completedYear, $graduationDate]);
            }
            $levelAliases = ['bachelors' => 'bachelors', 'bachelor' => 'bachelors', 'masters' => 'masters', 'masteral' => 'masters', 'doctorate' => 'doctorate', 'doctoral' => 'doctorate', 'post_doctorate' => 'post_doctorate', 'post doctorate' => 'post_doctorate', 'other' => 'other'];
            $qualificationInsert = $pdo->prepare('INSERT INTO faculty_qualifications (faculty_id,degree_level,degree_name,field_of_study,institution,year_completed,graduation_date) VALUES (?,?,?,?,?,NULLIF(?,\'\')::smallint,NULLIF(?,\'\')::date)');
            foreach (preg_split('/\\r?\\n/', (string) ($input['additional_qualifications'] ?? '')) as $line) {
                if (trim($line) === '') continue;
                $parts = array_map('trim', explode('|', $line));
                $levelKey = strtolower($parts[0] ?? '');
                $degreeName = $parts[1] ?? '';
                if (!isset($levelAliases[$levelKey]) || $degreeName === '') throw new InvalidArgumentException('Additional qualifications must use: degree level | degree name | field | school | graduation date or year.');
                $completion = $parts[4] ?? '';
                $graduationDate = '';
                $year = '';
                if ($completion !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $completion)) {
                    if (!checkdate((int) substr($completion, 5, 2), (int) substr($completion, 8, 2), (int) substr($completion, 0, 4))) throw new InvalidArgumentException('Enter a valid graduation date for each qualification.');
                    $graduationDate = $completion;
                    $year = substr($completion, 0, 4);
                } else {
                    $year = $completion;
                    if ($year !== '' && (!ctype_digit($year) || (int) $year < 1900 || (int) $year > 2200)) throw new InvalidArgumentException('Graduation year must be between 1900 and 2200.');
                }
                $qualificationInsert->execute([$id, $levelAliases[$levelKey], $degreeName, ($parts[2] ?? '') ?: null, ($parts[3] ?? '') ?: null, $year, $graduationDate]);
            }
            write_audit($pdo,$user,$action,'faculty',$id,['full_name'=>$name]);
            break;
        case 'board-exams':
            if ($boardAction === 'submit-list') {
                $submittedCount = submit_board_exam_students($pdo, $user, $departmentName, $input);
                $id = (int) $input['request_id'];
                $responseCode = 200;
                break;
            }
            if ($boardAction === 'delete') {
                $id = delete_board_exam_submission($pdo, $user, $departmentName, $input);
                $responseCode = 200;
                break;
            }
            if (in_array($boardAction, ['update-student-details', 'upload-student-photo', 'add-student-evidence'], true)) {
                $recordId = filter_var($input['record_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: 0;
                if (!$recordId) throw new InvalidArgumentException('Choose a student outcome to update.');
                if ($boardAction === 'update-student-details') {
                    board_exam_student_profile_update($pdo, $user, $recordId, $departmentName, $input);
                } elseif ($boardAction === 'upload-student-photo') {
                    board_exam_student_photo_upload($pdo, $user, $recordId, $departmentName, $input);
                } else {
                    board_exam_student_evidence_add($pdo, $user, $recordId, $departmentName, $input);
                }
                $id = $recordId;
                $responseCode = 200;
            } else {
                if (!in_array($boardAction, ['create', 'approve', 'return', 'resubmit', 'edit'], true)) {
                    throw new InvalidArgumentException('Choose a valid board examination action.');
                }
                $reviewResult = $isBoardReview
                    ? review_board_exam_submission($pdo, $user, $boardAction, $input)
                    : save_board_exam_submission($pdo, $user, $departmentName, $boardAction, $input);
                $id = (int) $reviewResult['id'];
                $responseCode = $boardAction === 'create' ? 201 : 200;
                $includeSavedOutcome = in_array($boardAction, ['edit', 'resubmit'], true);
            }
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
            $departmentId = board_exam_positive_integer($input['department_id'] ?? null);
            $programId = board_exam_positive_integer($input['program_id'] ?? null);
            if ($title===''||$year===''||$exam===''||!$departmentId||!$programId) throw new InvalidArgumentException('Department, program, year, request title, and board exam are required.');
            if (!ctype_digit($year) || (int)$year < 2000 || (int)$year > (int)date('Y')) throw new InvalidArgumentException('Choose a valid year.');
            $scopeCheck = $pdo->prepare("SELECT d.id FROM programs p JOIN departments d ON d.id=p.department_id
                WHERE p.id=? AND p.board_exam=TRUE AND d.name IN ('College of Engineering and Technology','College of Teacher Education')");
            $scopeCheck->execute([$programId]);
            if ((int) $scopeCheck->fetchColumn() !== $departmentId) {
                throw new InvalidArgumentException('Choose a board exam program under the selected department.');
            }
            $targets = [$departmentId => $programId];
            if (($input['additional_program_id'] ?? '') !== '') {
                $additionalProgram = board_exam_positive_integer($input['additional_program_id']);
                $scopeCheck->execute([$additionalProgram]);
                $additionalDepartment = (int) $scopeCheck->fetchColumn();
                if (!$additionalDepartment || $additionalDepartment === $departmentId) {
                    throw new InvalidArgumentException('Choose a board exam program under the other department.');
                }
                $targets[$additionalDepartment] = $additionalProgram;
            }
            $stmt=$pdo->prepare('INSERT INTO kpi_requests (title,instructions,department_id,program_id,academic_year,exam_name,due_date,status,created_by) VALUES (?,?,?,?,?,?,NULLIF(?,\'\')::date,\'open\',?) RETURNING id');
            $requestIds = [];
            foreach ($targets as $targetDepartment => $targetProgram) {
                $stmt->execute([$title,trim((string)($input['instructions']??''))?:null,$targetDepartment,$targetProgram,$year,$exam,(string)($input['due_date']??''),(int)$user['id']]);
                $requestId = (int) $stmt->fetchColumn();
                $requestIds[] = $requestId;
                write_audit($pdo, $user, 'created', 'kpi_request', $requestId, ['title' => $title, 'department_id' => $targetDepartment]);
            }
            $id = $requestIds[0];
            break;
        case 'users':
            $name=trim((string)($input['display_name']??'')); $email=trim((string)($input['email']??'')); $password=(string)($input['password']??''); $role=(string)($input['role']??'');
            if ($name===''||!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($password)<PORTAL_MIN_PASSWORD_LENGTH||!in_array($role,['vpaa','iqa','cet_dean','cet_chair','cte_dean','cte_chair'],true)) throw new InvalidArgumentException('Provide a name, valid email, password of at least ' . PORTAL_MIN_PASSWORD_LENGTH . ' characters, and valid role.');
            $stmt=$pdo->prepare('INSERT INTO accounts (display_name,email,password_hash,role) VALUES (?,?,?,?) RETURNING id');
            $stmt->execute([$name,$email,password_hash($password,PASSWORD_DEFAULT),$role]);
            $id=(int)$stmt->fetchColumn();
            write_audit($pdo,$user,'created','account',$id,['email'=>$email,'role'=>$role]);
            break;
        default:
            throw new InvalidArgumentException('This section does not accept new records.');
    }
    $response = ['ok' => true, 'id' => $id];
    if ($reviewResult !== null) {
        $response['review_status'] = $reviewResult['review_status'];
        $response['review_version'] = (int) $reviewResult['review_version'];
        if (isset($reviewResult['record'])) $response['record'] = $reviewResult['record'];
    }
    if (isset($submittedCount)) $response['submitted_count'] = $submittedCount;
    if (isset($requestIds)) $response['request_ids'] = $requestIds;
    $json = json_encode($response, JSON_THROW_ON_ERROR);
    $pdo->commit();

    // The outcome is already saved. A list query failure must not undo the save.
    if ($includeSavedOutcome) {
        try {
            [$scope, $params] = board_exam_directory_scope(null, $departmentName, passingOnly: false, publishedOnly: false);
            $records = board_exam_workspace_records($pdo, $scope . ' AND b.id = ?', [...$params, $id]);
            if (isset($records[0])) {
                $json = json_encode($response + ['record' => $records[0]], JSON_THROW_ON_ERROR);
            }
        } catch (Throwable $error) {
            error_log("Board exam {$boardAction} for record {$id} saved but could not refresh: " . $error);
        }
    }
    http_response_code($responseCode);
    echo $json;
} catch (BoardExamReviewConflict $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    http_response_code(409);
    echo json_encode(['error' => $error->getMessage()]);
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
