<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;

const MAX_ACCOUNT_PHOTO_BYTES = 4 * 1024 * 1024;
const MAX_ACCOUNT_PHOTO_PIXELS = 25_000_000;

respond(function (): array {
    $method = $_SERVER['REQUEST_METHOD'] ?? '';
    if (!in_array($method, ['GET', 'PATCH'], true)) {
        header('Allow: GET, PATCH');
        http_response_code(405);
        return ['error' => 'Method not allowed.'];
    }

    session_start();
    $user = portal_session_user();
    $resetVersion = $_SESSION['password_reset_version'] ?? 0;
    session_write_close();
    if (!$user) {
        http_response_code(401);
        return ['error' => 'Sign in to access your profile picture.'];
    }

    $pdo = db();
    $account = [$user['id'], $user['email'], $resetVersion];
    if ($method === 'GET') {
        $query = $pdo->prepare("SELECT p.media_type, encode(p.image_data, 'base64') AS image_data
            FROM account_photos p JOIN accounts a ON a.id = p.account_id
            WHERE a.id = ? AND a.email = ? AND a.password_reset_version = ? AND a.active = TRUE");
        $query->execute($account);
        $photo = $query->fetch();
        if (!$photo) {
            http_response_code(404);
            return ['error' => 'No profile picture has been saved.'];
        }
        header('Content-Type: ' . $photo['media_type']);
        header('X-Content-Type-Options: nosniff');
        header("Content-Security-Policy: sandbox; default-src 'none'");
        echo base64_decode($photo['image_data']);
        exit;
    }

    $image = file_get_contents('php://input', false, null, 0, MAX_ACCOUNT_PHOTO_BYTES + 1);
    if ($image === false || $image === '') {
        http_response_code(422);
        return ['error' => 'Choose a profile picture to upload.'];
    }
    if (strlen($image) > MAX_ACCOUNT_PHOTO_BYTES) {
        http_response_code(413);
        return ['error' => 'Choose a picture that is 4 MB or smaller.'];
    }

    $dimensions = @getimagesizefromstring($image);
    $mediaType = (new finfo(FILEINFO_MIME_TYPE))->buffer($image);
    if (!$dimensions || !in_array($mediaType, ['image/jpeg', 'image/png', 'image/webp'], true)
        || $mediaType !== $dimensions['mime'] || $dimensions[0] < 1 || $dimensions[1] < 1) {
        http_response_code(422);
        return ['error' => 'Choose a valid JPEG, PNG, or WebP picture.'];
    }
    if ($dimensions[0] * $dimensions[1] > MAX_ACCOUNT_PHOTO_PIXELS) {
        http_response_code(422);
        return ['error' => 'Choose a picture that is 25 megapixels or smaller.'];
    }

    $version = hash('sha256', $image);
    $update = $pdo->prepare("INSERT INTO account_photos (account_id, media_type, image_data, version)
        SELECT id, ?, decode(?, 'base64'), ? FROM accounts
        WHERE id = ? AND email = ? AND password_reset_version = ? AND active = TRUE
        ON CONFLICT (account_id) DO UPDATE
        SET media_type = EXCLUDED.media_type, image_data = EXCLUDED.image_data, version = EXCLUDED.version");
    $update->execute([$mediaType, base64_encode($image), $version, ...$account]);
    if ($update->rowCount() !== 1) {
        http_response_code(401);
        return ['error' => 'Sign in again to update your profile picture.'];
    }

    return ['photo_version' => $version];
});
