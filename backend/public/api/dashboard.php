<?php
declare(strict_types=1);
require_once __DIR__ . '/../../src/bootstrap.php';

session_start();
$user = $_SESSION['user'] ?? null;
if (!$user) {
    http_response_code(401);
    echo json_encode(['error' => 'Sign in to view the dashboard.']);
    exit;
}
if (($user['role'] ?? '') !== 'vpaa') {
    http_response_code(403);
    echo json_encode(['error' => 'This dashboard is available to VPAA accounts.']);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    $input = json_input();
    $indicator = trim((string) ($input['indicator'] ?? ''));
    $area = trim((string) ($input['strategic_area'] ?? '')) ?: 'Institutional Performance';
    $year = trim((string) ($input['academic_year'] ?? ''));
    $unit = trim((string) ($input['unit'] ?? '')) ?: '%';
    $target = $input['target_value'] ?? null;
    $actual = ($input['actual_value'] ?? '') === '' ? null : $input['actual_value'];
    if ($indicator === '' || mb_strlen($indicator) > 200 || $year === '' || mb_strlen($year) > 20
        || !is_numeric($target) || (float) $target < 0 || !is_numeric($actual) && $actual !== null
        || ($actual !== null && (float) $actual < 0) || mb_strlen($unit) > 40 || mb_strlen($area) > 120) {
        http_response_code(422);
        echo json_encode(['error' => 'Enter a measure, academic year, valid target, and optional nonnegative actual value.']);
        exit;
    }

    respond(function () use ($indicator, $area, $year, $unit, $target, $actual, $user): array {
        $insert = db()->prepare(
            'INSERT INTO institutional_scorecards
                (indicator, strategic_area, academic_year, target_value, actual_value, unit, updated_by)
             VALUES (:indicator, :area, :year, :target, :actual, :unit, :account_id)
             RETURNING id, indicator, strategic_area, academic_year, target_value, actual_value, unit, updated_at'
        );
        $insert->execute([
            'indicator' => $indicator,
            'area' => $area,
            'year' => $year,
            'target' => $target,
            'actual' => $actual,
            'unit' => $unit,
            'account_id' => $user['id'],
        ]);
        $created = $insert->fetch();
        $audit = $pdo->prepare('INSERT INTO audit_logs (account_id,action,entity,entity_id,details) VALUES (?,\'created\',\'institutional_scorecard\',?,?::jsonb)');
        $audit->execute([$user['id'], (int) $created['id'], json_encode(['indicator' => $indicator, 'academic_year' => $year], JSON_THROW_ON_ERROR)]);
        http_response_code(201);
        return ['scorecard' => $created];
    });
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET, POST');
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed.']);
    exit;
}

respond(function (): array {
    $pdo = db();
    $counts = [
        'faculty' => (int) $pdo->query('SELECT COUNT(*) FROM faculty')->fetchColumn(),
        'board_exam_records' => (int) $pdo->query('SELECT COUNT(*) FROM board_exam_records')->fetchColumn(),
        'accredited_programs' => (int) $pdo->query("SELECT COUNT(DISTINCT (program_id, campus_id)) FROM program_accreditations WHERE status = 'current'")->fetchColumn(),
        'open_kpi_requests' => (int) $pdo->query("SELECT COUNT(*) FROM kpi_requests WHERE status = 'open'")->fetchColumn(),
        'programs' => (int) $pdo->query('SELECT COUNT(*) FROM programs')->fetchColumn(),
    ];
    $scorecards = $pdo->query(
        'SELECT id, indicator, strategic_area, academic_year, target_value, actual_value, unit, updated_at
         FROM institutional_scorecards WHERE active = TRUE
         ORDER BY strategic_area, indicator, academic_year DESC'
    )->fetchAll();

    return ['counts' => $counts, 'scorecards' => $scorecards];
});
