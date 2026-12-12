<?php
declare(strict_types=1);

// Reviewed submissions follow the request year. Historical rows retain their recorded year.
const BOARD_EXAM_REPORTING_YEAR_SQL = "COALESCE(
    CASE WHEN b.review_status <> 'legacy' THEN SUBSTRING(r.academic_year FROM '\\m[0-9]{4}\\M')::int END,
    b.graduation_year
)";

// Older requests can target all eligible programs, or specify a program without a department.
const BOARD_EXAM_REQUEST_RECIPIENTS_SQL = "
    JOIN departments recipient
      ON recipient.name IN ('College of Engineering and Technology', 'College of Teacher Education')
     AND (r.department_id IS NULL OR r.department_id = recipient.id)
    LEFT JOIN programs rp ON rp.id = r.program_id";
const BOARD_EXAM_REQUEST_PROGRAM_SCOPE_SQL = '(r.program_id IS NULL OR (rp.board_exam AND rp.department_id = recipient.id))';

function board_exam_request_rows(
    PDO $pdo,
    ?string $department = null,
    ?int $year = null,
    ?int $requestId = null,
    int $recipientId = 0,
    ?int $openPreviewLimit = null
): array {
    $conditions = [BOARD_EXAM_REQUEST_PROGRAM_SCOPE_SQL];
    $params = [];
    if ($department !== null) {
        $conditions[] = 'recipient.name = ?';
        $params[] = $department;
    }
    if ($year !== null) {
        $conditions[] = 'r.academic_year ~ ?';
        $params[] = "(^|[^0-9]){$year}([^0-9]|$)";
    }
    if ($requestId !== null) {
        $conditions[] = 'r.id = ?';
        $params[] = $requestId;
    }
    if ($recipientId > 0) {
        $conditions[] = 'recipient.id = ?';
        $params[] = $recipientId;
    }
    if ($openPreviewLimit !== null) $conditions[] = "r.status = 'open'";
    $receivers = BOARD_EXAM_REQUEST_RECIPIENTS_SQL;
    $recordVisibility = $department === null ? "AND b.review_status <> 'draft'" : '';
    $where = implode(' AND ', $conditions);
    $previewLimit = $openPreviewLimit === null ? '' : ' LIMIT ' . $openPreviewLimit;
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
        ORDER BY r.created_at DESC, r.id DESC, recipient.name" . $previewLimit);
    $statement->execute($params);
    return $statement->fetchAll();
}

function board_exam_directory_scope(
    ?int $year,
    ?string $department = null,
    int $departmentId = 0,
    int $programId = 0,
    bool $passingOnly = true,
    bool $publishedOnly = true,
    ?int $requestId = null
): array {
    $conditions = [];
    $params = [];
    if ($requestId !== null) {
        $conditions[] = 'b.request_id = ?';
        $params[] = $requestId;
    } else {
        $conditions[] = "d.name IN ('College of Engineering and Technology', 'College of Teacher Education')";
    }
    if ($passingOnly) $conditions[] = "b.result = 'passed'";
    if ($publishedOnly) $conditions[] = "b.review_status IN ('legacy', 'approved')";
    if ($department !== null) {
        $conditions[] = 'd.name = ?';
        $params[] = $department;
    } elseif ($departmentId > 0) {
        $conditions[] = 'd.id = ?';
        $params[] = $departmentId;
    }
    if ($programId > 0) {
        $conditions[] = 'p.id = ?';
        $params[] = $programId;
    }
    if ($year !== null) {
        $conditions[] = '(' . BOARD_EXAM_REPORTING_YEAR_SQL . ' = ? OR EXTRACT(YEAR FROM b.exam_date) = ?)';
        array_push($params, $year, $year);
    }

    return [
        ' FROM board_exam_records b
          JOIN programs p ON p.id = b.program_id
          JOIN departments d ON d.id = p.department_id
          JOIN campuses c ON c.id = b.campus_id
          JOIN kpi_requests r ON r.id = b.request_id'
            . ($conditions ? ' WHERE ' . implode(' AND ', $conditions) : ''),
        $params,
    ];
}

function count_board_exam_directory_records(PDO $pdo, ?int $year, ?string $department = null): int
{
    [$scope, $params] = board_exam_directory_scope($year, $department);
    $statement = $pdo->prepare('SELECT COUNT(*)' . $scope);
    $statement->execute($params);
    return (int) $statement->fetchColumn();
}

function board_exam_workspace_select(string $scope): string
{
    return 'SELECT b.id,b.student_name,b.student_number,b.student_email,b.enrollment_year,b.graduation_year,b.exam_date,
                b.exam_batch,b.first_time,b.attempt_count,b.percentile,b.result,b.request_id,b.program_id,b.campus_id,
                b.review_status,b.review_version,b.review_note,b.reviewed_at,
                (SELECT display_name FROM accounts WHERE id=b.reviewed_by) AS reviewed_by_name,
                p.name AS program,d.name AS department,c.name AS campus,r.title AS request_title,
                r.academic_year AS request_year,r.program_id AS request_program_id'
        . $scope;
}

function board_exam_workspace_records(PDO $pdo, string $scope, array $params): array
{
    $statement = $pdo->prepare(board_exam_workspace_select($scope) . ' ORDER BY b.created_at DESC,b.id DESC');
    $statement->execute($params);
    return $statement->fetchAll();
}

function board_exam_outcome_scope(): string
{
    return getenv('APP_DEMO_DATA') === '1' ? 'TRUE' : "NOT (
        r.title LIKE '[ZPPSU] %' AND COALESCE(b.student_number, '') ~
        '^ZPPSU-SAMPLE-([0-9]{4}-[0-9]+(-C[0-9]+)?|2026-DEC-[0-9]+-[0-9]+)$'
    )";
}
