<?php
declare(strict_types=1);

function licensure_academic_year(mixed $value): string
{
    $year = licensure_text($value, 'academic year', 20, true);
    if (!preg_match('/^(\d{4})(?:\s*[-–]\s*(\d{4}))?$/uD', $year, $parts)) {
        throw new InvalidArgumentException('Use YYYY or YYYY-YYYY for the academic year.');
    }
    $start = licensure_year($parts[1], 'academic year', true);
    if (isset($parts[2]) && licensure_year($parts[2], 'academic year', true) !== $start + 1) {
        throw new InvalidArgumentException('The academic year must span two consecutive years.');
    }
    return isset($parts[2]) ? "{$parts[1]}-{$parts[2]}" : $parts[1];
}

function licensure_period(mixed $yearValue, mixed $scheduleValue, bool $required): array
{
    $year = licensure_year($yearValue, 'examination year', $required);
    $schedule = licensure_text($scheduleValue, 'examination date or schedule', 120, $required);
    if ($schedule !== null && $year === null) throw new InvalidArgumentException('Choose the examination year for this schedule.');
    $date = null;
    if ($schedule !== null && preg_match('/^\d{4}-\d{1,2}-\d{1,2}$/D', $schedule)) {
        [$dateYear, $month, $day] = array_map('intval', explode('-', $schedule));
        if ($dateYear !== $year || !checkdate($month, $day, $dateYear)) {
            throw new InvalidArgumentException('Enter a valid examination date within the selected examination year.');
        }
        $date = $schedule = sprintf('%04d-%02d-%02d', $dateYear, $month, $day);
    }
    return [$year, $schedule, $date];
}

