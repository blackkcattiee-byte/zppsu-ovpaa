<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../src/db.php';

$email = trim((string) (getenv('VPAA_EMAIL') ?: ''));
$password = (string) (getenv('VPAA_PASSWORD') ?: '');
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $password === '') {
    fwrite(STDERR, "Set VPAA_EMAIL and VPAA_PASSWORD in the process environment.\n");
    exit(1);
}

try {
    $pdo = db();
    $statement = $pdo->prepare(
        "INSERT INTO accounts (display_name, email, password_hash, role)
         VALUES (:display_name, :email, :password_hash, 'vpaa')
         ON CONFLICT (email) DO NOTHING"
    );
    $statement->execute([
        'display_name' => 'Office of the Vice President for Academic Affairs',
        'email' => $email,
        'password_hash' => password_hash($password, PASSWORD_DEFAULT),
    ]);

    if ($statement->rowCount() === 1) {
        fwrite(STDOUT, "VPAA account created for {$email}.\n");
    } else {
        fwrite(STDOUT, "An account for {$email} already exists; no changes were made.\n");
        exit(2);
    }
} catch (Throwable $error) {
    error_log((string) $error);
    fwrite(STDERR, "Could not create the VPAA account. Confirm the database is reachable and schema.sql has been applied.\n");
    exit(1);
}
