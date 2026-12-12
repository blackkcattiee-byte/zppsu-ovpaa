<?php
declare(strict_types=1);

final class BoardExamReviewConflict extends RuntimeException
{
}

function board_exam_positive_integer(mixed $value): int
{
    if (!is_int($value) && !is_string($value)) return 0;
    return filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: 0;
}

function board_exam_review_target(array $input): array
{
    $id = board_exam_positive_integer($input['id'] ?? null);
    $version = board_exam_positive_integer($input['review_version'] ?? null);
    if (!$id || !$version || $version > 2147483647) {
        throw new InvalidArgumentException('Choose a valid board exam submission.');
    }
    return [$id, $version];
}

function review_board_exam_submission(PDO $pdo, array $user, string $action, array $input): array
{
    [$id, $version] = board_exam_review_target($input);
    $note = $input['review_note'] ?? '';
    if (!is_string($note)) throw new InvalidArgumentException('Enter a review note.');
    $note = trim($note);
    if ($action === 'return' && $note === '') {
        throw new InvalidArgumentException('Enter the reason this submission needs correction.');
    }
    if (mb_strlen($note) > 2000) {
        throw new InvalidArgumentException('Use 2,000 characters or fewer for the review note.');
    }

    $status = $action === 'approve' ? 'approved' : 'returned';
    $review = $pdo->prepare(
        "UPDATE board_exam_records
         SET review_status = ?, review_note = NULLIF(?, ''), reviewed_by = ?, reviewed_at = NOW(),
             review_version = review_version + 1
         WHERE id = ? AND review_status = 'pending' AND review_version = ?
         RETURNING id, review_status, review_version"
    );
    $review->execute([$status, $note, (int) $user['id'], $id, $version]);
    $result = $review->fetch();
    if (!$result) throw new BoardExamReviewConflict('This submission changed. Reload the records and try again.');

    write_audit($pdo, $user, $status, 'board_exam_record', $id, [
        'review_status' => $status, 'review_version' => (int) $result['review_version'],
        'review_note' => $note === '' ? null : $note,
    ]);
    return $result;
}

function lock_board_exam_submission(PDO $pdo, string $departmentName, array $input): array
{
    [$id, $version] = board_exam_review_target($input);
    $requestId = board_exam_positive_integer($input['request_id'] ?? null);
    if (!$requestId) throw new InvalidArgumentException('Choose the original board exam request.');

    $current = $pdo->prepare(
        'SELECT b.id, b.request_id, b.program_id, b.campus_id, b.student_name, b.result,
                b.enrollment_year, b.graduation_year, b.exam_batch, b.first_time, b.attempt_count,
                b.percentile, b.review_status, b.review_version
         FROM board_exam_records b
         JOIN programs p ON p.id = b.program_id
         JOIN departments d ON d.id = p.department_id
         WHERE b.id = ? AND b.request_id = ? AND d.name = ? AND b.review_version = ?
         FOR UPDATE OF b'
    );
    $current->execute([$id, $requestId, $departmentName, $version]);
    $record = $current->fetch();
    if (!$record) {
        throw new BoardExamReviewConflict('This submission changed or is no longer available. Refresh the student list and try again.');
    }
    return $record;
}

function delete_board_exam_submission(PDO $pdo, array $user, string $departmentName, array $input): int
{
    $record = lock_board_exam_submission($pdo, $departmentName, $input);
    $id = (int) $record['id'];
    $pdo->prepare('DELETE FROM board_exam_records WHERE id = ?')->execute([$id]);
    $details = [
        'request_id' => (int) $record['request_id'],
        'review_status' => $record['review_status'],
        'review_version' => (int) $record['review_version'],
    ];
    if ($record['review_status'] !== 'draft') {
        $details += ['student_name' => $record['student_name'], 'result' => $record['result']];
    }
    write_audit($pdo, $user, 'deleted', 'board_exam_record', $id, $details);
    return $id;
}

function submit_board_exam_students(PDO $pdo, array $user, string $departmentName, array $input): int
{
    $requestId = board_exam_positive_integer($input['request_id'] ?? null);
    if (!$requestId) throw new InvalidArgumentException('Choose a board exam request.');

    $request = $pdo->prepare('SELECT recipient.id FROM kpi_requests r'
        . BOARD_EXAM_REQUEST_RECIPIENTS_SQL
        . " WHERE r.id = ? AND r.status = 'open' AND recipient.name = ? AND "
        . BOARD_EXAM_REQUEST_PROGRAM_SCOPE_SQL . ' FOR UPDATE OF r');
    $request->execute([$requestId, $departmentName]);
    $departmentId = $request->fetchColumn();
    if (!$departmentId) throw new BoardExamReviewConflict('This request is no longer open for your college.');

    $submit = $pdo->prepare(
        "UPDATE board_exam_records b
         SET review_status = 'pending', review_version = review_version + 1
         FROM programs p
         WHERE b.request_id = ? AND p.id = b.program_id AND p.department_id = ?
           AND b.review_status = 'draft'"
    );
    $submit->execute([$requestId, $departmentId]);
    $count = $submit->rowCount();
    if ($count === 0) throw new BoardExamReviewConflict('There are no draft students to submit. Refresh the list.');

    write_audit($pdo, $user, 'submitted', 'kpi_request', $requestId, [
        'department' => $departmentName, 'student_count' => $count,
    ]);
    return $count;
}

