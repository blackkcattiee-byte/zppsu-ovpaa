<?php
declare(strict_types=1);

$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/licensure.php';
require_once dirname($bootstrap) . '/licensure_write.php';
require_once dirname($bootstrap) . '/licensure_import.php';
require_once dirname($bootstrap) . '/licensure_profile.php';

function licensure_csv_download(PDO $pdo, string $view, array $filters): never
{
    $isReport = $view === 'performance';
    $data = $isReport ? licensure_performance($pdo, $filters) : licensure_records($pdo, 'attempts', $filters, null);
    $filename = $isReport ? 'licensure-performance.csv' : 'licensure-examination-records.csv';
    header('Content-Type: text/csv; charset=utf-8');
    header("Content-Disposition: attachment; filename=\"{$filename}\"");
    $output = fopen('php://output', 'wb');
    fwrite($output, "\xEF\xBB\xBF");
    if ($isReport) {
        portal_csv_line($output, ['Breakdown', 'Group', 'Department', 'Takers', 'Unique students', 'Passers', 'Failed', 'Pending',
            'Passing percentage', 'Rate status', 'YoY change (pp)', 'Change status']);
        foreach ($data as $category => $rows) {
            foreach ($category === 'overall' ? [$rows] : $rows as $row) {
                portal_csv_line($output, [$category, $row['label'], $row['department'], $row['takers'], $row['unique_students'], $row['passed'],
                    $row['failed'], $row['pending'], $row['passing_rate'] ?? 'N/A', $row['passing_rate'] === null ? 'Not applicable'
                        : ($row['provisional'] ? 'Provisional' : 'Final'), $row['change_pp'] ?? null,
                    ($row['change_pp'] ?? null) === null ? null : ($row['change_provisional'] ? 'Provisional' : 'Final')]);
            }
        }
    } else {
        portal_csv_line($output, ['Student ID', 'Examinee number', 'Full name', 'Department', 'Academic program', 'Academic year',
            'Year of graduation', 'Examination year', 'Examination date', 'Schedule', 'Exam batch', 'Exam name', 'Campus',
            'Taker classification', 'Examination result', 'Score (%)', 'Date added', 'Last updated']);
        foreach ($data as $row) {
            portal_csv_line($output, [$row['student_number'], $row['examinee_number'], $row['full_name'], $row['department'], $row['program'],
                $row['academic_year'], $row['graduation_year'], $row['exam_year'], $row['exam_date'], $row['schedule'], $row['exam_batch'], $row['exam_name'],
                $row['campus'], $row['result'] === 'absent' ? '' : ((int) $row['first_time'] ? 'First-time taker' : 'Repeater'),
                ucfirst($row['result']), $row['percentile'], $row['created_at'], $row['updated_at']]);
        }
    }
    fclose($output);
    exit;
}

