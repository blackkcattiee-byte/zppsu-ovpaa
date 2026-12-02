<?php
declare(strict_types=1);

function board_exam_directory_scope(
    ?int $year,
    ?string $department = null,
    int $departmentId = 0,
    int $programId = 0,
    bool $passingOnly = true,
    bool $publishedOnly = true
): array {
    $conditions = ["d.name IN ('College of Engineering and Technology', 'College of Teacher Education')"];
    if ($passingOnly) $conditions[] = "b.result = 'passed'";
    if ($publishedOnly) $conditions[] = "b.review_status IN ('legacy', 'approved')";
    $params = [];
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
        $conditions[] = '(b.graduation_year = ? OR EXTRACT(YEAR FROM b.exam_date) = ?)';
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

function board_exam_outcome_scope(): string
{
    return getenv('APP_DEMO_DATA') === '1' ? 'TRUE' : "NOT (
        r.title LIKE '[DEMO] %' AND COALESCE(b.student_number, '') ~
        '^DEMO-([0-9]{4}-[0-9]+(-C[0-9]+)?|2026-DEC-[0-9]+-[0-9]+)$'
    )";
}
