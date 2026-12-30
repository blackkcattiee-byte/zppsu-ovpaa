<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/annual_records.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    http_response_code(405);
    exit;
}
session_start();
$user = portal_session_user();
session_write_close();
if (!$user || !in_array($user['role'], ['iqa', 'vpaa'], true)) {
    http_response_code($user ? 403 : 401);
    exit;
}
$id = filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$scope = accreditation_record_scope($user['role'] === 'iqa');
$document = $id ? licensure_query(db(), "SELECT doc.filename, encode(doc.contents, 'base64') AS contents
    FROM accreditation_documents doc JOIN program_accreditations a ON a.id = doc.accreditation_id
    WHERE doc.id = ? AND {$scope}", [$id])->fetch() : false;
if (!$document) {
    http_response_code(404);
    exit;
}
header('Content-Type: application/pdf');
header('X-Content-Type-Options: nosniff');
header('Content-Disposition: attachment; filename="accreditation-evidence.pdf"; filename*=UTF-8\'\'' . rawurlencode($document['filename']));
echo base64_decode($document['contents'], true);
