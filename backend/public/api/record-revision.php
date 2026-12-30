<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    http_response_code(405);
    exit;
}
session_start();
$user = portal_session_user();
session_write_close();
if (!$user) {
    http_response_code(401);
    echo json_encode(['error' => 'Sign in to view record updates.']);
    exit;
}
respond(static fn () => ['revision' => portal_record_revision(db())]);