// Existing submissions can retain a value that was valid under older entry rules.
function board_exam_unchanged_value(?array $record, string $field, mixed $value): bool
{
    return $record !== null && ($value === null || is_string($value) || is_int($value))
        && (string) $value === (string) $record[$field];
}

function save_board_exam_submission(PDO $pdo, array $user, string $departmentName, string $action, array $input): array
{
    $requestId = board_exam_positive_integer($input['request_id'] ?? null);
    $programId = board_exam_positive_integer($input['program_id'] ?? null);
    $campusId = board_exam_positive_integer($input['campus_id'] ?? null);
    $name = is_string($input['student_name'] ?? null) ? trim($input['student_name']) : '';
    $number = is_string($input['student_number'] ?? null) ? trim($input['student_number']) : '';
    $score = $input['percentile'] ?? null;
    $score = is_string($score) ? trim($score) : $score;
    $score = $score === '' ? null : $score;
    $outcome = $input['result'] ?? null;
    if (!$requestId || !$programId || !$campusId || $name === '') {
        throw new InvalidArgumentException('Choose a request, program, and campus, and enter the student name.');
    }
    $savedSubmission = $action === 'create' ? null : lock_board_exam_submission($pdo, $departmentName, $input);
    if ($action === 'resubmit' && $savedSubmission['review_status'] !== 'returned') {
        throw new BoardExamReviewConflict('This returned submission is no longer available for correction. Reload the records.');
    }
    if ($outcome !== null && !in_array($outcome, ['passed', 'failed'], true)
        && !board_exam_unchanged_value($savedSubmission, 'result', $outcome)) {
        throw new InvalidArgumentException('Choose Passed or Failed.');
    }
    if ($score !== null && (!is_numeric($score) || !is_finite((float) $score) || (float) $score < 0 || (float) $score > 100)) {
        throw new InvalidArgumentException('Enter a score from 0 to 100.');
    }
    if (mb_strlen($name) > 180 || mb_strlen($number) > 80) {
        throw new InvalidArgumentException('Use up to 180 characters for the student name and 80 for the student number.');
    }
    $email = is_string($input['student_email'] ?? null) ? trim($input['student_email']) : '';
    if ($email !== '' && (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 254)) {
        throw new InvalidArgumentException('Enter a valid student email address.');
    }
    $enrollmentYear = $input['enrollment_year'] ?? '';
    if ($enrollmentYear !== '' && !board_exam_unchanged_value($savedSubmission, 'enrollment_year', $enrollmentYear)) {
        $validYear = board_exam_positive_integer($enrollmentYear);
        if ($validYear < 2000 || $validYear > (int) date('Y')) {
            throw new InvalidArgumentException('Choose a valid year enrolled.');
        }
    }

    $batch = $input['exam_batch'] ?? '';
    if (!in_array($batch, [1, 2, '1', '2'], true) && !board_exam_unchanged_value($savedSubmission, 'exam_batch', $batch)) {
        throw new InvalidArgumentException('Choose Batch 1 or Batch 2.');
    }
    $graduationYear = $input['graduation_year'] ?? '';
    if (!board_exam_unchanged_value($savedSubmission, 'graduation_year', $graduationYear)) {
        $validYear = board_exam_positive_integer($graduationYear);
        if ($validYear < 2000 || $validYear > (int) date('Y')) {
            throw new InvalidArgumentException('Choose a valid year graduated.');
        }
    }
    $examDate = $input['exam_date'] ?? '';
    if (!is_string($examDate) || ($examDate !== ''
        && (!preg_match('/\A(\d{4})-(\d{2})-(\d{2})\z/', $examDate, $parts)
            || !checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1])))) {
        throw new InvalidArgumentException('Enter a valid board examination date.');
    }
    $firstTime = filter_var($input['first_time'] ?? true, FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE);
    if ($firstTime === null) throw new InvalidArgumentException('Choose whether this was a first-time examinee.');
    $attemptInput = trim((string) ($input['attempt_count'] ?? ''));
    $wasRepeatExaminee = $savedSubmission !== null && !in_array($savedSubmission['first_time'], [true, 't', 1, '1', 'true'], true);
    if ($firstTime) {
        $attemptCount = 1;
    } elseif ($wasRepeatExaminee && board_exam_unchanged_value($savedSubmission, 'attempt_count', $attemptInput)) {
        $attemptCount = $savedSubmission['attempt_count'];
    } elseif ($attemptInput === '') {
        throw new InvalidArgumentException('Enter the total number of exam attempts for a repeat examinee.');
    } elseif (!ctype_digit($attemptInput) || (int) $attemptInput < 2 || (int) $attemptInput > 99) {
        throw new InvalidArgumentException('Enter an attempt count between 2 and 99 for a repeat examinee.');
    } else {
        $attemptCount = (int) $attemptInput;
    }

    $outcome ??= $savedSubmission['result'] ?? 'passed';
    if ($outcome === 'passed' && $score === null && !($savedSubmission && $savedSubmission['result'] === 'passed' && $savedSubmission['percentile'] === null)) {
        throw new InvalidArgumentException('Enter the recorded score for a passing result.');
    }

    $requestCheck = $pdo->prepare(
        'SELECT r.status, r.department_id, r.program_id,
                p.department_id AS record_department_id, d.name AS record_department
         FROM kpi_requests r
         JOIN programs p ON p.id = ? AND p.board_exam = TRUE
         JOIN departments d ON d.id = p.department_id
         WHERE r.id = ?' . ($savedSubmission === null ? ' FOR UPDATE OF r' : '')
    );
    $requestCheck->execute([$programId, $requestId]);
    $request = $requestCheck->fetch();
    if (!$request || ($savedSubmission === null && $request['status'] !== 'open')) {
        throw new InvalidArgumentException('Choose an open board exam record request.');
    }
    if ($request['record_department'] !== $departmentName) {
        throw new InvalidArgumentException('Choose a board exam program under your college.');
    }
    if ($request['department_id'] !== null && (int) $request['department_id'] !== (int) $request['record_department_id']) {
        throw new InvalidArgumentException('This record request belongs to another department.');
    }
    if ($request['program_id'] !== null && (int) $request['program_id'] !== $programId) {
        throw new InvalidArgumentException('Choose the program specified by this record request.');
    }
    $sameOffering = $savedSubmission && (int) $savedSubmission['program_id'] === $programId
        && (int) $savedSubmission['campus_id'] === $campusId;
    if (!$sameOffering) {
        $campusCheck = $pdo->prepare('SELECT 1 FROM program_campuses WHERE program_id = ? AND campus_id = ?');
        $campusCheck->execute([$programId, $campusId]);
        if (!$campusCheck->fetchColumn()) {
            throw new InvalidArgumentException('Choose a campus that offers the selected program.');
        }
    }

    $values = [$programId, $campusId, $number === '' ? null : $number, $name, $email === '' ? null : $email,
        $enrollmentYear === '' ? null : (int) $enrollmentYear, $graduationYear === '' ? null : (int) $graduationYear,
        $examDate, $batch === '' ? null : (int) $batch,
        $firstTime ? 'true' : 'false', $attemptCount, $score === null ? null : (float) $score, $outcome];
    if ($savedSubmission !== null) {
        $status = $savedSubmission['review_status'] === 'draft' ? 'draft' : 'pending';
        $submission = $pdo->prepare(
            "UPDATE board_exam_records
             SET program_id = ?, campus_id = ?, student_number = ?, student_name = ?, student_email = ?, enrollment_year = ?, graduation_year = ?,
                 exam_date = NULLIF(?, '')::date, exam_batch = ?, first_time = ?, attempt_count = ?,
                 percentile = ?, result = ?, review_status = ?, review_version = review_version + 1
             WHERE id = ?
             RETURNING id, review_status, review_version"
        );
        $submission->execute([...$values, $status, (int) $savedSubmission['id']]);
    } else {
        $submission = $pdo->prepare(
            "WITH saved_outcome AS (
                INSERT INTO board_exam_records (
                    program_id, campus_id, student_number, student_name, student_email, enrollment_year, graduation_year, exam_date,
                    exam_batch, first_time, attempt_count, percentile, result, request_id, entered_by, review_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, NULLIF(?, '')::date, ?, ?, ?, ?, ?, ?, ?, 'draft')
                RETURNING *
            ) "
            . board_exam_workspace_select(
                ' FROM saved_outcome b
                  JOIN programs p ON p.id = b.program_id
                  JOIN departments d ON d.id = p.department_id
                  JOIN campuses c ON c.id = b.campus_id
                  JOIN kpi_requests r ON r.id = b.request_id'
            )
        );
        $submission->execute([...$values, $requestId, (int) $user['id']]);
    }
    $result = $submission->fetch();
    if (!$result) throw new RuntimeException('Could not read the board exam submission from the write.');
    $auditAction = match ($action) {
        'resubmit' => 'resubmitted',
        'edit' => 'updated',
        default => 'created',
    };
    $details = [
        'request_id' => $requestId, 'review_status' => $result['review_status'], 'review_version' => (int) $result['review_version'],
    ];
    if ($result['review_status'] !== 'draft') $details += ['student_name' => $name, 'result' => $outcome];
    write_audit($pdo, $user, $auditAction, 'board_exam_record', (int) $result['id'], $details);
    if ($savedSubmission === null) {
        return [
            'id' => $result['id'],
            'review_status' => $result['review_status'],
            'review_version' => $result['review_version'],
            'record' => $result,
        ];
    }
    return $result;
}
