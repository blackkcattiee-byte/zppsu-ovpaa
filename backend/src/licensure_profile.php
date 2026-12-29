<?php
declare(strict_types=1);

require_once __DIR__ . '/file_upload.php';

function licensure_profile(PDO $pdo, int $attempt, bool $canEdit): array
{
    $scope = getenv('APP_DEMO_DATA') === '1' ? 'TRUE' : 'NOT s.is_demo';
    if (!$canEdit) $scope .= ' AND b.archived_at IS NULL';
    $record = licensure_query($pdo, 'SELECT ' . LICENSURE_EXAM_COLUMNS . LICENSURE_ATTEMPTS . " WHERE b.id = ? AND {$scope}", [$attempt])->fetch();
    if (!$record) throw new OutOfBoundsException('This examination record is unavailable.');
    $attachments = licensure_query($pdo, 'SELECT id, kind, title, source_url, file_name, created_at
        FROM licensure_attachments WHERE attempt_id = ? ORDER BY kind DESC, id DESC', [$attempt])->fetchAll();
    foreach ($attachments as &$attachment) {
        if ($attachment['source_url'] !== null && !preg_match('~^https?://~i', $attachment['source_url'])) {
            $attachment['source_url'] = null;
        }
    }
    unset($attachment);
    return ['record' => $record, 'attachments' => $attachments];
}

function licensure_send_attachment(PDO $pdo, int $id, bool $canEdit): never
{
    $scope = getenv('APP_DEMO_DATA') === '1' ? 'TRUE' : 'NOT s.is_demo';
    if (!$canEdit) $scope .= ' AND b.archived_at IS NULL';
    $attachment = licensure_query($pdo, "SELECT e.kind, e.file_name, e.mime_type, encode(e.file_data, 'base64') AS content
        FROM licensure_attachments e JOIN licensure_attempts b ON b.id = e.attempt_id
        JOIN licensure_students s ON s.id = b.student_id WHERE e.id = ? AND e.file_data IS NOT NULL AND {$scope}", [$id])->fetch();
    if (!$attachment || ($data = base64_decode($attachment['content'], true)) === false) {
        throw new OutOfBoundsException('The attachment is unavailable.');
    }
    $isPhoto = $attachment['kind'] === 'photo' && in_array($attachment['mime_type'], ['image/jpeg', 'image/png', 'image/webp'], true);
    header('X-Content-Type-Options: nosniff');
    header('Content-Type: ' . ($isPhoto ? $attachment['mime_type'] : 'application/octet-stream'));
    header("Content-Disposition: " . ($isPhoto ? 'inline' : 'attachment')
        . "; filename*=UTF-8''" . rawurlencode($attachment['file_name'] ?? 'licensure-evidence'));
    echo $data;
    exit;
}

function licensure_add_attachment(PDO $pdo, array $user, string $kind, array $input): int
{
    $attemptId = licensure_id($input['attempt_id'] ?? null, 'examination record', true);
    licensure_lock($pdo, 'licensure_attempts', $attemptId);
    $photo = $kind === 'photo';
    $title = $photo ? 'Student photo' : licensure_text($input['title'] ?? null, 'evidence title', 180, true);
    $url = $photo ? null : licensure_text($input['source_url'] ?? null, 'evidence URL', 2048);
    $encoded = $mime = $file = null;
    if ($url !== null) {
        if (!filter_var($url, FILTER_VALIDATE_URL) || !preg_match('~^https?://~i', $url)) {
            throw new InvalidArgumentException('Enter a valid HTTP or HTTPS evidence link.');
        }
    } else {
        $allowed = ['image/jpeg', 'image/png', 'image/webp'];
        if (!$photo) array_push($allowed, 'application/pdf', 'text/plain', 'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            'application/zip');
        [$encoded, , $mime, $file] = portal_decode_upload($input['file_base64'] ?? null,
            licensure_text($input['file_name'] ?? null, 'file name', 255) ?? 'licensure-file',
            $allowed, $photo ? 'photo' : 'evidence');
    }
    $insert = 'INSERT INTO licensure_attachments
        (attempt_id, kind, title, source_url, file_name, mime_type, file_data, uploaded_by)
        VALUES (?, ?, ?, ?, ?, ?, decode(?, \'base64\'), ?)';
    if ($photo) $insert .= " ON CONFLICT (attempt_id) WHERE kind = 'photo' DO UPDATE SET file_name = EXCLUDED.file_name,
        mime_type = EXCLUDED.mime_type, file_data = EXCLUDED.file_data, uploaded_by = EXCLUDED.uploaded_by, created_at = NOW()";
    $id = (int) licensure_query($pdo, $insert . ' RETURNING id',
        [$attemptId, $kind, $title, $url, $file, $mime, $encoded, $user['id']])->fetchColumn();
    write_audit($pdo, $user, 'uploaded', 'licensure_attempt', $attemptId, ['attachment_id' => $id, 'kind' => $kind, 'title' => $title]);
    return $id;
}
