<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/board_exam_directory.php';

session_start();
$user = portal_session_user();
if (!$user) {
    http_response_code(401);
    echo json_encode(['error' => 'Sign in to view the dashboard.']);
    exit;
}
if (($user['role'] ?? '') !== 'vpaa' && ($user['role'] ?? '') !== 'iqa' && !in_array(($user['role'] ?? ''), ['cet_dean', 'cet_chair', 'cte_dean', 'cte_chair'], true)) {
    http_response_code(403);
    echo json_encode(['error' => 'This dashboard is not available to this account.']);
    exit;
}
$isDepartmentAccount = in_array(($user['role'] ?? ''), ['cet_dean', 'cet_chair', 'cte_dean', 'cte_chair'], true);
$isIqaAccount = ($user['role'] ?? '') === 'iqa';
$departmentName = in_array(($user['role'] ?? ''), ['cte_dean', 'cte_chair'], true) ? 'College of Teacher Education' : 'College of Engineering and Technology';
$yearValue = trim((string) ($_GET['year'] ?? ''));
$selectedYear = $yearValue !== '' && ctype_digit($yearValue) && (int) $yearValue >= 1900 && (int) $yearValue <= 2200 ? (int) $yearValue : null;
$departmentId = filter_input(INPUT_GET, 'department_id', FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: 0;

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if ($method === 'POST' || $method === 'PATCH') {
    if ($isDepartmentAccount || $isIqaAccount) {
        http_response_code(403);
        echo json_encode(['error' => 'This account cannot edit institutional scorecards.']);
        exit;
    }

    $input = json_input();
    $editing = $method === 'PATCH';
    $id = filter_var($input['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    $expectedUpdatedAt = $input['expected_updated_at'] ?? '';
    $field = static fn(string $name): string => is_scalar($input[$name] ?? null) ? trim((string) $input[$name]) : '';
    $indicator = $field('indicator');
    $area = $field('strategic_area') ?: 'Institutional Performance';
    $year = $field('academic_year');
    $unit = $field('unit') ?: '%';
    $target = $input['target_value'] ?? null;
    $actual = ($input['actual_value'] ?? '') === '' ? null : $input['actual_value'];
    $validValue = static fn(mixed $value): bool => is_numeric($value) && (float) $value >= 0 && (float) $value <= 999999999999.99;
    if ($editing && (!$id || !is_string($expectedUpdatedAt) || $expectedUpdatedAt === '' || strlen($expectedUpdatedAt) > 64)) {
        http_response_code(422);
        echo json_encode(['error' => 'Reload the scorecard before editing this measure.']);
        exit;
    }
    if ($indicator === '' || mb_strlen($indicator) > 200 || $year === '' || mb_strlen($year) > 20
        || !$validValue($target) || ($actual !== null && !$validValue($actual))
        || mb_strlen($unit) > 40 || mb_strlen($area) > 120) {
        http_response_code(422);
        echo json_encode(['error' => 'Enter a measure, academic year, valid target, and optional nonnegative actual value.']);
        exit;
    }

    respond(function () use ($editing, $id, $expectedUpdatedAt, $indicator, $area, $year, $unit, $target, $actual, $user): array {
        $pdo = db();
        $params = [
            'indicator' => $indicator,
            'area' => $area,
            'year' => $year,
            'target' => $target,
            'actual' => $actual,
            'unit' => $unit,
            'account_id' => $user['id'],
        ];
        $returning = ' RETURNING id, indicator, strategic_area, academic_year, target_value, actual_value, unit, updated_at';
        if ($editing) {
            $statement = $pdo->prepare(
                'UPDATE institutional_scorecards
                 SET indicator = :indicator, strategic_area = :area, academic_year = :year, target_value = :target,
                     actual_value = :actual, unit = :unit, updated_by = :account_id, updated_at = clock_timestamp()
                 WHERE id = :id AND active = TRUE AND updated_at::text = :expected_updated_at' . $returning
            );
            $params['id'] = $id;
            $params['expected_updated_at'] = $expectedUpdatedAt;
        } else {
            $statement = $pdo->prepare(
                'INSERT INTO institutional_scorecards
                    (indicator, strategic_area, academic_year, target_value, actual_value, unit, updated_by)
                 VALUES (:indicator, :area, :year, :target, :actual, :unit, :account_id)' . $returning
            );
        }

        $pdo->beginTransaction();
        try {
            $statement->execute($params);
            $scorecard = $statement->fetch();
            if (!$scorecard) {
                $pdo->rollBack();
                http_response_code(409);
                return ['error' => 'This measure changed or is no longer available. Cancel and reload the scorecards before editing it again.'];
            }
            $audit = $pdo->prepare('INSERT INTO audit_logs (account_id,action,entity,entity_id,details) VALUES (?,?,\'institutional_scorecard\',?,?::jsonb)');
            $audit->execute([
                $user['id'],
                $editing ? 'updated' : 'created',
                (int) $scorecard['id'],
                json_encode([
                    'indicator' => $indicator,
                    'academic_year' => $year,
                    'target_value' => $scorecard['target_value'],
                    'actual_value' => $scorecard['actual_value'],
                ], JSON_THROW_ON_ERROR),
            ]);
            $pdo->commit();
        } catch (Throwable $error) {
            $pdo->rollBack();
            throw $error;
        }
        http_response_code($editing ? 200 : 201);
        return ['scorecard' => $scorecard];
    });
}
if ($method !== 'GET') {
    header('Allow: GET, POST, PATCH');
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed.']);
    exit;
}

respond(function () use ($isDepartmentAccount, $isIqaAccount, $departmentName, $selectedYear, $departmentId): array {
    $pdo = db();
    if ($isDepartmentAccount) {
        $department = $departmentName;
        [$boardScope, $boardParams] = board_exam_directory_scope($selectedYear, $department, passingOnly: false);
        $boardScope .= ' AND ' . board_exam_outcome_scope();
        $count = $pdo->prepare('SELECT COUNT(*)' . $boardScope);
        $count->execute($boardParams);
        $records = (int) $count->fetchColumn();
        $programs = $pdo->prepare('SELECT COUNT(*) FROM programs p JOIN departments d ON d.id=p.department_id WHERE d.name=? AND p.board_exam=TRUE');
        $programs->execute([$department]);
        $requestYearCondition = $selectedYear === null ? '' : ' AND r.academic_year ~ ?';
        $requestParams = [$department];
        if ($selectedYear !== null) $requestParams[] = "(^|[^0-9]){$selectedYear}([^0-9]|$)";
        $requests = $pdo->prepare(
            "SELECT r.id, r.title, r.academic_year, r.exam_name, r.due_date, rp.name AS program
             FROM kpi_requests r" . BOARD_EXAM_REQUEST_RECIPIENTS_SQL . "
             WHERE r.status = 'open' AND recipient.name = ? AND " . BOARD_EXAM_REQUEST_PROGRAM_SCOPE_SQL . "{$requestYearCondition}
             ORDER BY r.due_date NULLS LAST, r.created_at DESC, r.id DESC"
        );
        $requests->execute($requestParams);
        $openRequests = $requests->fetchAll();
        return ['counts' => [
            'board_exam_records' => $records,
            'passed' => count_board_exam_directory_records($pdo, $selectedYear, $department),
            'open_kpi_requests' => count($openRequests),
            'programs' => (int) $programs->fetchColumn(),
        ], 'open_board_exam_requests' => $openRequests, 'scorecards' => []];
    }
    $facultyEducation = $pdo->query(
        "SELECT COUNT(DISTINCT f.id) FILTER (WHERE q.degree_level = 'masters') AS masters,
                COUNT(DISTINCT f.id) FILTER (WHERE q.degree_level = 'doctorate') AS doctorate,
                COUNT(DISTINCT f.id) FILTER (WHERE q.degree_level = 'post_doctorate') AS post_doctorate
         FROM faculty f LEFT JOIN faculty_qualifications q ON q.faculty_id = f.id"
    )->fetch();
    $facultyEducation = array_map('intval', $facultyEducation ?: []);
    if ($isIqaAccount) {
        $facultyYearCondition = $selectedYear === null ? '' : ' AND q.year_completed=' . $selectedYear;
        $accreditationYearCondition = $selectedYear === null ? '' : ' AND (valid_from IS NULL OR valid_from<=make_date(' . $selectedYear . ',12,31)) AND (valid_until IS NULL OR valid_until>=make_date(' . $selectedYear . ',1,1))';
        return ['counts' => [
            'faculty' => (int) $pdo->query('SELECT COUNT(DISTINCT f.id) FROM faculty f LEFT JOIN faculty_qualifications q ON q.faculty_id=f.id WHERE TRUE' . $facultyYearCondition)->fetchColumn(),
            'accredited_programs' => (int) $pdo->query("SELECT COUNT(DISTINCT (program_id, campus_id)) FROM program_accreditations WHERE status = 'current'" . $accreditationYearCondition)->fetchColumn(),
            'programs' => (int) $pdo->query('SELECT COUNT(*) FROM programs')->fetchColumn(),
        ], 'faculty_education' => $facultyEducation, 'scorecards' => []];
    }
    $facultyYearCondition = $selectedYear === null ? '' : ' AND q.year_completed=' . $selectedYear;
    $requestYearCondition = $selectedYear === null ? '' : " AND r.academic_year ~ '(^|[^0-9]){$selectedYear}([^0-9]|$)'";
    [$boardScope, $boardParams] = board_exam_directory_scope($selectedYear, departmentId: $departmentId, passingOnly: false);
    $boardScope .= ' AND ' . board_exam_outcome_scope();
    $boardStatement = $pdo->prepare(
        "SELECT CASE WHEN GROUPING(c.id) = 0 THEN 'all'
                     WHEN GROUPING(d.id) = 0 THEN 'department'
                     WHEN GROUPING(p.id) = 0 THEN 'program'
                     ELSE 'summary' END AS breakdown_view,
                COALESCE(c.name, d.name, p.name) AS label,
                COUNT(*) AS total,
                COUNT(*) FILTER (WHERE b.result = 'passed') AS passed,
                COUNT(*) FILTER (WHERE b.result = 'failed') AS failed,
                COUNT(*) FILTER (WHERE b.result = 'pending') AS pending,
                COUNT(*) FILTER (WHERE b.result = 'absent') AS absent"
        . $boardScope
        . " GROUP BY GROUPING SETS ((), (c.id, c.name), (d.id, d.name), (p.id, p.name))
            HAVING GROUPING(c.id, d.id, p.id) = 7 OR COUNT(*) FILTER (WHERE b.result = 'passed') > 0
            ORDER BY passed DESC, label"
    );
    $boardStatement->execute($boardParams);
    $passingBreakdown = ['all' => [], 'department' => [], 'program' => []];
    foreach ($boardStatement as $group) {
        if ($group['breakdown_view'] === 'summary') {
            $boardOverview = array_map('intval', array_intersect_key($group, array_flip(['total', 'passed', 'failed', 'pending', 'absent'])));
            continue;
        }
        $passingBreakdown[$group['breakdown_view']][] = [
            'label' => $group['label'],
            'passed' => (int) $group['passed'],
        ];
    }
    $boardOverview['passing_breakdown'] = $passingBreakdown;

    // Preserve the full board-exam timeline even when the dashboard is filtered
    // to a single reporting year. The selected department still applies.
    [$historyScope, $historyParams] = board_exam_directory_scope(null, departmentId: $departmentId, passingOnly: false);
    $historyScope .= ' AND ' . board_exam_outcome_scope();
    $historyStatement = $pdo->prepare(
        'SELECT ' . BOARD_EXAM_REPORTING_YEAR_SQL . " AS reporting_year,
                COUNT(*) FILTER (WHERE b.result = 'passed') AS passed,
                COUNT(*) FILTER (WHERE b.result = 'failed') AS failed"
        . $historyScope . ' GROUP BY reporting_year ORDER BY reporting_year'
    );
    $historyStatement->execute($historyParams);
    $historyByYear = [];
    foreach (range(2000, 2026) as $year) {
        $historyByYear[$year] = ['year' => $year, 'passed' => 0, 'failed' => 0, 'examinees' => 0, 'passing_rate' => null];
    }
    foreach ($historyStatement as $row) {
        $year = (int) ($row['reporting_year'] ?? 0);
        if (!isset($historyByYear[$year])) continue;
        $passed = (int) $row['passed'];
        $failed = (int) $row['failed'];
        $examinees = $passed + $failed;
        $historyByYear[$year] = [
            'year' => $year,
            'passed' => $passed,
            'failed' => $failed,
            'examinees' => $examinees,
            'passing_rate' => $examinees > 0 ? round($passed * 100 / $examinees, 1) : null,
        ];
    }
    $boardOverview['annual_history'] = array_values($historyByYear);

    $departments = $pdo->query('SELECT id, name FROM departments ORDER BY name')->fetchAll();
    $portfolioParams = $departmentId > 0 ? [$departmentId] : [];
    $programScope = $departmentId > 0 ? ' WHERE p.department_id = ?' : '';
    $programCount = $pdo->prepare('SELECT COUNT(*) FROM programs p' . $programScope);
    $programCount->execute($portfolioParams);
    $accreditationDate = $selectedYear === null ? 'CURRENT_DATE' : "make_date({$selectedYear}, 12, 31)";
    $accreditationPortfolio = $pdo->prepare(
        "SELECT p.id AS program_id, c.id AS campus_id, p.name AS program,
                CASE WHEN c.campus_type = 'main' THEN d.name ELSE c.name END AS academic_unit,
                CASE WHEN a.status IS NULL THEN 'No accreditation recorded'
                     WHEN a.status = 'expired' OR a.valid_until < {$accreditationDate} THEN 'Expired'
                     WHEN a.status = 'candidate' THEN 'Under review'
                     WHEN a.status = 'planned' THEN 'Planned'
                     ELSE 'Current' END AS status
         FROM program_campuses pc
         JOIN programs p ON p.id = pc.program_id
         JOIN departments d ON d.id = p.department_id
         JOIN campuses c ON c.id = pc.campus_id
         LEFT JOIN LATERAL (
             SELECT status, valid_until
             FROM program_accreditations
             WHERE program_id = p.id AND campus_id = c.id
               AND (valid_from IS NULL OR valid_from <= {$accreditationDate})
             ORDER BY (status = 'current' AND (valid_until IS NULL OR valid_until >= {$accreditationDate})) DESC,
                      valid_from DESC NULLS LAST, updated_at DESC, id DESC
             LIMIT 1
         ) a ON TRUE"
        . $programScope . ' ORDER BY p.name, academic_unit, c.id'
    );
    $accreditationPortfolio->execute($portfolioParams);
    $accreditationAttention = [];
    $currentAccreditations = 0;
    foreach ($accreditationPortfolio as $offering) {
        if ($offering['status'] === 'Current') {
            $currentAccreditations++;
        } else {
            $accreditationAttention[] = $offering;
        }
    }
    $counts = [
        'faculty' => (int) $pdo->query('SELECT COUNT(DISTINCT f.id) FROM faculty f LEFT JOIN faculty_qualifications q ON q.faculty_id=f.id WHERE TRUE' . $facultyYearCondition)->fetchColumn(),
        'board_exam_records' => $boardOverview['passed'],
        'accredited_programs' => $currentAccreditations,
        'open_kpi_requests' => (int) $pdo->query('SELECT COUNT(*) FROM kpi_requests r' . BOARD_EXAM_REQUEST_RECIPIENTS_SQL
            . " WHERE r.status = 'open' AND " . BOARD_EXAM_REQUEST_PROGRAM_SCOPE_SQL . $requestYearCondition)->fetchColumn(),
        'programs' => (int) $programCount->fetchColumn(),
    ];
    $scorecardYearCondition = $selectedYear === null ? '' : " AND academic_year ~ '(^|[^0-9]){$selectedYear}([^0-9]|$)'";
    $scorecards = $pdo->query(
        "SELECT id, indicator, strategic_area, academic_year, target_value, actual_value, unit, updated_at
         FROM institutional_scorecards WHERE active = TRUE{$scorecardYearCondition}
         ORDER BY strategic_area, indicator, academic_year DESC"
    )->fetchAll();
    // Keep prior years' choices available when the scorecard list is filtered.
    $scorecardOptions = $selectedYear === null ? null : $pdo->query(
        'SELECT DISTINCT indicator, strategic_area, academic_year, unit
         FROM institutional_scorecards WHERE active = TRUE
         ORDER BY indicator, strategic_area, academic_year DESC, unit'
    )->fetchAll();

    $facultyOverview = $pdo->query(
        "SELECT COUNT(*) FILTER (WHERE appointment_type = 'regular') AS regular,
                COUNT(*) FILTER (WHERE appointment_type = 'visiting') AS visiting,
                COUNT(*) FILTER (WHERE studying_masters) AS masters,
                COUNT(*) FILTER (WHERE studying_doctorate) AS doctorate,
                COUNT(*) FILTER (WHERE studying_post_doctorate) AS post_doctorate
         FROM faculty"
    )->fetch();

    return [
        'counts' => $counts,
        'scorecards' => $scorecards,
        'scorecard_options' => $scorecardOptions,
        'faculty_overview' => array_map('intval', $facultyOverview),
        'faculty_education' => $facultyEducation,
        'board_exam_overview' => $boardOverview,
        'open_board_exam_requests' => board_exam_request_rows($pdo, openPreviewLimit: 5),
        'departments' => $departments,
        'accreditation_attention' => $accreditationAttention,
    ];
});
