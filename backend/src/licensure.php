<?php
declare(strict_types=1);

const LICENSURE_RESULTS = ['pending', 'passed', 'failed'];
const LICENSURE_PAGE_SIZE = 50;
const LICENSURE_STUDENTS = ' FROM licensure_students s
    JOIN programs p ON p.id = s.program_id JOIN departments d ON d.id = p.department_id';
const LICENSURE_ATTEMPTS = ' FROM licensure_attempts b
    JOIN licensure_students s ON s.id = b.student_id
    JOIN programs p ON p.id = s.program_id JOIN departments d ON d.id = p.department_id
    LEFT JOIN campuses c ON c.id = b.campus_id';
const LICENSURE_EXAM_COLUMNS = 'b.id, b.student_id, b.version, b.archived_at, b.exam_year, b.schedule, b.exam_date, b.exam_batch,
    b.exam_name, b.campus_id, b.student_email, b.enrollment_year, b.attempt_count, b.first_time::int AS first_time, b.result, b.percentile, c.name AS campus,
    b.examinee_number, (b.examinee_number IS NULL) AS examinee_number_missing,
    b.created_at, GREATEST(b.updated_at, s.updated_at) AS updated_at,
    s.student_number, s.full_name, s.academic_year, s.graduation_year, s.program_id,
    s.version AS student_version, s.planned_exam_year, s.planned_schedule,
    d.id AS department_id, d.name AS department, p.name AS program,
    split_part(p.name, \' — Major in \', 1) AS program_name,
    NULLIF(split_part(p.name, \' — Major in \', 2), \'\') AS major_name';
const LICENSURE_AUDIT_SCOPE = "l.entity IN ('licensure_student', 'licensure_attempt', 'licensure_import')
    OR (l.entity = 'board_exam_record' AND EXISTS (
        SELECT 1 FROM licensure_attempts b JOIN licensure_students s ON s.id = b.student_id
        WHERE b.legacy_record_id = l.entity_id AND (NOT s.is_demo OR ?)
    ))";

function licensure_text(mixed $value, string $label, int $length, bool $required = false): ?string
{
    if ($value === null) $value = '';
    if (!is_string($value) && !is_int($value)) throw new InvalidArgumentException("Enter a valid {$label}.");
    $value = trim((string) $value);
    if (!mb_check_encoding($value, 'UTF-8') || mb_strlen($value) > $length || preg_match('/[\x00-\x1F\x7F]/', $value)) {
        throw new InvalidArgumentException("Enter a valid {$label} of up to {$length} characters.");
    }
    if ($value === '' && $required) throw new InvalidArgumentException("Enter a {$label}.");
    return $value === '' ? null : $value;
}

function licensure_id(mixed $value, string $label, bool $required = false): ?int
{
    if (!$required && ($value === '' || $value === null)) return null;
    if ((!is_string($value) && !is_int($value)) || !preg_match('/^[1-9][0-9]*$/D', (string) $value)
        || !($id = filter_var($value, FILTER_VALIDATE_INT))) {
        throw new InvalidArgumentException("Choose a valid {$label}.");
    }
    return $id;
}

function licensure_year(mixed $value, string $label, bool $required = false): ?int
{
    if (!$required && ($value === '' || $value === null)) return null;
    if ((!is_string($value) && !is_int($value)) || !preg_match('/^\d{4}$/D', (string) $value)
        || (int) $value < 1900 || (int) $value > 2200) {
        throw new InvalidArgumentException("Enter a {$label} between 1900 and 2200.");
    }
    return (int) $value;
}

function licensure_query(PDO $pdo, string $sql, array $params = []): PDOStatement
{
    $statement = $pdo->prepare($sql);
    $statement->execute($params);
    return $statement;
}

function licensure_scope(array $filters, bool $attempts): array
{
    $conditions = [getenv('APP_DEMO_DATA') === '1' ? 'TRUE' : 'NOT s.is_demo'];
    $params = [];
    $equals = [
        'academic_year' => ['s.academic_year', licensure_text($filters['academic_year'] ?? null, 'academic year', 20)],
        'department_id' => ['d.id', licensure_id($filters['department_id'] ?? null, 'department')],
    ];
    $unknownYear = ($filters['exam_year'] ?? null) === 'unknown';
    $year = $unknownYear ? null : licensure_year($filters['exam_year'] ?? null, 'examination year');
    $schedule = licensure_text($filters['schedule'] ?? null, 'examination schedule', 120);
    if ($attempts) {
        $equals['campus_id'] = ['b.campus_id', licensure_id($filters['campus_id'] ?? null, 'campus')];
        $conditions[] = ($filters['archive'] ?? '') === 'archived' ? 'b.archived_at IS NOT NULL' : 'b.archived_at IS NULL';
        if ($unknownYear) $conditions[] = 'b.exam_year IS NULL';
        $equals['exam_year'] = ['b.exam_year', $year];
        $batch = licensure_id($filters['batch'] ?? $filters['exam_batch'] ?? null, 'examination batch');
        if ($batch !== null && $batch > 32767) throw new InvalidArgumentException('Choose a valid examination batch.');
        $equals['exam_batch'] = ['b.exam_batch', $batch];
        if ($schedule !== null) {
            $conditions[] = 'b.schedule_key = lower(?)';
            $params[] = $schedule;
        }
        $result = $filters['result'] ?? '';
        if ($result !== '' && !in_array($result, [...LICENSURE_RESULTS, 'absent'], true)) {
            throw new InvalidArgumentException('Choose a valid examination result.');
        }
        $equals['result'] = ['b.result', $result === '' ? null : $result];
    } elseif ($year !== null || $unknownYear || $schedule !== null) {
        $planned = $recorded = [];
        $examParams = [];
        if ($unknownYear) {
            $planned[] = 'FALSE';
            $recorded[] = 'b.exam_year IS NULL';
        }
        if ($year !== null) {
            $planned[] = 's.planned_exam_year = ?';
            $recorded[] = 'b.exam_year = ?';
            $examParams[] = $year;
        }
        if ($schedule !== null) {
            $planned[] = 'lower(s.planned_schedule) = lower(?)';
            $recorded[] = 'b.schedule_key = lower(?)';
            $examParams[] = $schedule;
        }
        $conditions[] = '((' . implode(' AND ', $planned) . ') OR EXISTS (
            SELECT 1 FROM licensure_attempts b WHERE b.student_id = s.id AND b.archived_at IS NULL AND ' . implode(' AND ', $recorded) . '))';
        $params = [...$examParams, ...$examParams];
    }
    $program = licensure_id($filters['program_id'] ?? null, 'program');
    if ($program !== null) {
        $campusMatch = $attempts ? ' AND choice.campus_id = b.campus_id' : '';
        $conditions[] = "(p.id = ? OR EXISTS (SELECT 1 FROM program_catalog_choices choice
            WHERE choice.choice_program_id = p.id AND choice.program_id = ?{$campusMatch}))";
        array_push($params, $program, $program);
    }
    foreach ($equals as [$column, $value]) {
        if ($value === null) continue;
        $conditions[] = "{$column} = ?";
        $params[] = $value;
    }
    $search = licensure_text($filters['q'] ?? null, 'search term', 180);
    if ($search !== null) {
        $examSearch = $attempts ? " OR strpos(lower(COALESCE(b.examinee_number, '')), lower(?)) > 0" : '';
        $conditions[] = "(strpos(lower(COALESCE(s.student_number, '')), lower(?)) > 0
            OR strpos(lower(s.full_name), lower(?)) > 0{$examSearch})";
        array_push($params, $search, $search);
        if ($attempts) $params[] = $search;
    }
    return [($attempts ? LICENSURE_ATTEMPTS : LICENSURE_STUDENTS) . ' WHERE ' . implode(' AND ', $conditions), $params];
}

