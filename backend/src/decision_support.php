<?php
declare(strict_types=1);

require_once __DIR__ . '/board_exam_directory.php';

function decision_support_drafts(PDO $pdo, ?int $selectedYear): array
{
    $qualificationYear = 'COALESCE(EXTRACT(YEAR FROM q.graduation_date), q.year_completed)';
    $yearStart = $selectedYear === null ? null : "make_date({$selectedYear}, 1, 1)";
    $yearEnd = $selectedYear === null ? null : "make_date({$selectedYear}, 12, 31)";
    $facultyYearCondition = $selectedYear === null ? 'TRUE' : "(
        f.application_date BETWEEN {$yearStart} AND {$yearEnd}
        OR EXISTS (SELECT 1 FROM faculty_qualifications q WHERE q.faculty_id = f.id AND {$qualificationYear} = {$selectedYear})
    )";
    $qualificationYearCondition = $selectedYear === null ? '' : "AND {$qualificationYear} <= {$selectedYear}";
    $requestYearCondition = $selectedYear === null ? 'TRUE' : "r.academic_year ~ '(^|[^0-9]){$selectedYear}([^0-9]|$)'";
    $requestRecipients = BOARD_EXAM_REQUEST_RECIPIENTS_SQL;
    $requestProgramScope = BOARD_EXAM_REQUEST_PROGRAM_SCOPE_SQL;
    $today = "(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date";
    $studentRequestYearCondition = $selectedYear === null ? ''
        : "WHERE r.created_at >= {$yearStart}::timestamp AT TIME ZONE 'Asia/Manila'
            AND r.created_at < make_date({$selectedYear} + 1, 1, 1)::timestamp AT TIME ZONE 'Asia/Manila'";
    // A record with only one boundary can document that year, but gives no evidence for other years.
    $accreditationYearCondition = $selectedYear === null ? '' : "AND (
        COALESCE(a.valid_from, a.valid_until) <= {$yearEnd}
        AND COALESCE(a.valid_until, a.valid_from) >= {$yearStart}
    )";
    $boardExamScope = board_exam_outcome_scope();
    $boardExamYearCondition = $selectedYear === null ? '' : "AND b.graduation_year = {$selectedYear}";
    $catalogOfferings = $selectedYear === null ? 'UNION SELECT program_id, campus_id FROM program_campuses' : '';

    // Use one database snapshot for counts and previews, so they agree when records change.
    $summary = $pdo->query("
        WITH faculty_profiles AS (
            SELECT f.id, f.full_name, f.department_id FROM faculty f
            WHERE {$facultyYearCondition}
        ), qualification_gaps AS (
            SELECT f.id, f.full_name, f.department_id FROM faculty_profiles f
            WHERE NOT EXISTS (
                SELECT 1 FROM faculty_qualifications q
                WHERE q.faculty_id = f.id {$qualificationYearCondition}
            )
        ), requests AS (
            SELECT r.id, r.title, r.academic_year, r.due_date, r.status, recipient.id AS department_id, recipient.name AS department
            FROM kpi_requests r {$requestRecipients} WHERE {$requestProgramScope} AND {$requestYearCondition}
        ), open_requests AS (
            SELECT *, due_date < {$today} AS overdue FROM requests WHERE status = 'open'
        ), student_submissions AS (
            SELECT s.id, s.college_code, s.status, s.updated_at, r.title
            FROM vp_student_submissions s JOIN vp_student_requests r ON r.id = s.request_id
            {$studentRequestYearCondition}
        ), pending_submissions AS (
            SELECT * FROM student_submissions WHERE status = 'pending_review'
        ), accreditation_records AS (
            SELECT a.program_id, a.campus_id, a.status, a.valid_from, a.valid_until FROM program_accreditations a
            WHERE a.status <> 'planned' {$accreditationYearCondition}
        ), documented_offerings AS (
            SELECT program_id, campus_id FROM accreditation_records
            UNION
            SELECT b.program_id, b.campus_id
            FROM board_exam_records b JOIN kpi_requests r ON r.id = b.request_id
            WHERE b.review_status IN ('legacy', 'approved') AND {$boardExamScope} {$boardExamYearCondition}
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
            (SELECT COUNT(*) FROM requests) AS request_count,
            (SELECT COUNT(*) FROM open_requests) AS open_request_count,
            (SELECT COUNT(*) FROM open_requests WHERE overdue) AS overdue_request_count,
            (SELECT json_agg(preview) FROM (
                SELECT concat(id, ':', department_id) AS id, title AS label,
                    concat_ws(' · ', department, academic_year, CASE WHEN overdue THEN 'Overdue since ' || due_date::text
                        ELSE COALESCE('Due ' || due_date::text, 'No due date') END) AS detail
                FROM open_requests
                ORDER BY due_date NULLS LAST, lower(title), open_requests.id, department_id LIMIT 10
            ) preview) AS request_preview,
            (SELECT COUNT(*) FROM student_submissions) AS student_submission_count,
            (SELECT COUNT(*) FROM pending_submissions) AS pending_submission_count,
            (SELECT json_agg(preview) FROM (
                SELECT id, title AS label, college_code AS detail FROM pending_submissions
                ORDER BY updated_at, id LIMIT 10
            ) preview) AS submission_preview,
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
    $requestCount = (int) $summary['request_count'];
    $openRequests = (int) $summary['open_request_count'];
    $overdueRequests = (int) $summary['overdue_request_count'];
    $studentSubmissionCount = (int) $summary['student_submission_count'];
    $pendingSubmissions = (int) $summary['pending_submission_count'];
    $offeringCount = (int) $summary['offering_count'];
    $accreditationGaps = (int) $summary['accreditation_gap_count'];

    $qualificationFinding = $selectedYear === null
        ? "{$qualificationGaps} of {$facultyCount} faculty profiles have no recorded qualification."
        : "{$qualificationGaps} of {$facultyCount} faculty profiles documented in {$selectedYear} have no qualification with a completion year on or before {$selectedYear}.";

    return [
        [
            'id' => 'student-submissions',
            'title' => 'Student submissions awaiting VPAA review',
            'affected_count' => $pendingSubmissions,
            'total_count' => $studentSubmissionCount,
            'state' => $studentSubmissionCount === 0 ? 'no-data' : ($pendingSubmissions > 0 ? 'attention' : 'clear'),
            'destination' => 'student-requests',
            'scope' => 'Student requests use the calendar year they were issued. Submission statuses reflect the current review queue.',
            'finding' => $studentSubmissionCount === 0
                ? 'No CET or CTE student requests were issued in this period.'
                : "{$pendingSubmissions} of {$studentSubmissionCount} requested college submissions are pending VPAA review.",
            'action' => 'Open VP Student Requests and review the oldest pending submission against the original instructions.',
            'records' => json_decode($summary['submission_preview'] ?? '[]', true, flags: JSON_THROW_ON_ERROR),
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
            'id' => 'kpi-requests',
            'title' => 'Board exam request follow-up',
            'affected_count' => $openRequests,
            'total_count' => $requestCount,
            'overdue_count' => $overdueRequests,
            'state' => $requestCount === 0 ? 'no-data' : ($openRequests > 0 ? 'attention' : 'clear'),
            'destination' => 'assignments',
            'scope' => 'Board exam requests use their recorded academic year. Open and overdue counts reflect their current status.',
            'finding' => $requestCount === 0
                ? 'No board exam requests are recorded for this period.'
                : "{$openRequests} of {$requestCount} board exam requests remain open. {$overdueRequests} are overdue.",
            'action' => $overdueRequests > 0
                ? 'Check the oldest overdue request for received records, then follow up with its assigned college if records are still outstanding.'
                : 'Check the open assignments for due dates and confirm submission status with the assigned colleges.',
            'records' => json_decode($summary['request_preview'] ?? '[]', true, flags: JSON_THROW_ON_ERROR),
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
    $priority = ['student-submissions' => 0, 'accreditation' => 2, 'faculty-qualifications' => 3, 'kpi-requests' => 4];
    foreach ($drafts as $draft) {
        if ($draft['state'] !== 'attention') continue;
        if (($draft['overdue_count'] ?? 0) > 0) $priority[$draft['id']] = 1;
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
        . 'Set lead_finding to the selected finding that should open the summary. Give priority to pending VPAA reviews and overdue requests. '
        . 'For each selected finding, choose one suggested check from its supplied action options. '
        . 'Prefer checking individual records for isolated issues and checking the workflow for larger backlogs, when applicable. '
        . 'Respect the distinction between a current review queue and a historical record check. '
        . 'University staff verify source records and make official decisions.';

    $observations = [];
    $actions = [];
    $properties = ['lead_finding' => ['type' => 'string', 'enum' => array_keys($recommendations)]];
    foreach ($drafts as $draft) {
        $id = $draft['id'];
        if (!isset($recommendations[$id])) continue;

        $options = ['review-record' => $draft['action']];
        $options['check-coverage'] = match ($id) {
            'student-submissions' => 'Group pending submissions by college and check each against the request instructions. Record missing items before making review decisions.',
            'kpi-requests' => ($draft['overdue_count'] ?? 0) > 0
                ? 'Compare overdue assignments with the records already received. Follow up with the responsible colleges on assignments that still need records.'
                : 'Group open assignments by college. Verify received records and confirm due dates for assignments with missing deadlines.',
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
