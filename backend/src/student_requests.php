<?php
declare(strict_types=1);

require_once __DIR__ . '/board_exam_directory.php';

const STUDENT_REQUEST_DEPARTMENTS = [
    'CET' => 'College of Engineering and Technology',
    'CTE' => 'College of Teacher Education',
];
const STUDENT_REQUEST_EDITABLE = ['awaiting_submission', 'draft', 'declined'];

final class StudentRequestError extends RuntimeException {}

function student_request_id(mixed $value): int
{
    $id = is_int($value) || is_string($value) ? filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) : false;
    if ($id === false) throw new StudentRequestError('A valid record ID is required.', 400);
    return $id;
}

function student_request_text(mixed $value, string $label, int $limit): string
{
    $value = is_string($value) ? preg_replace('/^\s+|\s+$/u', '', $value) : '';
    if ($value === '' || str_contains($value, "\0") || mb_strlen($value, 'UTF-8') > $limit) {
        throw new StudentRequestError("Enter {$label} using 1 to {$limit} characters.", 400);
    }
    return $value;
}

function student_request_list(PDO $pdo, ?string $college, bool $dashboard): array
{
    $scope = $college === null ? '' : 'WHERE s.college_code = ?';
    $priority = $college === null ? "(s.status = 'pending_review') DESC," : '';
    $limit = $dashboard ? 'LIMIT 5' : '';
    $query = $pdo->prepare("SELECT s.id, s.college_code, s.status, s.updated_at, r.title
        FROM vp_student_submissions s
        JOIN vp_student_requests r ON r.id = s.request_id
        {$scope}
        ORDER BY {$priority} s.updated_at DESC, s.id DESC {$limit}");
    $query->execute($college === null ? [] : [$college]);
    return $query->fetchAll();
}

function student_request_submission(PDO $pdo, int $id, ?string $college, bool $lock = false): array
{
    $scope = $college === null ? '' : 'AND s.college_code = ?';
    $locking = $lock ? 'FOR UPDATE OF s' : '';
    $query = $pdo->prepare("SELECT s.id, s.college_code, s.status, s.version, s.decline_reason, s.updated_at,
            r.title, r.instructions, r.created_at
        FROM vp_student_submissions s
        JOIN vp_student_requests r ON r.id = s.request_id
        WHERE s.id = ? {$scope} {$locking}");
    $query->execute($college === null ? [$id] : [$id, $college]);
    $submission = $query->fetch();
    if (!$submission) throw new StudentRequestError('Student request not found.', 404);
    return $submission;
}

function student_request_detail(PDO $pdo, array $submission, ?string $college): array
{
    $submission['students'] = [];
    if ($college !== null || in_array($submission['status'], ['pending_review', 'approved', 'declined'], true)) {
        $query = $pdo->prepare('SELECT id, student_name, student_number, program
            FROM vp_student_submission_students WHERE submission_id = ? ORDER BY lower(student_name), id');
        $query->execute([$submission['id']]);
        $submission['students'] = $query->fetchAll();
    }
    return $submission;
}

function student_request_require_editable(array $submission): void
{
    if (!in_array($submission['status'], STUDENT_REQUEST_EDITABLE, true)) {
        throw new StudentRequestError('This submission is closed for editing.', 409);
    }
}

function student_request_source(string $college): array
{
    [$scope, $params] = board_exam_directory_scope(null, STUDENT_REQUEST_DEPARTMENTS[$college], passingOnly: false, publishedOnly: false);
    // A student number is shared across exam attempts. Legacy rows without one use name and program.
    $sql = "SELECT b.id, b.student_name, NULLIF(btrim(b.student_number), '') AS student_number,
            p.name AS program,
            CASE WHEN NULLIF(btrim(b.student_number), '') IS NOT NULL
                THEN 'number:' || lower(btrim(b.student_number))
                ELSE 'name:' || b.program_id || ':' || lower(btrim(regexp_replace(b.student_name, '[[:space:]]+', ' ', 'g')))
            END AS student_key"
        . $scope . ' AND ' . board_exam_outcome_scope();
    return [$sql, $params];
}

function student_request_candidates(PDO $pdo, array $submission, string $college, string $search): array
{
    student_request_require_editable($submission);
    if (mb_strlen($search, 'UTF-8') > 180 || str_contains($search, "\0")) {
        throw new StudentRequestError('Enter a search of up to 180 characters.', 400);
    }
    [$source, $params] = student_request_source($college);
    $filter = $search === '' ? '' : "AND (
        strpos(lower(concat_ws(' ', student_name, student_number, program)), lower(?)) > 0
        OR strpos(lower(regexp_replace(student_number, '^DEMO-', 'ZPPSU-', 'i')), lower(?)) > 0
    )";
    $query = $pdo->prepare("WITH college_students AS ({$source}), matches AS (
        SELECT DISTINCT ON (student_key) id, student_name, student_number, program
        FROM college_students c
        WHERE NOT EXISTS (SELECT 1 FROM vp_student_submission_students s WHERE s.submission_id = ? AND s.student_key = c.student_key)
        {$filter}
        ORDER BY student_key, id DESC
    ) SELECT * FROM matches ORDER BY lower(student_name), id LIMIT 51");
    $params[] = $submission['id'];
    if ($search !== '') array_push($params, $search, $search);
    $query->execute($params);
    $students = $query->fetchAll();
    return ['students' => array_slice($students, 0, 50), 'has_more' => count($students) > 50];
}

function student_request_create(PDO $pdo, array $user, array $input): array
{
    $title = student_request_text($input['title'] ?? null, 'a title', 200);
    $instructions = student_request_text($input['instructions'] ?? null, 'instructions', 5000);
    $colleges = $input['colleges'] ?? null;
    if (!is_array($colleges) || !array_is_list($colleges) || !$colleges || count($colleges) > count(STUDENT_REQUEST_DEPARTMENTS)) {
        throw new StudentRequestError('Select CET, CTE, or both.', 400);
    }
    foreach ($colleges as $college) {
        if (!is_string($college) || !isset(STUDENT_REQUEST_DEPARTMENTS[$college])) {
            throw new StudentRequestError('Select CET, CTE, or both.', 400);
        }
    }
    $colleges = array_values(array_unique($colleges));
    $query = $pdo->prepare('INSERT INTO vp_student_requests (title, instructions, created_by) VALUES (?, ?, ?) RETURNING id');
    $query->execute([$title, $instructions, $user['id']]);
    $requestId = (int) $query->fetchColumn();
    $target = $pdo->prepare('INSERT INTO vp_student_submissions (request_id, college_code) VALUES (?, ?)');
    foreach ($colleges as $college) $target->execute([$requestId, $college]);
    write_audit($pdo, $user, 'created', 'vp_student_request', $requestId, ['colleges' => $colleges]);
    return ['id' => $requestId];
}

function student_request_add(PDO $pdo, int $submissionId, string $college, int $recordId): void
{
    [$source, $params] = student_request_source($college);
    $query = $pdo->prepare("SELECT * FROM ({$source} AND b.id = ?) AS student");
    $query->execute([...$params, $recordId]);
    $student = $query->fetch();
    if (!$student) throw new StudentRequestError('Student record not found for your college.', 404);

    $insert = $pdo->prepare('INSERT INTO vp_student_submission_students
            (submission_id, board_exam_record_id, student_key, student_name, student_number, program)
        VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (submission_id, student_key) DO NOTHING');
    $insert->execute([$submissionId, $recordId, $student['student_key'], $student['student_name'], $student['student_number'], $student['program']]);
    if (!$insert->rowCount()) throw new StudentRequestError('This student is already on the list.', 409);
}

function student_request_edit(PDO $pdo, array $submission, string $college, string $action, array $input): array
{
    student_request_require_editable($submission);
    $id = (int) $submission['id'];
    switch ($action) {
        case 'add_student':
            student_request_add($pdo, $id, $college, student_request_id($input['student_id'] ?? null));
            break;
        case 'remove_student':
            $query = $pdo->prepare('DELETE FROM vp_student_submission_students WHERE submission_id = ? AND id = ?');
            $query->execute([$id, student_request_id($input['student_id'] ?? null)]);
            if (!$query->rowCount()) throw new StudentRequestError('Student not found on this list.', 404);
            break;
        case 'submit':
            $query = $pdo->prepare('SELECT 1 FROM vp_student_submission_students WHERE submission_id = ? LIMIT 1');
            $query->execute([$id]);
            if (!$query->fetchColumn()) throw new StudentRequestError('Add at least one student before submitting.', 400);
            return ['pending_review', null];
    }
    return ['draft', $submission['decline_reason']];
}

function student_request_change(PDO $pdo, array $user, ?string $college, string $action, array $input): array
{
    $allowed = $college === null ? ['approve', 'decline'] : ['add_student', 'remove_student', 'submit'];
    if (!in_array($action, $allowed, true)) throw new StudentRequestError('That action is unavailable for your account.', 403);

    $id = student_request_id($input['submission_id'] ?? null);
    $version = student_request_id($input['version'] ?? null);
    $submission = student_request_submission($pdo, $id, $college, true);
    if ((int) $submission['version'] !== $version) {
        throw new StudentRequestError('This submission changed. Review the latest version before trying again.', 409);
    }

    if ($college !== null) {
        [$status, $reason] = student_request_edit($pdo, $submission, $college, $action, $input);
    } else {
        if ($submission['status'] !== 'pending_review') throw new StudentRequestError('Only pending submissions can be reviewed.', 409);
        $status = $action === 'approve' ? 'approved' : 'declined';
        $reason = $action === 'decline' ? student_request_text($input['reason'] ?? null, 'a reason for declining', 5000) : null;
    }

    $query = $pdo->prepare('UPDATE vp_student_submissions
        SET status = ?, decline_reason = ?, version = version + 1, updated_at = NOW() WHERE id = ?');
    $query->execute([$status, $reason, $id]);
    if (in_array($action, ['submit', 'approve', 'decline'], true)) {
        write_audit($pdo, $user, $status, 'vp_student_submission', $id, ['college' => $submission['college_code'], 'reason' => $reason]);
    }
    return student_request_detail($pdo, student_request_submission($pdo, $id, $college), $college);
}
