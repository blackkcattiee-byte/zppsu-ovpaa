<?php
declare(strict_types=1);

require_once __DIR__ . '/licensure.php';

function decision_support_drafts(PDO $pdo, ?int $selectedYear): array
{
    $qualificationYear = 'q.year_completed';
    $yearStart = $selectedYear === null ? null : "make_date({$selectedYear}, 1, 1)";
    $yearEnd = $selectedYear === null ? null : "make_date({$selectedYear}, 12, 31)";
    $facultyYearCondition = $selectedYear === null ? '' : "AND (
        f.application_date BETWEEN {$yearStart} AND {$yearEnd}
        OR EXISTS (SELECT 1 FROM faculty_qualifications q WHERE q.faculty_id = f.id AND {$qualificationYear} = {$selectedYear})
    )";
    $qualificationYearCondition = $selectedYear === null ? '' : "AND {$qualificationYear} <= {$selectedYear}";
    // A record with only one boundary can document that year, but gives no evidence for other years.
    $accreditationYearCondition = $selectedYear === null ? '' : "AND (
        COALESCE(a.valid_from, a.valid_until) <= {$yearEnd}
        AND COALESCE(a.valid_until, a.valid_from) >= {$yearStart}
    )";
    $boardExamScope = getenv('APP_DEMO_DATA') === '1' ? 'TRUE' : 'NOT s.is_demo';
    $boardExamYearCondition = $selectedYear === null ? '' : "AND s.graduation_year = {$selectedYear}";
    $catalogOfferings = $selectedYear === null ? 'UNION SELECT program_id, campus_id FROM program_campuses' : '';

    // Use one database snapshot for counts and previews, so they agree when records change.
    $summary = $pdo->query("
        WITH faculty_profiles AS (
            SELECT f.id, f.full_name, f.department_id FROM faculty f
            WHERE TRUE {$facultyYearCondition}
        ), qualification_gaps AS (
            SELECT f.id, f.full_name, f.department_id FROM faculty_profiles f
            WHERE NOT EXISTS (
                SELECT 1 FROM faculty_qualifications q
                WHERE q.faculty_id = f.id {$qualificationYearCondition}
            )
        ), accreditation_records AS (
            SELECT a.program_id, a.campus_id, a.status, a.valid_from, a.valid_until FROM program_accreditations a
            WHERE a.status <> 'planned' {$accreditationYearCondition}
        ), documented_offerings AS (
            SELECT program_id, campus_id FROM accreditation_records
            UNION
            SELECT b.program_id, b.campus_id
            FROM licensure_attempts b JOIN licensure_students s ON s.id = b.student_id
            WHERE b.campus_id IS NOT NULL AND b.archived_at IS NULL AND {$boardExamScope} {$boardExamYearCondition}
            {$catalogOfferings}
        ), accreditation_gaps AS (
            SELECT pc.program_id, pc.campus_id
            FROM documented_offerings pc
            WHERE NOT EXISTS (
                SELECT 1 FROM accreditation_records a
                WHERE a.program_id = pc.program_id AND a.campus_id = pc.campus_id
                    AND (a.status = 'current' OR (a.status = 'expired' AND (a.valid_from IS NOT NULL OR a.valid_until IS NOT NULL)))
            )
        )
        SELECT
            (SELECT COUNT(*) FROM faculty_profiles) AS faculty_count,
            (SELECT COUNT(*) FROM qualification_gaps) AS qualification_gap_count,
            (SELECT json_agg(preview) FROM (
                SELECT f.id, f.full_name AS label, d.name AS detail
                FROM qualification_gaps f JOIN departments d ON d.id = f.department_id
                ORDER BY lower(f.full_name), f.id LIMIT 10
            ) preview) AS faculty_preview,
            (SELECT COUNT(*) FROM documented_offerings) AS offering_count,
            (SELECT COUNT(*) FROM accreditation_gaps) AS accreditation_gap_count,
            (SELECT json_agg(preview) FROM (
                SELECT concat(g.program_id, ':', g.campus_id) AS id, p.name AS label, c.name AS detail
                FROM accreditation_gaps g
                JOIN programs p ON p.id = g.program_id
                JOIN campuses c ON c.id = g.campus_id
                ORDER BY lower(p.name), lower(c.name), g.program_id, g.campus_id LIMIT 10
            ) preview) AS accreditation_preview
    ")->fetch();

    $facultyCount = (int) $summary['faculty_count'];
    $qualificationGaps = (int) $summary['qualification_gap_count'];
    $offeringCount = (int) $summary['offering_count'];
    $accreditationGaps = (int) $summary['accreditation_gap_count'];

    $qualificationFinding = $selectedYear === null
        ? "{$qualificationGaps} of {$facultyCount} faculty profiles have no recorded qualification."
        : "{$qualificationGaps} of {$facultyCount} faculty profiles documented in {$selectedYear} have no qualification with a completion year on or before {$selectedYear}.";

    $metrics = licensure_performance($pdo, ['exam_year' => $selectedYear]);
    $total = $metrics['overall']['takers'];
    $pending = $metrics['overall']['pending'];
    $pendingPrograms = array_values(array_filter($metrics['program'], static fn ($row) => $row['pending'] > 0));
    $declining = array_values(array_filter($metrics['annual'], static fn ($row) => $row['change_pp'] < 0 && !$row['change_provisional']));
    $comparable = array_filter($metrics['annual'], static fn ($row) => $row['change_pp'] !== null && !$row['change_provisional']);

    return [
        [
            'id' => 'licensure-pending',
            'title' => 'Pending licensure results',
            'affected_count' => $pending,
            'total_count' => $total,
            'state' => $total === 0 ? 'no-data' : ($pending > 0 ? 'attention' : 'clear'),
            'destination' => 'board-exams',
            'scope' => 'Licensure results are grouped by examination year.',
            'finding' => $total === 0 ? 'No examination takers are recorded for this period.'
                : "{$pending} of {$total} examination results are pending.",
            'action' => 'Review the pending results with LEMU before using the provisional passing percentage in reports.',
            'records' => array_map(static fn ($row) => [
                'id' => $row['department'] . ':' . $row['label'], 'label' => $row['label'],
                'detail' => $row['department'] . ' · ' . $row['pending'] . ' pending',
            ], array_slice($pendingPrograms, 0, 10)),
        ],
        [
            'id' => 'faculty-qualifications',
            'title' => 'Faculty qualification coverage',
            'affected_count' => $qualificationGaps,
            'total_count' => $facultyCount,
            'state' => $facultyCount === 0 ? 'no-data' : ($qualificationGaps > 0 ? 'attention' : 'clear'),
            'destination' => 'faculty',
            'scope' => $selectedYear === null ? 'Faculty coverage uses all profiles and qualifications on file.'
                : 'Faculty coverage uses profiles with an application or qualification completion recorded in the selected year.',
            'finding' => $facultyCount === 0
                ? ($selectedYear === null ? 'No faculty profiles are available to review.' : "No faculty applications or qualification completions are dated {$selectedYear}.")
                : $qualificationFinding,
            'action' => $selectedYear === null
                ? 'Check the affected profiles against verified qualification records.'
                : 'Verify completion years for qualifications relevant to this reporting period.',
            'records' => json_decode($summary['faculty_preview'] ?? '[]', true, flags: JSON_THROW_ON_ERROR),
        ],
        [
            'id' => 'licensure-trend',
            'title' => 'Annual licensure performance decreases',
            'affected_count' => count($declining),
            'total_count' => count($comparable),
            'state' => !$comparable ? 'no-data' : ($declining ? 'attention' : 'clear'),
            'destination' => 'reports',
            'scope' => 'Year-to-year comparisons use consecutive examination years with finalized results.',
            'finding' => !$comparable ? 'There are no finalized consecutive-year comparisons for this period.'
                : count($declining) . ' of ' . count($comparable) . ' annual comparisons show a lower passing percentage.',
            'action' => 'Review taker counts and changes by program and taker classification before making decisions.',
            'records' => array_map(static fn ($row) => [
                'id' => $row['exam_year'], 'label' => $row['label'],
                'detail' => abs($row['change_pp']) . ' percentage point decrease',
            ], array_slice($declining, 0, 10)),
        ],
        [
            'id' => 'accreditation',
            'title' => 'Accreditation record coverage',
            'affected_count' => $accreditationGaps,
            'total_count' => $offeringCount,
            'state' => $offeringCount === 0 ? 'no-data' : ($accreditationGaps > 0 ? 'attention' : 'clear'),
            'destination' => 'accreditation',
            'scope' => $selectedYear === null ? 'Accreditation coverage uses catalog offerings and offerings documented in accreditation or board exam records.'
                : 'Accreditation coverage uses campus offerings documented by accreditation dates or board exam graduation records for the selected year.',
            'finding' => $offeringCount === 0
                ? ($selectedYear === null ? 'No program offerings by campus are recorded.' : "No campus offerings are documented by accreditation or board exam records for {$selectedYear}.")
                : ($selectedYear === null
                    ? "{$accreditationGaps} of {$offeringCount} campus offerings have no current or dated historical accreditation on file."
                    : "{$accreditationGaps} of {$offeringCount} campus offerings documented in {$selectedYear} have no qualifying accreditation dated within or overlapping that year."),
            'action' => 'Confirm the affected program and campus records with IQA before reporting accreditation status.',
            'records' => json_decode($summary['accreditation_preview'] ?? '[]', true, flags: JSON_THROW_ON_ERROR),
        ],
    ];
}

