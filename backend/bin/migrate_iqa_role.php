<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../src/db.php';

try {
    db();
    fwrite(STDOUT, "IQA role migration completed.\n");
} catch (Throwable $error) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    error_log((string) $error);
    fwrite(STDERR, "Could not migrate the account role constraint.\n");
    exit(1);
}
