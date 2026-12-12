<?php
declare(strict_types=1);

function board_exam_student_profile_lock(PDO $pdo, int $recordId, ?string $departmentName): array
{
    $sql =
        'SELECT b.first_time, b.review_status FROM board_exam_records b
         JOIN programs p ON p.id=b.program_id
         JOIN departments d ON d.id=p.department_id
         WHERE b.id=? AND p.board_exam=TRUE
           AND d.name IN (\'College of Engineering and Technology\', \'College of Teacher Education\')';
    $params = [$recordId];
    if ($departmentName !== null) {
        $sql .= ' AND d.name=?';
        $params[] = $departmentName;
    }
    $statement = $pdo->prepare($sql . ' FOR UPDATE OF b');
    $statement->execute($params);
    $record = $statement->fetch();
    if (!$record) throw new InvalidArgumentException('This student outcome is not available to your department.');
    return $record;
}

function board_exam_student_profile_update(PDO $pdo, array $user, int $recordId, string $departmentName, array $input): void
{
    $current = board_exam_student_profile_lock($pdo, $recordId, $departmentName);
    $email = is_string($input['student_email'] ?? null) ? trim($input['student_email']) : '';
    if ($email !== '' && (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 254)) {
        throw new InvalidArgumentException('Enter a valid student email address.');
    }
    $enrollmentYear = trim((string) ($input['enrollment_year'] ?? ''));
    if ($enrollmentYear !== '' && (!ctype_digit($enrollmentYear) || (int) $enrollmentYear < 1900 || (int) $enrollmentYear > (int) date('Y'))) {
        throw new InvalidArgumentException('Enter a valid year enrolled.');
    }
    $attemptCount = trim((string) ($input['attempt_count'] ?? ''));
    if ($attemptCount !== '' && (!ctype_digit($attemptCount) || (int) $attemptCount < 1 || (int) $attemptCount > 99)) {
        throw new InvalidArgumentException('Enter an attempt count between 1 and 99.');
    }
    if (!in_array($current['first_time'], [true, 't', 1, '1', 'true'], true) && $attemptCount === '') {
        throw new InvalidArgumentException('Enter the total number of exam attempts for a repeat examinee.');
    }
    $firstTime = $attemptCount === '' ? $current['first_time'] : ((int) $attemptCount === 1 ? 'true' : 'false');
    $update = $pdo->prepare(
        "UPDATE board_exam_records
         SET student_email=NULLIF(?,''), enrollment_year=NULLIF(?, '')::smallint,
             attempt_count=NULLIF(?, '')::smallint, first_time=?, review_version=review_version + 1
         WHERE id=?"
    );
    $update->execute([$email, $enrollmentYear, $attemptCount, $firstTime, $recordId]);
    write_audit($pdo, $user, 'updated', 'board_exam_student_details', $recordId, $current['review_status'] === 'draft' ? [] : [
        'student_email_updated' => $email !== '',
        'enrollment_year' => $enrollmentYear === '' ? null : (int) $enrollmentYear,
        'attempt_count' => $attemptCount === '' ? null : (int) $attemptCount,
    ]);
}

function board_exam_decode_upload(mixed $encoded, string $fileName, array $allowedMimes, string $description): array
{
    if (!is_string($encoded) || strlen($encoded) > 7_000_000) {
        throw new InvalidArgumentException("{$description} files must be 5 MB or smaller.");
    }
    $bytes = base64_decode($encoded, true);
    if ($bytes === false || strlen($bytes) > 5 * 1024 * 1024) {
        throw new InvalidArgumentException("Choose a valid {$description} file that is 5 MB or smaller.");
    }
    $mime = (new finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
    if (!in_array($mime, $allowedMimes, true)) {
        throw new InvalidArgumentException("The selected {$description} file type is not supported.");
    }
    $safeName = basename(str_replace('\\', '/', $fileName));
    $safeName = preg_replace('/[\x00-\x1F\x7F]/u', '', $safeName) ?: "{$description}-file";
    return [$encoded, $bytes, $mime, mb_substr($safeName, 0, 255)];
}

function board_exam_student_photo_upload(PDO $pdo, array $user, int $recordId, ?string $departmentName, array $input): void
{
    $current = board_exam_student_profile_lock($pdo, $recordId, $departmentName);
    [$encoded, $bytes, $mime, $fileName] = board_exam_decode_upload(
        $input['file_base64'] ?? null,
        is_string($input['file_name'] ?? null) ? $input['file_name'] : 'student-photo',
        ['image/jpeg', 'image/png', 'image/webp'],
        'photo'
    );
    $statement = $pdo->prepare("UPDATE board_exam_records SET student_photo_data=decode(?, 'base64'), student_photo_mime=?, student_photo_name=? WHERE id=?");
    $statement->execute([$encoded, $mime, $fileName, $recordId]);
    write_audit($pdo, $user, 'uploaded', 'board_exam_student_photo', $recordId, $current['review_status'] === 'draft'
        ? [] : ['file_name' => $fileName, 'mime_type' => $mime, 'size_bytes' => strlen($bytes)]);
}

function board_exam_student_evidence_add(PDO $pdo, array $user, int $recordId, ?string $departmentName, array $input): int
{
    $current = board_exam_student_profile_lock($pdo, $recordId, $departmentName);
    $title = is_string($input['title'] ?? null) ? trim($input['title']) : '';
    if ($title === '' || mb_strlen($title) > 180) throw new InvalidArgumentException('Enter an evidence title of 180 characters or fewer.');
    $url = is_string($input['source_url'] ?? null) ? trim($input['source_url']) : '';
    if ($url !== '') {
        if (!filter_var($url, FILTER_VALIDATE_URL) || !in_array(strtolower((string) parse_url($url, PHP_URL_SCHEME)), ['http', 'https'], true)) {
            throw new InvalidArgumentException('Enter a valid http or https evidence link.');
        }
        $statement = $pdo->prepare('INSERT INTO board_exam_evidence (record_id,title,source_url,uploaded_by) VALUES (?,?,?,?) RETURNING id');
        $statement->execute([$recordId, $title, $url, (int) $user['id']]);
    } else {
        $allowedMimes = [
            'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain',
            'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            'application/zip',
        ];
        [$encoded, $bytes, $mime, $fileName] = board_exam_decode_upload(
            $input['file_base64'] ?? null,
            is_string($input['file_name'] ?? null) ? $input['file_name'] : 'evidence-file',
            $allowedMimes,
            'evidence'
        );
        $statement = $pdo->prepare("INSERT INTO board_exam_evidence (record_id,title,file_name,mime_type,file_data,uploaded_by) VALUES (?,?,?,?,decode(?, 'base64'),?) RETURNING id");
        $statement->execute([$recordId, $title, $fileName, $mime, $encoded, (int) $user['id']]);
    }
    $evidenceId = (int) $statement->fetchColumn();
    write_audit($pdo, $user, 'uploaded', 'board_exam_evidence', $evidenceId, $current['review_status'] === 'draft' ? [] : [
        'record_id' => $recordId,
        'title' => $title,
        'source_url' => $url !== '' ? $url : null,
    ]);
    return $evidenceId;
}