function decision_support_ai_available(): bool
{
    return function_exists('curl_init') && trim((string) getenv('GEMINI_API_KEY')) !== '';
}

function decision_support_recommendations(array $drafts): array
{
    $recommendations = [];
    $priority = ['licensure-pending' => 0, 'licensure-trend' => 1, 'accreditation' => 2, 'faculty-qualifications' => 3];
    foreach ($drafts as $draft) {
        if ($draft['state'] !== 'attention') continue;
        $recommendations[$draft['id']] = [
            'rule_id' => $draft['id'],
            'title' => $draft['title'],
            'evidence' => $draft['finding'],
            'action' => $draft['action'],
            'destination' => $draft['destination'],
        ];
    }
    uksort($recommendations, static fn (string $left, string $right): int => $priority[$left] <=> $priority[$right]);
    return $recommendations;
}

function decision_support_parse_briefing(string $raw, array $recommendations, array $actions): ?array
{
    $candidate = json_decode($raw, true)['candidates'][0] ?? [];
    if (($candidate['finishReason'] ?? '') !== 'STOP') return null;

    $text = '';
    foreach ($candidate['content']['parts'] ?? [] as $part) {
        if (empty($part['thought']) && is_string($part['text'] ?? null)) $text .= $part['text'];
    }
    $choices = json_decode($text);
    if (!$choices instanceof stdClass || count(get_object_vars($choices)) !== count($recommendations) + 1) {
        return null;
    }
    $lead = $choices->lead_finding ?? null;
    if (!is_string($lead) || !isset($recommendations[$lead])) return null;

    $briefing = [];
    foreach ($recommendations as $id => $recommendation) {
        $choice = $choices->{$id} ?? null;
        if (!is_string($choice) || !isset($actions[$id][$choice])) {
            return null;
        }
        $briefing[] = [...$recommendation, 'action' => $actions[$id][$choice]];
    }
    $summaryOrder = [$recommendations[$lead]];
    foreach ($recommendations as $id => $recommendation) {
        if ($id !== $lead) $summaryOrder[] = $recommendation;
    }
    return [
        'summary' => implode(' ', array_column($summaryOrder, 'evidence')),
        'recommendations' => $briefing,
    ];
}

