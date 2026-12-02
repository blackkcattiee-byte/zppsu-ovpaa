<?php
declare(strict_types=1);

function decision_support_drafts(PDO $pdo, ?int $selectedYear): array
{
    $qualificationYearCondition = $selectedYear === null ? '' : ' AND q.year_completed=' . $selectedYear;
    $requestYearCondition = $selectedYear === null ? 'TRUE' : "academic_year ~ '(^|[^0-9]){$selectedYear}([^0-9]|$)'";
    $accreditationCondition = $selectedYear === null
        ? "a.status = 'current'"
        : "a.status <> 'planned'
            AND (a.valid_from IS NULL OR a.valid_from <= make_date({$selectedYear}, 12, 31))
            AND (a.valid_until IS NULL OR a.valid_until >= make_date({$selectedYear}, 1, 1))";

    // Use one database snapshot for counts and previews, so they agree when records change.
    $summary = $pdo->query("
        WITH faculty_profiles AS (
            SELECT f.id, f.full_name, f.department_id FROM faculty f
        ), qualification_gaps AS (
            SELECT f.id, f.full_name, f.department_id FROM faculty_profiles f
            WHERE NOT EXISTS (
                SELECT 1 FROM faculty_qualifications q
                WHERE q.faculty_id = f.id{$qualificationYearCondition}
            )
        ), requests AS (
            SELECT id, title, academic_year, due_date, status
            FROM kpi_requests WHERE {$requestYearCondition}
        ), open_requests AS (
            SELECT * FROM requests WHERE status = 'open'
        ), accreditation_gaps AS (
            SELECT pc.program_id, pc.campus_id
            FROM program_campuses pc
            WHERE NOT EXISTS (
                SELECT 1 FROM program_accreditations a
                WHERE a.program_id = pc.program_id AND a.campus_id = pc.campus_id
                    AND {$accreditationCondition}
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
            (SELECT json_agg(preview) FROM (
                SELECT id, title AS label,
                    concat_ws(' · ', academic_year, COALESCE('Due ' || due_date::text, 'No due date')) AS detail
                FROM open_requests
                ORDER BY due_date NULLS LAST, lower(title), id LIMIT 10
            ) preview) AS request_preview,
            (SELECT COUNT(*) FROM program_campuses) AS offering_count,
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
    $offeringCount = (int) $summary['offering_count'];
    $accreditationGaps = (int) $summary['accreditation_gap_count'];

    $qualificationFinding = $selectedYear === null
        ? "{$qualificationGaps} of {$facultyCount} faculty profiles have no recorded qualification."
        : "{$qualificationGaps} of {$facultyCount} faculty profiles have no qualification recorded with a {$selectedYear} completion year.";
    $accreditationPeriod = $selectedYear === null ? 'current accreditation record' : "accreditation record covering any part of {$selectedYear}";

    return [
        [
            'id' => 'faculty-qualifications',
            'title' => 'Faculty qualification coverage',
            'affected_count' => $qualificationGaps,
            'total_count' => $facultyCount,
            'state' => $facultyCount === 0 ? 'no-data' : ($qualificationGaps > 0 ? 'attention' : 'clear'),
            'destination' => 'faculty',
            'finding' => $facultyCount === 0 ? 'No faculty profiles are available to review.' : $qualificationFinding,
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
            'state' => $requestCount === 0 ? 'no-data' : ($openRequests > 0 ? 'attention' : 'clear'),
            'destination' => 'assignments',
            'finding' => $requestCount === 0
                ? 'No board exam requests are recorded for this period.'
                : "{$openRequests} of {$requestCount} board exam requests remain open.",
            'action' => 'Check due dates and submissions first, then follow up with units that still owe records.',
            'records' => json_decode($summary['request_preview'] ?? '[]', true, flags: JSON_THROW_ON_ERROR),
        ],
        [
            'id' => 'accreditation',
            'title' => 'Accreditation record coverage',
            'affected_count' => $accreditationGaps,
            'total_count' => $offeringCount,
            'state' => $offeringCount === 0 ? 'no-data' : ($accreditationGaps > 0 ? 'attention' : 'clear'),
            'destination' => 'accreditation',
            'finding' => $offeringCount === 0
                ? 'No program offerings by campus are recorded.'
                : "{$accreditationGaps} of {$offeringCount} program and campus combinations have no {$accreditationPeriod}.",
            'action' => 'Confirm the affected program and campus records with IQA before reporting accreditation status.',
            'records' => json_decode($summary['accreditation_preview'] ?? '[]', true, flags: JSON_THROW_ON_ERROR),
        ],
    ];
}

function decision_support_ai_available(): bool
{
    return function_exists('curl_init') && trim((string) getenv('GEMINI_API_KEY')) !== '';
}

function decision_support_briefing(array $drafts, ?int $selectedYear): ?string
{
    $instructions = 'Write a concise plain-text briefing for a university VPAA reviewer. '
        . 'Use the supplied observations and reporting scope as the sole evidence. '
        . 'Suggest up to three specific verification or follow-up steps in priority order, with a brief reason for each. '
        . 'Do not invent facts, deadlines, comparisons, or trends. A missing record is a data gap, not proof of an actual deficiency. '
        . 'If a count is zero, do not manufacture an issue. Recommend human review only. Use no Markdown.';

    $model = trim((string) getenv('GEMINI_MODEL')) ?: 'gemini-3.1-flash-lite';
    $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent';
    $request = curl_init($url);
    if ($request === false) return null;

    $observations = array_map(
        static fn(array $draft): array => array_intersect_key($draft, array_flip(['title', 'finding', 'action'])),
        $drafts
    );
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
                'maxOutputTokens' => 500,
                'responseMimeType' => 'text/plain',
            ],
        ], JSON_THROW_ON_ERROR),
    ]);

    $raw = curl_exec($request);
    $status = curl_getinfo($request, CURLINFO_HTTP_CODE);
    curl_close($request);
    if (!is_string($raw) || $status !== 200) {
        error_log('Decision support Gemini request failed (HTTP ' . $status . ').');
        return null;
    }

    $response = json_decode($raw, true);
    $candidate = $response['candidates'][0] ?? [];
    if (($candidate['finishReason'] ?? '') !== 'STOP') return null;

    $text = [];
    foreach ($candidate['content']['parts'] ?? [] as $part) {
        if (empty($part['thought']) && is_string($part['text'] ?? null)) $text[] = $part['text'];
    }
    $briefing = trim(implode('', $text));
    return $briefing === '' ? null : $briefing;
}
