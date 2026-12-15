<?php
declare(strict_types=1);

function gmail_sender_config(): ?array
{
    $sender = trim((string) getenv('GMAIL_SENDER_EMAIL'));
    $clientId = trim((string) getenv('GMAIL_CLIENT_ID'));
    $clientSecret = trim((string) getenv('GMAIL_CLIENT_SECRET'));
    $refreshToken = trim((string) getenv('GMAIL_REFRESH_TOKEN'));
    if (!function_exists('curl_init') || !filter_var($sender, FILTER_VALIDATE_EMAIL)
        || $clientId === '' || $clientSecret === '' || $refreshToken === '') {
        return null;
    }
    return compact('sender', 'clientId', 'clientSecret', 'refreshToken');
}

function gmail_post(string $url, string $body, array $headers, string $operation): array
{
    $request = curl_init($url);
    curl_setopt_array($request, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $body,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT => 5,
    ]);
    $response = curl_exec($request);
    $status = curl_getinfo($request, CURLINFO_RESPONSE_CODE);
    if ($response === false) {
        throw new RuntimeException("Gmail {$operation} failed (cURL " . curl_errno($request) . ').');
    }
    if ($status !== 200) {
        $body = json_decode($response, true);
        $reason = $body['error'] ?? null;
        if (is_array($reason)) $reason = $reason['status'] ?? null;
        $detail = is_string($reason) && preg_match('/\A[A-Za-z_]{1,50}\z/', $reason) ? ", {$reason}" : '';
        throw new RuntimeException("Gmail {$operation} failed (HTTP {$status}{$detail}).");
    }
    return json_decode($response, true, flags: JSON_THROW_ON_ERROR);
}

function gmail_access_token(array $config): string
{
    $token = gmail_post('https://oauth2.googleapis.com/token', http_build_query([
        'client_id' => $config['clientId'],
        'client_secret' => $config['clientSecret'],
        'refresh_token' => $config['refreshToken'],
        'grant_type' => 'refresh_token',
    ]), ['Content-Type: application/x-www-form-urlencoded'], 'authorization');
    $accessToken = $token['access_token'] ?? '';
    if (!is_string($accessToken) || !preg_match('/\A[A-Za-z0-9._~+\/=-]+\z/', $accessToken)) {
        throw new RuntimeException('Gmail did not return an access token.');
    }
    $scope = $token['scope'] ?? null;
    if (is_string($scope) && !array_intersect(explode(' ', $scope), [
        'https://www.googleapis.com/auth/gmail.send',
        'https://www.googleapis.com/auth/gmail.compose',
        'https://www.googleapis.com/auth/gmail.modify',
        'https://mail.google.com/',
    ])) {
        throw new RuntimeException('The Gmail OAuth token lacks permission to send email.');
    }
    return $accessToken;
}

function gmail_send_reset_code(string $sender, string $accessToken, string $recipient, string $code, int $minutes): void
{
    if (!filter_var($recipient, FILTER_VALIDATE_EMAIL)) throw new RuntimeException('Invalid recovery email address.');

    $message = implode("\r\n", [
        "From: ZPPSU Academic Affairs Portal <{$sender}>",
        "To: <{$recipient}>",
        'Subject: Your ZPPSU portal password reset code',
        'Date: ' . gmdate(DATE_RFC2822),
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        '',
        'Enter this code on the password reset screen in the ZPPSU Academic Affairs Portal.',
        '',
        "Your password reset code is {$code}.",
        '',
        "This code expires in {$minutes} minutes and can be used once. Keep the code private.",
        'If you did not request a password reset, you can ignore this email.',
        '',
    ]);
    $raw = rtrim(strtr(base64_encode($message), '+/', '-_'), '=');
    $sent = gmail_post('https://gmail.googleapis.com/gmail/v1/users/' . rawurlencode($sender) . '/messages/send',
        json_encode(['raw' => $raw], JSON_THROW_ON_ERROR),
        ['Content-Type: application/json', 'Authorization: Bearer ' . $accessToken],
        'delivery');
    if (!is_string($sent['id'] ?? null) || $sent['id'] === '') {
        throw new RuntimeException('Gmail did not confirm the reset email.');
    }
}
