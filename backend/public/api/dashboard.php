<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/licensure.php';

session_start();
$user = portal_session_user();
if (!$user) {
    http_response_code(401);
    echo json_encode(['error' => 'Sign in to view the dashboard.']);
    exit;
}
$isLemu = $user['role'] === 'lemu';
$isIqaAccount = $user['role'] === 'iqa';
$yearValue = trim((string) ($_GET['year'] ?? ''));
$selectedYear = $yearValue !== '' && ctype_digit($yearValue) && (int) $yearValue >= 1900 && (int) $yearValue <= 2200 ? (int) $yearValue : null;
$departmentId = filter_input(INPUT_GET, 'department_id', FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: 0;

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if ($method === 'POST' || $method === 'PATCH') {
    if ($user['role'] !== 'vpaa') {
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

session_write_close();

respond(function () use ($isLemu, $isIqaAccount, $selectedYear, $departmentId): array {
    $pdo = db();
    $licensureFilters = ['exam_year' => $selectedYear, 'department_id' => $departmentId ?: null];
    if (!$isIqaAccount) {
        $pdo->beginTransaction();
        try {
            $pdo->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            $licensure = [
                'licensure_performance' => licensure_performance($pdo, $licensureFilters),
                'licensure_activity' => licensure_activity($pdo, limit: 5),
            ];
            $pdo->commit();
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $error;
        }
        if ($isLemu) return $licensure;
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
        'accredited_programs' => $currentAccreditations,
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

    return $licensure + [
        'counts' => $counts,
        'scorecards' => $scorecards,
        'scorecard_options' => $scorecardOptions,
        'faculty_overview' => array_map('intval', $facultyOverview),
        'faculty_education' => $facultyEducation,


        'departments' => $departments,
        'accreditation_attention' => $accreditationAttention,
    ];
});