function portal_catalog_choices(PDO $pdo): array
{
    return $pdo->query('SELECT x.campus_id, x.program_id, x.choice_program_id, x.major_name, x.exam_name, x.exam_source,
        p.name AS program, p.degree_level, p.department_id, c.name AS campus
        FROM program_catalog_choices x JOIN programs p ON p.id = x.program_id
        JOIN campuses c ON c.id = x.campus_id ORDER BY c.name, p.name, x.major_name')->fetchAll();
}

function licensure_lookups(PDO $pdo): array
{
    $visible = getenv('APP_DEMO_DATA') === '1' ? 'TRUE' : 'NOT s.is_demo';
    return [
        'catalog_choices' => portal_catalog_choices($pdo),
        'demo' => getenv('APP_DEMO_DATA') === '1',
        'departments' => $pdo->query('SELECT id, name FROM departments ORDER BY name')->fetchAll(),
        'programs' => $pdo->query('SELECT p.id, p.name, p.department_id, p.board_exam::int AS board_exam, d.name AS department
            FROM programs p JOIN departments d ON d.id = p.department_id ORDER BY d.name, p.name')->fetchAll(),
        'campuses' => array_map(static function (array $campus): array {
            $campus['program_ids'] = json_decode($campus['program_ids'], true, flags: JSON_THROW_ON_ERROR);
            return $campus;
        }, $pdo->query("SELECT c.id, c.name, COALESCE(json_agg(pc.program_id) FILTER (WHERE pc.program_id IS NOT NULL), '[]') AS program_ids
            FROM campuses c LEFT JOIN program_campuses pc ON pc.campus_id = c.id GROUP BY c.id ORDER BY c.name")->fetchAll()),
        'academic_years' => $pdo->query("SELECT DISTINCT s.academic_year FROM licensure_students s
            WHERE {$visible} ORDER BY s.academic_year DESC")->fetchAll(PDO::FETCH_COLUMN),
        'exam_periods' => $pdo->query("SELECT DISTINCT b.exam_year, b.exam_batch, b.schedule, b.program_id, b.campus_id
            FROM licensure_attempts b JOIN licensure_students s ON s.id = b.student_id
            WHERE b.archived_at IS NULL AND {$visible} ORDER BY b.exam_year DESC NULLS LAST, b.exam_batch, b.schedule")->fetchAll(),
        'schedules' => $pdo->query("SELECT exam_year, MIN(schedule) AS schedule FROM (
                SELECT b.exam_year, b.schedule FROM licensure_attempts b
                JOIN licensure_students s ON s.id = b.student_id WHERE b.archived_at IS NULL AND {$visible}
                UNION ALL
                SELECT s.planned_exam_year, s.planned_schedule FROM licensure_students s WHERE {$visible}
            ) periods WHERE exam_year IS NOT NULL OR schedule IS NOT NULL
            GROUP BY exam_year, lower(schedule) ORDER BY exam_year DESC NULLS LAST, schedule")->fetchAll(),
    ];
}

function licensure_totals_sql(): string
{
    return "COUNT(*) FILTER (WHERE b.result <> 'absent') AS takers,
        COUNT(*) FILTER (WHERE b.result = 'passed') AS passed,
        COUNT(*) FILTER (WHERE b.result = 'failed') AS failed,
        COUNT(*) FILTER (WHERE b.result = 'pending') AS pending,
        COUNT(DISTINCT CASE WHEN s.student_number IS NULL THEN 'legacy:' || s.id
            ELSE 'id:' || lower(btrim(s.student_number)) END) FILTER (WHERE b.result <> 'absent') AS unique_students,
        COUNT(*) AS records";
}

function licensure_rate(array $row): array
{
    foreach (['takers', 'passed', 'failed', 'pending', 'unique_students', 'records'] as $column) $row[$column] = (int) ($row[$column] ?? 0);
    $row['passing_rate'] = $row['takers'] === 0 ? null : round(100 * $row['passed'] / $row['takers'], 2);
    $row['provisional'] = $row['pending'] > 0;
    return $row;
}

function licensure_performance(PDO $pdo, array $filters): array
{
    [$scope, $params] = licensure_scope($filters, true);
    $totals = licensure_totals_sql();
    $metrics = ['overall' => [], 'department' => [], 'program' => [], 'campus' => [], 'program_campus' => [],
        'classification' => [], 'annual' => [], 'batch' => []];
    $statement = licensure_query($pdo, "SELECT
        CASE WHEN GROUPING(p.id, c.id) = 0 THEN 'program_campus'
             WHEN GROUPING(d.id) = 0 THEN 'department'
             WHEN GROUPING(p.id) = 0 THEN 'program'
             WHEN GROUPING(c.id) = 0 THEN 'campus'
             WHEN GROUPING(b.first_time) = 0 THEN 'classification'
             WHEN GROUPING(b.exam_batch) = 0 THEN 'batch'
             WHEN GROUPING(b.exam_year) = 0 THEN 'annual' ELSE 'overall' END AS category,
        COALESCE(CASE WHEN GROUPING(p.id, c.id) = 0 THEN p.name || ' · ' || COALESCE(c.name, 'Campus unspecified') END,
            p.name, d.name, c.name,
            CASE WHEN GROUPING(c.id) = 0 THEN 'Campus unspecified' END,
            CASE WHEN GROUPING(b.first_time) = 0 THEN CASE WHEN b.first_time THEN 'First-time takers' ELSE 'Repeaters' END END,
            CASE WHEN GROUPING(b.exam_batch) = 0 THEN COALESCE(b.exam_year::text, 'Year unspecified')
                || ' · ' || COALESCE('Batch ' || b.exam_batch, 'Batch unspecified') END,
            CASE WHEN GROUPING(b.exam_year) = 0 THEN COALESCE(b.exam_year::text, 'Year unspecified') END,
            'University-wide') AS label, d.name AS department, b.exam_year,
        {$totals}{$scope}
        GROUP BY GROUPING SETS ((), (d.id, d.name), (p.id, p.name, p.department_id, d.name), (c.id, c.name),
            (p.id, p.name, d.name, c.id, c.name), (b.first_time), (b.exam_year), (b.exam_year, b.exam_batch))
        ORDER BY b.exam_year ASC NULLS LAST, label", $params);
    foreach ($statement as $row) {
        $category = $row['category'];
        unset($row['category']);
        $metrics[$category][] = licensure_rate($row);
    }
    $metrics['overall'] = $metrics['overall'][0];
    $classifications = array_column($metrics['classification'], null, 'label');
    $metrics['classification'] = array_map(static fn ($label) => $classifications[$label] ?? licensure_rate([
        'label' => $label, 'department' => null, 'takers' => 0, 'passed' => 0, 'failed' => 0, 'pending' => 0,
    ]), ['First-time takers', 'Repeaters']);
    $previous = null;
    $year = (int) ($filters['exam_year'] ?? 0);
    if ($year > 1900 && $metrics['annual']) {
        [$previousScope, $previousParams] = licensure_scope(['exam_year' => $year - 1] + $filters, true);
        $previous = licensure_rate(licensure_query($pdo, "SELECT {$totals}{$previousScope}", $previousParams)->fetch())
            + ['exam_year' => $year - 1];
    }
    foreach ($metrics['annual'] as &$row) {
        $row['change_pp'] = $previous && $row['exam_year'] !== null && (int) $row['exam_year'] === (int) $previous['exam_year'] + 1
            && $row['passing_rate'] !== null && $previous['passing_rate'] !== null
            ? round(100 * ($row['passed'] / $row['takers'] - $previous['passed'] / $previous['takers']), 2) : null;
        $row['change_provisional'] = $row['change_pp'] !== null && ($row['provisional'] || $previous['provisional']);
        $previous = $row;
    }
    unset($row);
    return $metrics;
}

function licensure_activity(PDO $pdo, int $offset = 0, int $limit = LICENSURE_PAGE_SIZE): array
{
    $scope = LICENSURE_AUDIT_SCOPE;
    $rows = licensure_query($pdo, "SELECT l.id, l.action, l.entity, l.entity_id, l.created_at,
        a.display_name, l.details->>'rows' AS affected_rows, l.details->>'mode' AS import_mode
        FROM audit_logs l LEFT JOIN accounts a ON a.id = l.account_id WHERE {$scope}
        ORDER BY l.id DESC LIMIT {$limit} OFFSET {$offset}", [getenv('APP_DEMO_DATA') === '1' ? 'true' : 'false']);
    return $rows->fetchAll();
}

function licensure_records(PDO $pdo, string $view, array $filters, ?int $page): PDOStatement
{
    $attempts = $view === 'attempts';
    [$scope, $params] = licensure_scope($filters, $attempts);
    $columns = $attempts ? LICENSURE_EXAM_COLUMNS : 's.id, s.version, s.student_number, s.full_name, s.program_id,
        s.academic_year, s.graduation_year, s.planned_exam_year, s.planned_schedule, d.id AS department_id,
        d.name AS department, p.name AS program';
    $order = $attempts ? 'b.exam_year DESC NULLS LAST, b.schedule, lower(s.full_name), b.id'
        : 's.academic_year DESC, lower(s.full_name), s.id';
    $sortable = ['name' => 'lower(s.full_name)', 'program' => 'lower(p.name)', 'academic_year' => 's.academic_year',
        'graduation_year' => 's.graduation_year'];
    if ($attempts) $sortable += ['exam_year' => 'b.exam_year', 'examinee_number' => 'lower(b.examinee_number)',
        'result' => 'b.result', 'updated_at' => 'GREATEST(b.updated_at, s.updated_at)'];
    $sort = $filters['sort'] ?? '';
    if (is_string($sort) && isset($sortable[$sort])) {
        $direction = ($filters['direction'] ?? 'asc') === 'desc' ? 'DESC' : 'ASC';
        $order = "{$sortable[$sort]} {$direction} NULLS LAST, {$order}";
    }
    $window = $page === null ? '' : ' LIMIT ' . (LICENSURE_PAGE_SIZE + 1) . ' OFFSET ' . (($page - 1) * LICENSURE_PAGE_SIZE);
    return licensure_query($pdo, "SELECT {$columns}{$scope} ORDER BY {$order}{$window}", $params);
}

function licensure_schedules(PDO $pdo, array $filters, int $limit, int $offset = 0, bool $pendingOnly = false): array
{
    [$scope, $params] = licensure_scope($filters, true);
    $totals = licensure_totals_sql();
    $having = $pendingOnly ? " HAVING COUNT(*) FILTER (WHERE b.result = 'pending') > 0" : '';
    return licensure_query($pdo, "SELECT d.id AS department_id, d.name AS department, p.id AS program_id,
        p.name AS program, b.campus_id, c.name AS campus, b.exam_year, MIN(b.schedule) AS schedule, {$totals}{$scope}
        GROUP BY d.id, p.id, b.campus_id, c.name, b.exam_year, b.schedule_key{$having}
        ORDER BY b.exam_year DESC NULLS LAST, d.name, p.name, schedule
        LIMIT {$limit} OFFSET {$offset}", $params)->fetchAll();
}

function licensure_operations(PDO $pdo, array $filters): array
{
    [$studentScope, $studentParams] = licensure_scope($filters, false);
    [$attemptScope, $attemptParams] = licensure_scope($filters, true);
    $totals = licensure_totals_sql();
    return [
        'annual_records' => (int) licensure_query($pdo, 'SELECT COUNT(*)' . $studentScope, $studentParams)->fetchColumn(),
        'exam' => licensure_rate(licensure_query($pdo, "SELECT {$totals}{$attemptScope}", $attemptParams)->fetch()),
        'pending_schedules' => licensure_schedules($pdo, $filters, 5, pendingOnly: true),
    ];
}
