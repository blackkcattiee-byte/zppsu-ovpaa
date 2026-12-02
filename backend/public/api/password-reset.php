<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/password_reset.php';

respond(function (): array {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        header('Allow: POST');
        http_response_code(405);
        return ['error' => 'Method not allowed.'];
    }

    $contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '', 2)[0]));
    if ($contentType !== 'application/json') {
        http_response_code(415);
        return ['error' => 'Use application/json to reset your password.'];
    }

    $input = json_input();
    $action = $input['action'] ?? '';
    if ($action === 'request') return request_password_reset($input);
    if ($action === 'reset') return complete_password_reset($input);

    http_response_code(400);
    return ['error' => 'Unknown password reset action.'];
});
