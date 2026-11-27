<?php
declare(strict_types=1);

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) return $pdo;

    $url = getenv('DATABASE_URL');
    if ($url) {
        $parts = parse_url($url);
        if ($parts === false) throw new RuntimeException('Invalid DATABASE_URL');
        $host = $parts['host'] ?? 'localhost';
        $port = $parts['port'] ?? 5432;
        $name = ltrim($parts['path'] ?? '', '/');
        $user = rawurldecode($parts['user'] ?? '');
        $pass = rawurldecode($parts['pass'] ?? '');
        $options = [];
        parse_str($parts['query'] ?? '', $options);
        $sslmode = $options['sslmode'] ?? null;
    } else {
        $host = getenv('DB_HOST') ?: 'localhost';
        $port = getenv('DB_PORT') ?: '5432';
        $name = getenv('DB_NAME') ?: 'starter';
        $user = getenv('DB_USER') ?: 'starter';
        $pass = getenv('DB_PASSWORD') ?: '';
        $sslmode = getenv('DB_SSLMODE') ?: null;
    }

    $dsn = "pgsql:host={$host};port={$port};dbname={$name}";
    if ($sslmode) $dsn .= ";sslmode={$sslmode}";
    $pdo = new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    // Temporary CRUD demo table used by the starter screen and items API.
    $pdo->exec("CREATE TABLE IF NOT EXISTS items (
        id BIGSERIAL PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )");
    return $pdo;
}
