<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../src/db.php';

$email = 'lemu@zppsu.edu.ph';
$password = getenv('LEMU_PASSWORD');
if ($password === false || strlen($password) < 8 || str_contains($password, "\0")
    || (PASSWORD_DEFAULT === PASSWORD_BCRYPT && strlen($password) > 72)) {
    fwrite(STDERR, "Set LEMU_PASSWORD to a valid password of at least eight characters.\n");
    exit(1);
}

try {
    $pdo = db();
    $pdo->beginTransaction();
    $pdo->exec("SELECT pg_advisory_xact_lock(hashtext('zppsu_provision_lemu'))");
    $lookup = $pdo->prepare('SELECT id, email, role, active, password_hash FROM accounts WHERE lower(email) = ? FOR UPDATE');
    $lookup->execute([$email]);
    $matches = $lookup->fetchAll();
    if (count($matches) > 1 || ($matches && $matches[0]['role'] !== 'lemu')) {
        throw new DomainException('The LEMU email is already assigned to another account.');
    }

    $account = $matches[0] ?? null;
    if (!$account) {
        $insert = $pdo->prepare("INSERT INTO accounts (display_name, email, password_hash, role)
            VALUES ('LEMU', ?, ?, 'lemu') RETURNING id");
        $insert->execute([$email, password_hash($password, PASSWORD_DEFAULT)]);
        $id = $insert->fetchColumn();
        $action = 'created';
    } elseif ($account['email'] !== $email || !$account['active'] || !password_verify($password, $account['password_hash'])) {
        $id = $account['id'];
        $update = $pdo->prepare('UPDATE accounts SET email = ?, password_hash = ?, active = TRUE,
            password_reset_version = password_reset_version + 1 WHERE id = ?');
        $update->execute([$email, password_hash($password, PASSWORD_DEFAULT), $id]);
        $clearCodes = $pdo->prepare('DELETE FROM password_reset_codes WHERE account_id = ?');
        $clearCodes->execute([$id]);
        $action = 'updated';
    } else {
        $pdo->commit();
        fwrite(STDOUT, "The LEMU account is already configured for {$email}.\n");
        exit;
    }

    $audit = $pdo->prepare("INSERT INTO audit_logs (action, entity, entity_id, details)
        VALUES (?, 'account', ?, jsonb_build_object('email', ?::text, 'role', 'lemu', 'source', 'cli'))");
    $audit->execute([$action, $id, $email]);
    $pdo->commit();
    fwrite(STDOUT, "LEMU account {$action} for {$email}.\n");
} catch (DomainException $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    fwrite(STDERR, $error->getMessage() . "\n");
    exit(1);
} catch (Throwable $error) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    fwrite(STDERR, "Could not provision the LEMU account. Check the database connection and schema.\n");
    exit(1);
}
