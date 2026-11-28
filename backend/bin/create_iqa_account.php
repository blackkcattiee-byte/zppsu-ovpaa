<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../src/db.php';

$name = trim((string) (getenv('IQA_DISPLAY_NAME') ?: 'Quality Improvement and Accreditation'));
$email = trim((string) (getenv('IQA_EMAIL') ?: ''));
$password = (string) (getenv('IQA_PASSWORD') ?: '');
if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 6) {
    fwrite(STDERR, "Set IQA_EMAIL, IQA_PASSWORD (at least 6 characters), and optionally IQA_DISPLAY_NAME in the process environment.\n");
    exit(1);
}

try {
    $pdo = db();
    $statement = $pdo->prepare(
        "INSERT INTO accounts (display_name, email, password_hash, role)
         VALUES (:display_name, :email, :password_hash, 'iqa')
         ON CONFLICT (email) DO NOTHING"
    );
    $statement->execute([
        'display_name' => $name,
        'email' => $email,
        'password_hash' => password_hash($password, PASSWORD_DEFAULT),
    ]);
    if ($statement->rowCount() === 1) {
        fwrite(STDOUT, "IQA account created for {$email}.\n");
    } else {
        fwrite(STDOUT, "An account for {$email} already exists; no changes were made.\n");
        exit(2);
    }
} catch (Throwable $error) {
    error_log((string) $error);
    fwrite(STDERR, "Could not create the IQA account. Confirm the database is reachable and schema.sql has been applied.\n");
    exit(1);
}
