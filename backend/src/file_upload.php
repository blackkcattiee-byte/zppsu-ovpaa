<?php
declare(strict_types=1);

function portal_decode_upload(mixed $encoded, string $fileName, array $allowedMimes, string $description): array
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
