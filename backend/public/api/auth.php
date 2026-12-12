<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;

$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'secure' => $https,
    'httponly' => true,
    'samesite' => $https ? 'None' : 'Lax',
]);
session_start();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    respond(function (): array {
        $user = portal_session_user();
        if (!$user) {
            http_response_code(401);
            return ['error' => 'Not signed in.'];
        }
        $query = db()->prepare('SELECT version FROM account_photos WHERE account_id = ?');
        $query->execute([$user['id']]);
        return ['user' => $user + ['photo_version' => $query->fetchColumn() ?: null]];
    });
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: GET, POST');
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed.']);
    exit;
}

$input = json_input();
$action = $input['action'] ?? 'login';

if ($action === 'logout') {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires' => time() - 42000,
            'path' => $params['path'],
            'domain' => $params['domain'],
            'secure' => $params['secure'],
            'httponly' => $params['httponly'],
            'samesite' => 'Lax',
        ]);
    }
    session_destroy();
    echo json_encode(['ok' => true]);
    exit;
}

$email = trim((string) ($input['email'] ?? ''));
$password = (string) ($input['password'] ?? '');
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $password === '') {
    http_response_code(400);
    echo json_encode(['error' => 'Enter a valid email and password.']);
    exit;
}

respond(function () use ($email, $password): array {
    $query = db()->prepare('SELECT a.id, a.display_name, a.email, a.role, a.password_hash,
            a.password_reset_version, p.version AS photo_version
        FROM accounts a LEFT JOIN account_photos p ON p.account_id = a.id
        WHERE a.email = :email AND a.active = TRUE');
    $query->execute(['email' => $email]);
    $account = $query->fetch();
    if (!$account || !portal_account_allowed($account['email']) || !password_verify($password, $account['password_hash'])) {
        http_response_code(401);
        return ['error' => 'Email or password is incorrect.'];
    }

    session_regenerate_id(true);
    $_SESSION['password_reset_version'] = (string) $account['password_reset_version'];
    $_SESSION['user'] = [
        'id' => (int) $account['id'],
        'display_name' => $account['display_name'],
        'email' => $account['email'],
        'role' => $account['role'],
    ];
    return ['user' => $_SESSION['user'] + ['photo_version' => $account['photo_version']]];
});
