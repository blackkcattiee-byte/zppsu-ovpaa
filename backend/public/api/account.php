<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;

respond(function (): array {
    $method = $_SERVER['REQUEST_METHOD'] ?? '';
    if (!in_array($method, ['GET', 'POST'], true)) {
        header('Allow: GET, POST');
        http_response_code(405);
        return ['error' => 'Method not allowed.'];
    }

    session_start();
    $user = portal_session_user();
    if (!$user) {
        http_response_code(401);
        return ['error' => 'Sign in to access My Account.'];
    }

    $pdo = db();
    $query = $pdo->prepare('SELECT display_name, email, role, password_hash FROM accounts WHERE id = ? AND active = TRUE');
    $query->execute([$user['id']]);
    $account = $query->fetch();
    if (!$account || !portal_account_allowed($account['email'])) {
        http_response_code(401);
        return ['error' => 'Your account is no longer available.'];
    }

    $roleLabel = match ($account['role']) {
        'cet_dean' => 'CET Dean',
        'cet_chair' => 'CET Chair',
        'cte_dean' => 'CTE Dean',
        'cte_chair' => 'CTE Chair',
        'iqa' => 'Institutional Quality Assurance',
        default => null,
    };
    if ($roleLabel === null) {
        http_response_code(403);
        return ['error' => 'My Account is available to CET, CTE, and IQA users.'];
    }

    if ($method === 'GET') {
        return ['profile' => [
            'display_name' => $account['display_name'],
            'username' => $account['email'],
            'email' => $account['email'],
            'role_label' => $roleLabel,
        ], 'minimum_password_length' => PORTAL_MIN_PASSWORD_LENGTH];
    }

    $contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '', 2)[0]));
    if ($contentType !== 'application/json') {
        http_response_code(415);
        return ['error' => 'Use application/json to change your password.'];
    }

    $input = json_input();
    $current = $input['current_password'] ?? null;
    $new = $input['new_password'] ?? null;
    $confirmation = $input['confirm_password'] ?? null;
    $errors = [];

    if (!is_string($current) || $current === '') {
        $errors['current_password'] = 'Enter your current password.';
    } elseif (str_contains($current, "\0") || !password_verify($current, $account['password_hash'])) {
        $errors['current_password'] = 'Your current password is incorrect.';
    }

    if (!is_string($new) || $new === '') {
        $errors['new_password'] = 'Enter a new password.';
    } elseif (strlen($new) < PORTAL_MIN_PASSWORD_LENGTH) {
        $errors['new_password'] = 'Use at least ' . PORTAL_MIN_PASSWORD_LENGTH . ' characters.';
    } elseif (str_contains($new, "\0")) {
        $errors['new_password'] = 'Remove the null character from your password.';
    } elseif (PASSWORD_DEFAULT === PASSWORD_BCRYPT && strlen($new) > 72) {
        $errors['new_password'] = 'Use a password of 72 bytes or fewer.';
    }

    if (!is_string($confirmation) || $confirmation === '') {
        $errors['confirm_password'] = 'Confirm your new password.';
    } elseif ($new !== $confirmation) {
        $errors['confirm_password'] = 'The new passwords do not match.';
    }

    if ($errors !== []) {
        http_response_code(422);
        return ['field_errors' => $errors];
    }

    // Match the verified hash so concurrent changes cannot overwrite each other.
    $update = $pdo->prepare('UPDATE accounts SET password_hash = ? WHERE id = ? AND active = TRUE AND role = ? AND email = ? AND password_hash = ?');
    $update->execute([password_hash($new, PASSWORD_DEFAULT), $user['id'], $account['role'], $account['email'], $account['password_hash']]);
    if ($update->rowCount() !== 1) {
        http_response_code(409);
        return ['error' => 'Your account changed while saving. Check your current password and try again.'];
    }

    return ['ok' => true];
});
