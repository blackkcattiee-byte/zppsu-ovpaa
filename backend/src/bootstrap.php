<?php
declare(strict_types=1);
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/session_handler.php';

const PORTAL_MIN_PASSWORD_LENGTH = 8;
const PORTAL_ACCOUNT_ROLES = ['vpaa', 'iqa', 'lemu'];

ini_set('session.use_strict_mode', '1');
session_set_save_handler(new NeonSessionHandler(), true);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowedOrigins = array_values(array_unique(array_filter(array_map(
    'trim',
    array_merge(
        explode(',', getenv('FRONTEND_ORIGINS') ?: ''),
        ['https://zppsuovpaa.vercel.app']
    )
))));
if ($origin !== '' && in_array($origin, $allowedOrigins, true)) {
    header("Access-Control-Allow-Origin: {$origin}");
    header('Access-Control-Allow-Credentials: true');
    header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, X-Licensure-Import, X-Workspace-Upload');
    header('Vary: Origin');
}
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function portal_account_allowed(string $email): bool
{
    if (getenv('APP_DEMO_DATA') === '1') return true;

    return !in_array(strtolower($email), [
        'demo.lemu@example.test',
        'zppsu.lemu@example.test',
        'zppsu.iqa@example.test',
        'zppsu.vpaa@example.test',
        'demo.iqa@example.test',
        'demo.vpaa@example.test',
    ], true);
}

function portal_password_account(PDO $pdo, string $email, #[\SensitiveParameter] string $password): ?array
{
    $query = $pdo->prepare('SELECT a.id, a.display_name, a.email, a.role, a.password_hash,
            a.password_reset_version, p.version AS photo_version
        FROM accounts a LEFT JOIN account_photos p ON p.account_id = a.id
        WHERE a.email = :email AND a.active = TRUE');
    $query->execute(['email' => $email]);
    $account = $query->fetch();
    if (!$account || !in_array($account['role'], PORTAL_ACCOUNT_ROLES, true)
        || !portal_account_allowed($account['email']) || !password_verify($password, $account['password_hash'])) {
        return null;
    }

    unset($account['password_hash']);
    return $account;
}

function portal_session_user(): ?array
{
    $user = $_SESSION['user'] ?? null;
    if (!$user) return null;

    $query = db()->prepare('SELECT display_name, email, role, password_reset_version FROM accounts WHERE id = ? AND active');
    $query->execute([$user['id']]);
    $current = $query->fetch();
    if (!$current || $current['role'] !== $user['role'] || !in_array($current['role'], PORTAL_ACCOUNT_ROLES, true)
        || !portal_account_allowed($current['email'])
        || (string) $current['password_reset_version'] !== (string) ($_SESSION['password_reset_version'] ?? 0)) {
        unset($_SESSION['user']);
        return null;
    }
    unset($current['password_reset_version']);
    return $current + ['id' => $user['id']];
}

function portal_new_password_error(mixed $password): ?string
{
    if (!is_string($password) || $password === '') return 'Enter a new password.';
    if (strlen($password) < PORTAL_MIN_PASSWORD_LENGTH) {
        return 'Use at least ' . PORTAL_MIN_PASSWORD_LENGTH . ' characters.';
    }
    if (str_contains($password, "\0")) return 'Remove the null character from your password.';
    if (PASSWORD_DEFAULT === PASSWORD_BCRYPT && strlen($password) > 72) {
        return 'Use a password of 72 bytes or fewer.';
    }
    return null;
}

function json_input(): array
{
    $data = json_decode(file_get_contents('php://input') ?: '', true);
    if (!is_array($data)) {
        http_response_code(400);
        echo json_encode(['error' => 'Request body must be a JSON object.']);
        exit;
    }
    return $data;
}

function write_audit(PDO $pdo, array $user, string $action, string $entity, int $id, array $details = []): void
{
    $stmt = $pdo->prepare('INSERT INTO audit_logs (account_id, action, entity, entity_id, details) VALUES (?, ?, ?, ?, ?::jsonb)');
    $stmt->execute([$user['id'], $action, $entity, $id, json_encode($details, JSON_THROW_ON_ERROR)]);
}

function respond(callable $action): never
{
    try {
        echo json_encode($action(), JSON_THROW_ON_ERROR);
    } catch (Throwable $error) {
        error_log((string) $error);
        http_response_code(500);
        echo json_encode(['error' => 'The server could not complete the request.']);
    }
    exit;
}

function portal_csv_line($stream, array $values): void
{
    foreach ($values as &$value) {
        if (is_string($value) && preg_match('/^[\x00-\x20]*[=+\-@]/', $value)) $value = "'" . $value;
    }
    unset($value);
    fputcsv($stream, $values, ',', '"', '');
}
