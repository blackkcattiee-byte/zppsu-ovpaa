<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../src/db.php';

try {
    $pdo = db();
    $pdo->beginTransaction();
    $pdo->exec('ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_role_check');
    $pdo->exec("UPDATE accounts SET role = 'iqa' WHERE role = 'qia'");
    $pdo->exec("UPDATE accounts SET display_name = 'Institutional Quality Assurance' WHERE role = 'iqa' AND lower(display_name) = 'quality improvement and accreditation'");
    $pdo->exec("ALTER TABLE accounts ADD CONSTRAINT accounts_role_check CHECK (role IN ('vpaa','iqa','cet_dean','cet_chair','cte_dean','cte_chair'))");
    $pdo->commit();
    fwrite(STDOUT, "IQA role migration completed.\n");
} catch (Throwable $error) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    error_log((string) $error);
    fwrite(STDERR, "Could not migrate the account role constraint.\n");
    exit(1);
}