function decision_support_briefing(array $drafts, array $recommendations, ?int $selectedYear): ?array
{
    $instructions = 'Prepare a briefing on the findings selected by university staff for the reporting period. '
        . 'Set lead_finding to the selected finding that should open the summary. Consider pending licensure outcomes and finalized year-to-year performance changes. '
        . 'For each selected finding, choose one suggested check from its supplied action options. '
        . 'Prefer checking individual records for isolated issues and checking the workflow for larger backlogs, when applicable. '
        . 'Treat passing percentages with pending results as provisional. '
        . 'University staff verify source records and make official decisions.';

    $observations = [];
    $actions = [];
    $properties = ['lead_finding' => ['type' => 'string', 'enum' => array_keys($recommendations)]];
    foreach ($drafts as $draft) {
        $id = $draft['id'];
        if (!isset($recommendations[$id])) continue;

        $options = ['review-record' => $draft['action']];
        $options['check-coverage'] = match ($id) {
            'licensure-pending' => 'Ask LEMU to reconcile programs with the most pending results against the verified examination results.',
            'licensure-trend' => 'Compare program passing percentages and the mix of first-time takers and repeaters across both years.',
            'faculty-qualifications' => 'Ask IQA to reconcile the flagged profiles with verified qualification records and confirm any missing completion years.',
            'accreditation' => 'Ask IQA to reconcile the flagged program and campus pairs with accreditation documents and check the recorded validity dates.',
        };
        $actions[$id] = $options;
        $properties[$id] = ['type' => 'string', 'enum' => array_keys($options)];
        $observations[$id] = array_intersect_key($draft, array_flip([
            'title', 'finding', 'scope', 'affected_count', 'total_count', 'overdue_count',
        ])) + ['action_options' => $options];
    }

    $model = trim((string) getenv('GEMINI_MODEL')) ?: 'gemini-3.1-flash-lite';
    if (str_starts_with($model, 'models/')) $model = substr($model, strlen('models/'));
    $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent';
    $request = curl_init($url);
    if ($request === false) return null;

    curl_setopt_array($request, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 25,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'x-goog-api-key: ' . trim((string) getenv('GEMINI_API_KEY')),
        ],
        CURLOPT_POSTFIELDS => json_encode([
            'systemInstruction' => ['parts' => [['text' => $instructions]]],
            'contents' => [[
                'role' => 'user',
                'parts' => [['text' => json_encode([
                    'reporting_scope' => $selectedYear ?? 'All years',
                    'observations' => $observations,
                ], JSON_THROW_ON_ERROR)]],
            ]],
            'generationConfig' => [
                'maxOutputTokens' => 2048,
                'responseMimeType' => 'application/json',
                'responseJsonSchema' => [
                    'type' => 'object',
                    'properties' => $properties,
                    'required' => array_keys($properties),
                    'additionalProperties' => false,
                ],
            ],
        ], JSON_THROW_ON_ERROR),
    ]);

    $raw = curl_exec($request);
    $status = curl_getinfo($request, CURLINFO_HTTP_CODE);
    $curlError = curl_errno($request);
    curl_close($request);
    if (!is_string($raw) || $status !== 200) {
        error_log("Decision support Gemini request failed (HTTP {$status}, cURL {$curlError}).");
        return null;
    }

    $briefing = decision_support_parse_briefing($raw, $recommendations, $actions);
    if ($briefing === null) error_log('Decision support Gemini response did not contain valid action choices.');
    return $briefing;
}