function licensure_check_program(PDO $pdo, array $input, string $mode): int
{
    $department = licensure_id($input['department_id'] ?? null, 'department', true);
    $program = licensure_id($input['program_id'] ?? null, 'academic program', true);
    $campus = licensure_id($input['campus_id'] ?? null, 'campus', $mode !== 'students');
    $choice = $mode === 'students' ? 'p.id IN (x.choice_program_id, x.program_id)' : 'p.id = x.choice_program_id';
    if (!licensure_query($pdo, "SELECT 1 FROM programs p JOIN program_catalog_choices x ON {$choice}
        WHERE p.id = ? AND p.department_id = ? AND x.exam_source IS NOT NULL
        AND (CAST(? AS bigint) IS NULL OR x.campus_id = ?)", [$program, $department, $campus, $campus])->fetchColumn()) {
        throw new InvalidArgumentException('Choose a campus and program or major with a verified applicable examination.');
    }
    return $program;
}

function licensure_lock(PDO $pdo, string $table, int $id, bool $includeArchived = false): array
{
    $visible = getenv('APP_DEMO_DATA') === '1' ? 'TRUE' : 'NOT s.is_demo';
    $activeAttempt = $includeArchived ? '' : ' AND b.archived_at IS NULL';
    $sql = $table === 'licensure_students' ? "SELECT s.* FROM licensure_students s WHERE s.id = ? AND {$visible} FOR UPDATE"
        : "SELECT b.* FROM licensure_attempts b JOIN licensure_students s ON s.id = b.student_id
            WHERE b.id = ? AND {$visible}{$activeAttempt} FOR UPDATE OF b";
    $record = licensure_query($pdo, $sql, [$id])->fetch();
    if (!$record) throw new OutOfBoundsException('This record is unavailable.');
    return $record;
}

function licensure_check_version(array $input, array $record): void
{
    $version = licensure_id($input['version'] ?? null, 'record version', true);
    if ($version !== (int) $record['version']) {
        throw new DomainException('This record changed after you opened it. Reload it before saving.');
    }
}

function licensure_save_student(PDO $pdo, array $user, array $input, int $program, bool $reuse = false): array
{
    $id = licensure_id($input['id'] ?? null, 'student record');
    $previous = $id === null ? null : licensure_lock($pdo, 'licensure_students', $id);
    if ($previous) licensure_check_version($input, $previous);
    $number = licensure_text($input['student_number'] ?? null, 'student ID', 80,
        !$reuse && ($previous === null || $previous['student_number'] !== null));
    $enteredYear = licensure_text($input['academic_year'] ?? null, 'academic year', 20)
        ?? licensure_text($reuse ? (string) ($input['exam_year'] ?? '') : null, 'academic year', 20, true);
    $academicYear = $previous && $enteredYear === $previous['academic_year']
        ? $enteredYear : licensure_academic_year($enteredYear);
    if ($reuse && $number !== null) {
        $visible = getenv('APP_DEMO_DATA') === '1' ? 'TRUE' : 'NOT s.is_demo';
        $lookup = "SELECT s.* FROM licensure_students s WHERE s.program_id = ? AND s.academic_year = ?
            AND s.student_key = 'id:' || lower(?) AND {$visible} FOR KEY SHARE";
        $existing = licensure_query($pdo, $lookup, [$program, $academicYear, $number])->fetch();
        if ($existing) return $existing;
    }
    $name = licensure_text($input['full_name'] ?? null, 'full name', 180, !$reuse || $number === null) ?? $number;
    $graduation = licensure_year($input['graduation_year'] ?? null, 'year of graduation');
    [$plannedYear, $plannedSchedule] = licensure_period(
        $input['planned_exam_year'] ?? null, $input['planned_schedule'] ?? null, false
    );
    $values = [$number, $name, $program, $academicYear, $graduation, $plannedYear, $plannedSchedule];
    if ($previous) {
        if ($program !== (int) $previous['program_id'] && licensure_query($pdo, 'SELECT 1 FROM licensure_attempts b
            WHERE b.student_id = ? AND b.archived_at IS NULL AND b.campus_id IS NOT NULL AND NOT EXISTS (
                SELECT 1 FROM program_catalog_choices pc WHERE pc.choice_program_id = ?
                    AND pc.campus_id = b.campus_id AND pc.exam_source IS NOT NULL
            ) LIMIT 1', [$id, $program])->fetchColumn()) {
            throw new InvalidArgumentException('Update the related examination campus before changing this student’s program.');
        }
        $sql = 'UPDATE licensure_students SET student_number = ?, full_name = ?, program_id = ?, academic_year = ?,
            graduation_year = ?, planned_exam_year = ?, planned_schedule = ?, version = version + 1, updated_at = now()
            WHERE id = ? RETURNING *';
        $saved = licensure_query($pdo, $sql, [...$values, $id])->fetch();
    } else {
        $sql = 'INSERT INTO licensure_students (student_number, full_name, program_id, academic_year, graduation_year,
            planned_exam_year, planned_schedule, legacy_identity) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *';
        $saved = licensure_query($pdo, $sql, [...$values, $number === null ? 'manual:' . bin2hex(random_bytes(16)) : null])->fetch();
    }
    write_audit($pdo, $user, $previous ? 'updated' : 'created', 'licensure_student', (int) $saved['id'],
        ['before' => $previous, 'after' => $saved]);
    return $saved;
}

function licensure_save_attempt(PDO $pdo, array $user, array $input, int $program): int
{
    $id = licensure_id($input['id'] ?? null, 'examination record');
    $previous = $id === null ? null : licensure_lock($pdo, 'licensure_attempts', $id);
    if ($previous) licensure_check_version($input, $previous);

    $studentId = licensure_id($input['student_id'] ?? null, 'annual student record');
    if ($previous && $studentId === (int) $previous['student_id']
        && $program === (int) $previous['program_id']) {
        $student = licensure_lock($pdo, 'licensure_students', $studentId);
        if ((int) $student['program_id'] !== $program) throw new DomainException('The student’s program changed. Reload the record.');
    } else {
        unset($input['id'], $input['version']);
        $student = licensure_save_student($pdo, $user, $input, $program, true);
    }

    $scheduleInput = licensure_text($input['schedule'] ?? null, 'examination schedule', 120)
        ?? ($input['exam_date'] ?? null);
    [$year, $schedule, $date] = $previous && $previous['exam_year'] === null && empty($input['exam_year'])
        && ($input['schedule'] ?? null) === $previous['schedule']
        ? [null, $previous['schedule'], null] : licensure_period($input['exam_year'] ?? null, $scheduleInput, true);
    if (!empty($input['exam_date'])) {
        [, , $providedDate] = licensure_period($year, $input['exam_date'], true);
        if ($providedDate === null || ($date !== null && $date !== $providedDate)) {
            throw new InvalidArgumentException('Enter an examination date that matches the dated schedule.');
        }
        $date = $providedDate;
    }
    if (!$previous && $date === null) throw new InvalidArgumentException('Enter the examination date.');
    $classification = $input['classification'] ?? '';
    if (!in_array($classification, ['first_time', 'repeater'], true)) {
        throw new InvalidArgumentException('Choose first-time taker or repeater.');
    }
    $result = $input['result'] ?? 'pending';
    if (!in_array($result, LICENSURE_RESULTS, true) && !($result === 'absent' && ($previous['result'] ?? null) === 'absent')) {
        throw new InvalidArgumentException('Choose Passed, Failed, or Pending.');
    }
    $examinee = licensure_text($input['examinee_number'] ?? null, 'examinee number', 80, $result !== 'absent');
    $campus = licensure_id($input['campus_id'] ?? null, 'campus', true);
    $score = $input['percentile'] ?? null;
    if ($score === '') $score = null;
    if ($score !== null && (!is_numeric($score) || !is_finite((float) $score) || $score < 0 || $score > 100)) {
        throw new InvalidArgumentException('Enter a score between 0 and 100.');
    }
    $examName = licensure_query($pdo, 'SELECT exam_name FROM program_catalog_choices
        WHERE choice_program_id = ? AND campus_id = ? AND exam_source IS NOT NULL', [$program, $campus])->fetchColumn();
    if ($examName === false) throw new InvalidArgumentException('This campus and program or major has no verified examination.');
    $duplicate = licensure_query($pdo, "SELECT 1 FROM licensure_attempts b
        JOIN licensure_students s ON s.id = b.student_id
        WHERE b.id <> ? AND b.exam_year IS NOT DISTINCT FROM CAST(? AS smallint)
        AND lower(btrim(b.exam_name)) = lower(?)
        AND (b.exam_date = CAST(? AS date) OR b.schedule_key = lower(?))
        AND (lower(btrim(b.examinee_number)) = lower(?) OR
            (s.student_number IS NOT NULL AND lower(btrim(s.student_number)) = lower(?)))
        LIMIT 1", [$id ?? 0, $year, $examName, $date, $schedule, $examinee, $student['student_number']])->fetchColumn();
    if ($duplicate) throw new DomainException('This examinee already has a record for this examination attempt.');
    $email = licensure_text($input['student_email'] ?? null, 'student email', 254);
    if ($email !== null && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new InvalidArgumentException('Enter a valid student email address.');
    }
    $enrollmentYear = licensure_year($input['enrollment_year'] ?? null, 'year enrolled');
    $attemptCount = licensure_id($input['attempt_count'] ?? null, 'attempt count');
    if ($attemptCount !== null && ($attemptCount > 99 || ($attemptCount === 1) !== ($classification === 'first_time'))) {
        throw new InvalidArgumentException('Use one attempt for a first-time taker or two to 99 for a repeater.');
    }
    $batch = licensure_id($input['exam_batch'] ?? null, 'examination batch', !$previous);
    if ($batch !== null && $batch > 32767) throw new InvalidArgumentException('Enter a batch number from 1 to 32767.');
    $values = [$student['id'], $student['program_id'], $student['student_key'], $year, $schedule, $date, $batch, $examName, $campus,
        $classification === 'first_time' ? 'true' : 'false', $result, $score, $examinee, $email, $enrollmentYear, $attemptCount];
    if ($previous) {
        $sql = 'UPDATE licensure_attempts SET student_id = ?, program_id = ?, student_key = ?, exam_year = ?,
            schedule = ?, exam_date = ?, exam_batch = ?, exam_name = ?, campus_id = ?, first_time = ?, result = ?, percentile = ?,
            examinee_number = ?, student_email = ?, enrollment_year = ?, attempt_count = ?, needs_examinee_verification = FALSE, updated_at = now(),
            version = version + 1 WHERE id = ? RETURNING *';
        $saved = licensure_query($pdo, $sql, [...$values, $id])->fetch();
    } else {
        $sql = 'INSERT INTO licensure_attempts (student_id, program_id, student_key, exam_year, schedule, exam_date,
            exam_batch, exam_name, campus_id, first_time, result, percentile, examinee_number, student_email, enrollment_year, attempt_count)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *';
        $saved = licensure_query($pdo, $sql, $values)->fetch();
    }
    write_audit($pdo, $user, $previous ? 'updated' : 'created', 'licensure_attempt', (int) $saved['id'],
        ['before' => $previous, 'after' => $saved]);
    return (int) $saved['id'];
}

function licensure_mark_passer(PDO $pdo, array $user, array $input, int $program): int
{
    $number = licensure_text($input['examinee_number'] ?? null, 'examinee number', 80, true);
    $studentNumber = licensure_text($input['student_number'] ?? null, 'student ID', 80);
    [$year, $schedule] = licensure_period($input['exam_year'] ?? null, $input['schedule'] ?? null, true);
    $visible = getenv('APP_DEMO_DATA') === '1' ? 'TRUE' : 'NOT s.is_demo';
    $previous = licensure_query($pdo, "SELECT b.* FROM licensure_attempts b JOIN licensure_students s ON s.id = b.student_id
        WHERE b.program_id = ? AND lower(btrim(b.examinee_number)) = lower(?) AND b.exam_year = ?
        AND b.schedule_key = lower(?) AND b.campus_id = ? AND b.archived_at IS NULL AND b.result <> 'absent' AND {$visible} FOR UPDATE OF b",
        [$program, $number, $year, $schedule, $input['campus_id']])->fetch();
    if (!$previous) throw new InvalidArgumentException('No taker matches this examinee number, program, year, and schedule.');
    if ($studentNumber !== null && mb_strtolower($studentNumber) !== substr($previous['student_key'], 3)) {
        throw new InvalidArgumentException('The matching taker has a different student ID.');
    }
    $id = (int) $previous['id'];
    if ($previous['result'] !== 'passed') {
        $saved = licensure_query($pdo, "UPDATE licensure_attempts SET result = 'passed', updated_at = now(), version = version + 1
            WHERE id = ? RETURNING *", [$id])->fetch();
        write_audit($pdo, $user, 'updated', 'licensure_attempt', $id, ['before' => $previous, 'after' => $saved]);
    }
    return $id;
}

function licensure_finalize_results(PDO $pdo, array $user, array $input, int $program): int
{
    if (($input['confirmed'] ?? false) !== true) throw new InvalidArgumentException('Confirm that the official list is complete.');
    [$year, $schedule] = licensure_period($input['exam_year'] ?? null, $input['schedule'] ?? null, true);
    $visible = getenv('APP_DEMO_DATA') === '1' ? 'TRUE' : 'NOT s.is_demo';
    $records = licensure_query($pdo, "UPDATE licensure_attempts b
        SET result = 'failed', updated_at = now(), version = b.version + 1
        FROM licensure_students s WHERE s.id = b.student_id AND {$visible}
        AND b.program_id = ? AND b.exam_year = ? AND b.schedule_key = lower(?) AND b.campus_id = ?
        AND b.result = 'pending' AND b.archived_at IS NULL AND b.examinee_number IS NOT NULL RETURNING b.id",
        [$program, $year, $schedule, $input['campus_id']])->fetchAll(PDO::FETCH_COLUMN);
    foreach ($records as $id) {
        write_audit($pdo, $user, 'finalized', 'licensure_attempt', (int) $id, ['before' => 'pending', 'after' => 'failed']);
    }
    return count($records);
}

function licensure_save_record(PDO $pdo, array $user, string $mode, array $input, int $program): int
{
    return match ($mode) {
        'students' => (int) licensure_save_student($pdo, $user, $input, $program)['id'],
        'takers' => licensure_save_attempt($pdo, $user, $input, $program),
        'passers' => licensure_mark_passer($pdo, $user, $input, $program),
        default => throw new InvalidArgumentException('Choose a licensure record type.'),
    };
}

function licensure_set_archived(PDO $pdo, array $user, array $input, bool $archiving): int
{
    $id = licensure_id($input['id'] ?? null, 'examination record', true);
    $record = licensure_lock($pdo, 'licensure_attempts', $id, includeArchived: true);
    licensure_check_version($input, $record);
    if (($record['archived_at'] !== null) === $archiving) return $id;

    $sql = $archiving
        ? 'UPDATE licensure_attempts SET archived_at = NOW(), archived_by = ?, updated_at = now(), version = version + 1 WHERE id = ?'
        : 'UPDATE licensure_attempts SET archived_at = NULL, archived_by = NULL, updated_at = now(), version = version + 1 WHERE id = ?';
    licensure_query($pdo, $sql, $archiving ? [$user['id'], $id] : [$id]);
    write_audit($pdo, $user, $archiving ? 'archived' : 'restored', 'licensure_attempt', $id, [
        'student_id' => $record['student_id'], 'program_id' => $record['program_id'],
        'examination_year' => $record['exam_year'], 'schedule' => $record['schedule'], 'result' => $record['result'],
    ]);
    return $id;
}
