<?php
declare(strict_types=1);

final class NeonSessionHandler implements SessionHandlerInterface, SessionUpdateTimestampHandlerInterface
{
    public function open(string $path, string $name): bool
    {
        db();
        return true;
    }

    public function close(): bool
    {
        return true;
    }

    public function read(string $id): string|false
    {
        $statement = db()->prepare("SELECT session_data
            FROM app_sessions
            WHERE session_key = ?
              AND last_activity > NOW() - (CAST(? AS INTEGER) * INTERVAL '1 second')");
        $statement->execute([$this->key($id), $this->maxLifetime()]);
        $data = $statement->fetchColumn();
        return $data === false ? '' : (string) $data;
    }

    public function write(string $id, string $data): bool
    {
        $statement = db()->prepare('INSERT INTO app_sessions (session_key, session_data, last_activity)
            VALUES (?, ?, NOW())
            ON CONFLICT (session_key) DO UPDATE
            SET session_data = EXCLUDED.session_data, last_activity = NOW()');
        return $statement->execute([$this->key($id), $data]);
    }

    public function destroy(string $id): bool
    {
        $statement = db()->prepare('DELETE FROM app_sessions WHERE session_key = ?');
        return $statement->execute([$this->key($id)]);
    }

    public function gc(int $max_lifetime): int|false
    {
        $statement = db()->prepare("DELETE FROM app_sessions
            WHERE last_activity < NOW() - (CAST(? AS INTEGER) * INTERVAL '1 second')");
        if (!$statement->execute([max(1, $max_lifetime)])) return false;
        return $statement->rowCount();
    }

    public function validateId(string $id): bool
    {
        $statement = db()->prepare("SELECT 1
            FROM app_sessions
            WHERE session_key = ?
              AND last_activity > NOW() - (CAST(? AS INTEGER) * INTERVAL '1 second')");
        $statement->execute([$this->key($id), $this->maxLifetime()]);
        return (bool) $statement->fetchColumn();
    }

    public function updateTimestamp(string $id, string $data): bool
    {
        $statement = db()->prepare('UPDATE app_sessions SET last_activity = NOW() WHERE session_key = ?');
        if (!$statement->execute([$this->key($id)])) return false;
        return $statement->rowCount() > 0 || $this->write($id, $data);
    }

    private function key(string $id): string
    {
        return hash('sha256', $id);
    }

    private function maxLifetime(): int
    {
        return max(1, (int) ini_get('session.gc_maxlifetime'));
    }
}
