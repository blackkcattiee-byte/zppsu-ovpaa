<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/student_requests.php';

respond(function (): array {
    try {
        session_start();
        $user = portal_session_user();
        if (!$user) throw new StudentRequestError('Sign in to access student requests.', 401);
        $college = match ($user['role']) {
            'vpaa' => null,
            'cet_chair', 'cet_dean' => 'CET',
            'cte_chair', 'cte_dean' => 'CTE',
            default => throw new StudentRequestError('Student requests are available to VPAA, CET, and CTE accounts.', 403),
        };
        $pdo = db();
        $method = $_SERVER['REQUEST_METHOD'] ?? '';
        if ($method === 'GET') {
            if (!isset($_GET['id'])) return ['items' => student_request_list($pdo, $college, ($_GET['view'] ?? '') === 'dashboard')];

            // Read the status, version and saved list from the same database snapshot.
            $pdo->beginTransaction();
            try {
                $pdo->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
                $submission = student_request_submission($pdo, student_request_id($_GET['id']), $college);
                if (isset($_GET['student_search'])) {
                    if ($college === null) throw new StudentRequestError('Only college accounts can select students.', 403);
                    $search = is_string($_GET['student_search']) ? trim($_GET['student_search']) : '';
                    $result = student_request_candidates($pdo, $submission, $college, $search);
                } else {
                    $result = ['submission' => student_request_detail($pdo, $submission, $college)];
                }
                $pdo->commit();
                return $result;
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                throw $error;
            }
        }

        if ($method !== 'POST') {
            header('Allow: GET, POST');
            throw new StudentRequestError('Method not allowed.', 405);
        }
        if (!is_string($_SERVER['CONTENT_TYPE'] ?? null) || strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'], 2)[0])) !== 'application/json') {
            throw new StudentRequestError('Use application/json for student request updates.', 415);
        }
        $input = json_input();
        $action = $input['action'] ?? null;
        if (!is_string($action)) throw new StudentRequestError('Choose a student request action.', 400);

        $pdo->beginTransaction();
        try {
            if ($action === 'create') {
                if ($college !== null) throw new StudentRequestError('Only VPAA accounts can send student requests.', 403);
                $result = student_request_create($pdo, $user, $input);
            } else {
                $result = ['submission' => student_request_change($pdo, $user, $college, $action, $input)];
            }
            $pdo->commit();
            if ($action === 'create') http_response_code(201);
            return $result;
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $error;
        }
    } catch (StudentRequestError $error) {
        http_response_code($error->getCode());
        return ['error' => $error->getMessage()];
    }
});
