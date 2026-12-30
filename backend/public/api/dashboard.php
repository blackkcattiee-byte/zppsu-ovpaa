<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/annual_records.php';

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
    $pdo->beginTransaction();
    try {
        $pdo->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
        $licensure = [];
        if (!$isIqaAccount) {
            $filters = ['exam_year' => $selectedYear, 'department_id' => $departmentId ?: null];
            $licensure = [
                'licensure_performance' => licensure_performance($pdo, $filters),
                'licensure_activity' => licensure_activity($pdo, limit: 5),
            ];
            if ($isLemu) return $licensure;
        }
        $years = annual_years($pdo);
        $overview = annual_dashboard_stats($pdo, $selectedYear, $departmentId);
        $overview['years'] = portal_reporting_years($pdo, !$isIqaAccount, $years);
        if ($isIqaAccount) return $overview + ['scorecards' => []];
        $departments = $pdo->query('SELECT id, name FROM departments ORDER BY name')->fetchAll();
        $scorecardYearCondition = $selectedYear === null ? '' : " AND academic_year ~ '(^|[^0-9]){$selectedYear}([^0-9]|$)'";
        $scorecardScope = getenv('APP_DEMO_DATA') === '1' ? 'active = TRUE'
            : "active = TRUE AND LOWER(LEFT(BTRIM(indicator), 6)) <> '[demo]'";
        $scorecards = $pdo->query(
            "SELECT id, indicator, strategic_area, academic_year, target_value, actual_value, unit, updated_at
             FROM institutional_scorecards WHERE {$scorecardScope}{$scorecardYearCondition}
             ORDER BY strategic_area, indicator,
                      SUBSTRING(academic_year FROM '[0-9]{4}') DESC NULLS LAST,
                      COALESCE(SUBSTRING(academic_year FROM '[0-9]{4}(?=[^0-9]*$)'),
                               SUBSTRING(academic_year FROM '[0-9]{4}')) DESC NULLS LAST,
                      updated_at DESC, id DESC"
        )->fetchAll();
        // Include prior years' choices when the current scorecard list is filtered.
        $scorecardOptions = $selectedYear === null ? null : $pdo->query(
            "SELECT DISTINCT indicator, strategic_area, academic_year, unit
             FROM institutional_scorecards WHERE {$scorecardScope}
             ORDER BY indicator, strategic_area, academic_year DESC, unit"
        )->fetchAll();


        $scorecardYears = $pdo->query("SELECT DISTINCT (regexp_matches(academic_year, '[0-9]{4}', 'g'))[1]
            FROM institutional_scorecards WHERE {$scorecardScope}")->fetchAll(PDO::FETCH_COLUMN);
        $overview['scorecard_years'] = array_values(array_filter(array_unique(array_map('intval', $scorecardYears)),
            static fn ($year) => $year >= 1900 && $year <= 2200));
        rsort($overview['scorecard_years'], SORT_NUMERIC);
        $overview['years'] = array_values(array_unique(array_merge($overview['years'], $overview['scorecard_years'])));
        rsort($overview['years'], SORT_NUMERIC);
        return $licensure + $overview + [
            'scorecards' => $scorecards,
            'scorecard_options' => $scorecardOptions,
            'departments' => $departments,
        ];
    } finally {
        if ($pdo->inTransaction()) $pdo->rollBack();
    }
});