session_start();
$user = portal_session_user();
session_write_close();
if (!$user) {
    http_response_code(401);
    echo json_encode(['error' => 'Sign in to access licensure records.']);
    exit;
}
if (!in_array($user['role'], ['lemu', 'vpaa'], true)) {
    http_response_code(403);
    echo json_encode(['error' => 'Licensure records are available to LEMU and VPAA.']);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'] ?? '';
respond(function () use ($user, $method): array {
    $pdo = db();
    try {
        if ($method === 'GET') {
            $view = $_GET['view'] ?? 'performance';
            $isLemu = $user['role'] === 'lemu';
            $archived = $_GET['archive'] ?? '';
            if ($archived !== '' && ($archived !== 'archived' || $view !== 'attempts')) {
                throw new InvalidArgumentException('Choose a valid examination record view.');
            }
            if (!$isLemu && ($archived === 'archived' || in_array($view, ['students', 'schedules', 'operations'], true))) {
                http_response_code(403);
                return ['error' => 'This record management area is available to LEMU.'];
            }
            if ($view === 'profile') {
                return licensure_profile($pdo, licensure_id($_GET['attempt_id'] ?? null, 'examination record', true), $isLemu);
            }
            if ($view === 'attachment') {
                licensure_send_attachment($pdo, licensure_id($_GET['id'] ?? null, 'attachment', true), $isLemu);
            }
            if (!in_array($view, ['performance', 'students', 'attempts', 'catalog', 'activity', 'schedules', 'operations'], true)) {
                throw new OutOfBoundsException('This licensure page is unavailable.');
            }
            if ($archived === '' && ($_GET['export'] ?? '') === 'csv' && in_array($view, ['performance', 'attempts'], true)) {
                $pdo->beginTransaction();
                $pdo->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
                licensure_csv_download($pdo, $view, $_GET);
            }
            $page = licensure_id($_GET['page'] ?? 1, 'page', true);
            if ($page > 1000000) throw new InvalidArgumentException('Choose a valid page.');
            $pdo->beginTransaction();
            $pdo->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            $payload = ['lookups' => licensure_lookups($pdo)];
            if ($view === 'operations') {
                $payload['operations'] = licensure_operations($pdo, $_GET);
                $payload['activity'] = licensure_activity($pdo, limit: 5);
            } elseif ($view === 'schedules') {
                $payload['items'] = licensure_schedules($pdo, $_GET, LICENSURE_PAGE_SIZE + 1, ($page - 1) * LICENSURE_PAGE_SIZE);
            } elseif ($view === 'performance') {
                $payload['performance'] = licensure_performance($pdo, $_GET);
                $payload['activity'] = licensure_activity($pdo, limit: 5);
            } elseif ($view === 'activity') {
                $payload['items'] = licensure_activity($pdo, ($page - 1) * LICENSURE_PAGE_SIZE, LICENSURE_PAGE_SIZE + 1);
            } elseif (in_array($view, ['students', 'attempts'], true)) {
                $payload['items'] = licensure_records($pdo, $view, $_GET, $page)->fetchAll();
                if ($view === 'attempts') $payload['performance'] = licensure_performance($pdo, $_GET);
            }
            if (isset($payload['items'])) {
                $payload['has_more'] = count($payload['items']) > LICENSURE_PAGE_SIZE;
                $payload['items'] = array_slice($payload['items'], 0, LICENSURE_PAGE_SIZE);
            }
            $pdo->commit();
            return $payload;
        }

        if ($method !== 'POST') {
            header('Allow: GET, POST');
            http_response_code(405);
            return ['error' => 'Method not allowed.'];
        }
        if ($user['role'] !== 'lemu') {
            http_response_code(403);
            return ['error' => 'Only LEMU can change licensure records.'];
        }
        $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '', 2)[0]));
        $import = $type === 'multipart/form-data' && ($_SERVER['HTTP_X_LICENSURE_IMPORT'] ?? '') === '1';
        if (!$import && $type !== 'application/json') {
            http_response_code(415);
            return ['error' => 'Use the licensure form or upload a spreadsheet.'];
        }
        $input = $import ? $_POST : json_input();
        $mode = $input['mode'] ?? '';
        if (!in_array($mode, ['students', 'takers', 'passers', 'archive', 'delete', 'restore', 'photo', 'evidence', 'finalize'], true)
            || ($import && in_array($mode, ['archive', 'delete', 'restore', 'photo', 'evidence', 'finalize'], true))) {
            throw new InvalidArgumentException('Choose a valid licensure action.');
        }
        $preview = $import && ($input['preview'] ?? '') === '1';
        $pdo->beginTransaction();
        portal_lock_records($pdo);
        $program = in_array($mode, ['archive', 'delete', 'restore', 'photo', 'evidence'], true) ? null : licensure_check_program($pdo, $input, $mode);
        $result = match (true) {
            $import => licensure_import($pdo, $user, $mode, $input, $_FILES['file'] ?? [], $program, $preview),
            in_array($mode, ['archive', 'delete', 'restore'], true) => ['id' => licensure_set_archived($pdo, $user, $input, $mode !== 'restore')],
            in_array($mode, ['photo', 'evidence'], true) => ['id' => licensure_add_attachment($pdo, $user, $mode, $input)],
            $mode === 'finalize' => ['rows' => licensure_finalize_results($pdo, $user, $input, $program)],
            default => ['id' => licensure_save_record($pdo, $user, $mode, $input, $program)],
        };
        if ($preview) $pdo->rollBack();
        else $pdo->commit();
        return ['ok' => true] + $result;
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        if ($error instanceof OutOfBoundsException || $error instanceof InvalidArgumentException || $error instanceof DomainException) {
            http_response_code($error instanceof OutOfBoundsException ? 404 : ($error instanceof DomainException ? 409 : 422));
            return ['error' => $error->getMessage()];
        }
        if ($error instanceof PDOException && in_array($error->getCode(), ['23505', '40001', '40P01'], true)) {
            http_response_code(409);
            return ['error' => $error->getCode() === '23505'
                ? licensure_duplicate_message($error)
                : 'Another edit changed these records. Reload and try again.'];
        }
        throw $error;
    }
});
