<?php
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$id = filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT);

respond(function () use ($method, $id) {
    $pdo = db();
    if ($method === 'GET') {
        if ($id) {
            $stmt = $pdo->prepare('SELECT id, title, description, created_at FROM items WHERE id = ?');
            $stmt->execute([$id]);
            $item = $stmt->fetch();
            if (!$item) { http_response_code(404); return ['error' => 'Item not found.']; }
            return $item;
        }
        return $pdo->query('SELECT id, title, description, created_at FROM items ORDER BY id DESC')->fetchAll();
    }
    if ($method === 'POST') {
        $data = json_input();
        $title = trim((string) ($data['title'] ?? ''));
        $description = trim((string) ($data['description'] ?? ''));
        if ($title === '' || mb_strlen($title) > 200) {
            http_response_code(422); return ['error' => 'Title is required and must be at most 200 characters.'];
        }
        $stmt = $pdo->prepare('INSERT INTO items (title, description) VALUES (?, ?) RETURNING id, title, description, created_at');
        $stmt->execute([$title, $description]);
        http_response_code(201); return $stmt->fetch();
    }
    if ($method === 'PATCH' && $id) {
        $data = json_input();
        $title = trim((string) ($data['title'] ?? ''));
        $description = trim((string) ($data['description'] ?? ''));
        if ($title === '' || mb_strlen($title) > 200) {
            http_response_code(422); return ['error' => 'Title is required and must be at most 200 characters.'];
        }
        $stmt = $pdo->prepare('UPDATE items SET title = ?, description = ? WHERE id = ? RETURNING id, title, description, created_at');
        $stmt->execute([$title, $description, $id]);
        $item = $stmt->fetch();
        if (!$item) { http_response_code(404); return ['error' => 'Item not found.']; }
        return $item;
    }
    if ($method === 'DELETE' && $id) {
        $stmt = $pdo->prepare('DELETE FROM items WHERE id = ?');
        $stmt->execute([$id]);
        if (!$stmt->rowCount()) { http_response_code(404); return ['error' => 'Item not found.']; }
        http_response_code(204); return null;
    }
    header('Allow: GET, POST, PATCH, DELETE');
    http_response_code(405); return ['error' => 'Method not allowed.'];
});
