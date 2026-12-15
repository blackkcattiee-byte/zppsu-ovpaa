<?php
declare(strict_types=1);
require_once __DIR__ . '/gmail.php';

const PASSWORD_RESET_MINUTES = 10;
const PASSWORD_RESET_CODE_ATTEMPTS = 5;

function password_reset_request_allowed(PDO $pdo, string $key, int $limit): bool
{
    $query = $pdo->prepare("INSERT INTO password_reset_limits (request_key, attempts, expires_at)
        VALUES (?, 1, NOW() + INTERVAL '15 minutes')
        ON CONFLICT (request_key) DO UPDATE SET
            attempts = CASE WHEN password_reset_limits.expires_at <= NOW() THEN 1 ELSE password_reset_limits.attempts + 1 END,
            expires_at = CASE WHEN password_reset_limits.expires_at <= NOW() THEN EXCLUDED.expires_at ELSE password_reset_limits.expires_at END
        WHERE password_reset_limits.expires_at <= NOW() OR password_reset_limits.attempts < ?
        RETURNING attempts");
    $query->execute([hash('sha256', $key), $limit]);
    return $query->fetchColumn() !== false;
}

function request_password_reset(array $input): array
{
    $email = is_string($input['email'] ?? null) ? trim($input['email']) : '';
    if (strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        http_response_code(400);
        return ['error' => 'Enter a valid email address.'];
    }

    $sender = gmail_sender_config();
    $emailUnavailable = ['error' => 'We couldn’t email a reset code right now. Please try again later.'];
    if ($sender === null) {
        http_response_code(503);
        return $emailUnavailable;
    }

    $pdo = db();
    $address = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    if (!password_reset_request_allowed($pdo, 'address:' . $address, 100)
        || !password_reset_request_allowed($pdo, 'email:' . strtolower($email), 3)) {
        http_response_code(429);
        return ['error' => 'Too many code requests. Wait up to 15 minutes and try again.'];
    }
    $pdo->exec('DELETE FROM password_reset_limits WHERE expires_at <= NOW()');

    // Check the shared sender before looking up an account so mail authorization errors apply to every address.
    try {
        $accessToken = gmail_access_token($sender);
    } catch (Throwable $error) {
        error_log('Password reset email unavailable: ' . $error->getMessage());
        http_response_code(503);
        return $emailUnavailable;
    }

    $challenge = bin2hex(random_bytes(32));
    $response = [
        'challenge' => $challenge,
        'message' => 'If this email is registered, look for your six-digit code in your inbox or spam folder. If it hasn’t arrived after a minute, select Resend code.',
    ];

    // Use the same address matching as sign-in and deliver only to the stored address.
    $query = $pdo->prepare('SELECT id, email, password_hash FROM accounts WHERE email = ? AND active = TRUE');
    $query->execute([$email]);
    $account = $query->fetch();
    if (!$account || !portal_account_allowed($account['email'])) return $response;

    $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    $pdo->exec('DELETE FROM password_reset_codes WHERE expires_at <= NOW()');
    $insert = $pdo->prepare("INSERT INTO password_reset_codes (challenge_hash, account_id, account_email, password_fingerprint, code_hash, expires_at)
        VALUES (?, ?, ?, ?, ?, NOW() + CAST(? AS INTEGER) * INTERVAL '1 minute')");
    // The challenge is held by the browser. A database read alone cannot reveal a verifiable six-digit code.
    $insert->execute([
        hash('sha256', $challenge), $account['id'], $account['email'], hash('sha256', $account['password_hash']),
        hash_hmac('sha256', $code, $challenge), PASSWORD_RESET_MINUTES,
    ]);

    try {
        gmail_send_reset_code($sender['sender'], $accessToken, $account['email'], $code, PASSWORD_RESET_MINUTES);
    } catch (Throwable $error) {
        // A timed-out delivery can still arrive. Keep its code usable until expiry.
        error_log('Password reset email failed: ' . $error->getMessage());
    }
    return $response;
}

function complete_password_reset(array $input): array
{
    $challenge = $input['challenge'] ?? null;
    $code = $input['code'] ?? null;
    $invalidCode = 'That code is incorrect, expired, or used up. Try again or request a new code.';
    if (!is_string($challenge) || !preg_match('/\A[a-f0-9]{64}\z/', $challenge)
        || !is_string($code) || !preg_match('/\A[0-9]{6}\z/', $code)) {
        http_response_code(400);
        return ['error' => $invalidCode];
    }

    $password = $input['new_password'] ?? null;
    $error = portal_new_password_error($password);
    if ($error !== null || $password !== ($input['confirm_password'] ?? null)) {
        http_response_code(422);
        return ['error' => $error ?? 'The new passwords do not match.'];
    }

    $pdo = db();
    $challengeHash = hash('sha256', $challenge);
    $pdo->beginTransaction();
    try {
        // Serialize attempts for the account, then re-read the code after acquiring the lock.
        $query = $pdo->prepare('SELECT id, email, password_hash FROM accounts
            WHERE active = TRUE AND id = (SELECT account_id FROM password_reset_codes WHERE challenge_hash = ?)
            FOR NO KEY UPDATE');
        $query->execute([$challengeHash]);
        $account = $query->fetch();

        $codeQuery = $pdo->prepare('SELECT account_email, password_fingerprint, code_hash FROM password_reset_codes
            WHERE challenge_hash = ? AND expires_at > clock_timestamp() AND failed_attempts < ?');
        $codeQuery->execute([$challengeHash, PASSWORD_RESET_CODE_ATTEMPTS]);
        $savedCode = $codeQuery->fetch();
        if (!$account || !$savedCode || !portal_account_allowed($account['email']) || $account['email'] !== $savedCode['account_email']
            || !hash_equals($savedCode['password_fingerprint'], hash('sha256', $account['password_hash']))) {
            $pdo->rollBack();
            http_response_code(400);
            return ['error' => $invalidCode];
        }
        if (!hash_equals($savedCode['code_hash'], hash_hmac('sha256', $code, $challenge))) {
            $recordFailure = $pdo->prepare('UPDATE password_reset_codes SET failed_attempts = failed_attempts + 1 WHERE challenge_hash = ?');
            $recordFailure->execute([$challengeHash]);
            $pdo->commit();
            http_response_code(400);
            return ['error' => $invalidCode];
        }

        if (password_verify($password, $account['password_hash'])) {
            $pdo->rollBack();
            http_response_code(422);
            return ['error' => 'Choose a password different from your current password.'];
        }

        $passwordHash = password_hash($password, PASSWORD_DEFAULT);
        $update = $pdo->prepare('UPDATE accounts SET password_hash = ?, password_reset_version = password_reset_version + 1
            WHERE id = ? RETURNING password_hash');
        $update->execute([$passwordHash, $account['id']]);
        if ($update->fetchColumn() !== $passwordHash) {
            throw new RuntimeException('Password reset update did not store the new password hash.');
        }
        $delete = $pdo->prepare('DELETE FROM password_reset_codes WHERE account_id = ?');
        $delete->execute([$account['id']]);
        write_audit($pdo, $account, 'password_reset', 'account', (int) $account['id']);
        if (!$pdo->commit()) {
            throw new RuntimeException('Password reset could not commit.');
        }

        $verified = portal_password_account($pdo, $account['email'], $password);
        if (!$verified || (int) $verified['id'] !== (int) $account['id']) {
            error_log('Password reset failed sign-in verification after commit.');
            http_response_code(409);
            return ['error' => 'We couldn’t verify the new password for sign-in. Request a new code and try again.'];
        }

        return ['ok' => true, 'email' => $verified['email']];
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}
