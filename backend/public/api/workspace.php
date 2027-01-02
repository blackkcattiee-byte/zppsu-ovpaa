<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/decision_support.php';
require_once dirname($bootstrap) . '/annual_records.php';
require_once dirname($bootstrap) . '/file_upload.php';

session_start();
$user = portal_session_user();
if (!$user) {
    http_response_code(401);
    echo json_encode(['error' => 'Sign in to access this workspace.']);
    exit;
}
if (!in_array($user['role'], ['vpaa', 'iqa'], true)) {
    http_response_code(403);
    echo json_encode(['error' => 'This workspace is available to VPAA and IQA.']);
    exit;
}

$section = (string) ($_GET['section'] ?? '');
$facultyPhotoId = filter_input(INPUT_GET, 'photo_id', FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: 0;
$yearValue = trim((string) ($_GET['year'] ?? ''));
$selectedYear = $yearValue !== '' && ctype_digit($yearValue) && (int) $yearValue >= 1900 && (int) $yearValue <= 2200 ? (int) $yearValue : null;
$isIqaAccount = ($user['role'] ?? '') === 'iqa';
$sections = ['dashboard', 'faculty', 'accreditation', 'users', 'audit', 'reports', 'ai-support'];
if (!in_array($section, $sections, true)) {
    http_response_code(404);
    echo json_encode(['error' => 'Workspace section not found.']);
    exit;
}
$iqaSections = ['dashboard', 'faculty', 'accreditation', 'reports'];
if ($isIqaAccount && !in_array($section, $iqaSections, true)) {
    http_response_code(403);
    echo json_encode(['error' => 'IQA accounts can access university-wide faculty and accreditation records only.']);
    exit;
}
$pdo = db();
$method = $_SERVER['REQUEST_METHOD'] ?? '';
if ($method !== 'POST' || $section !== 'ai-support') session_write_close();

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET' && $section === 'faculty' && $facultyPhotoId > 0) {
    $photoScope = faculty_record_scope($isIqaAccount);
    $photoQuery = $pdo->prepare("SELECT encode(photo_data, 'base64') AS photo_base64, photo_mime FROM faculty f WHERE id=? AND photo_data IS NOT NULL AND {$photoScope}");
    $photoQuery->execute([$facultyPhotoId]);
    $photo = $photoQuery->fetch();
    $photoBytes = $photo ? base64_decode((string) $photo['photo_base64'], true) : false;
    if (!$photo || $photoBytes === false) {
        http_response_code(404);
        echo json_encode(['error' => 'Faculty photo was not found.']);
        exit;
    }
    header('Content-Type: ' . $photo['photo_mime']);
    header('Cache-Control: private, no-store');
    header('X-Content-Type-Options: nosniff');
    echo $photoBytes;
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    respond(function () use ($pdo, $section, $isIqaAccount, $selectedYear): array {
        $pdo->beginTransaction();
        $pdo->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
        $revision = portal_record_revision($pdo);
        if ($section === 'ai-support') {
            $drafts = decision_support_drafts($pdo, $selectedYear);
            $years = portal_reporting_years($pdo, true, annual_years($pdo));
            $pdo->commit();
            return [
                'drafts' => $drafts,
                'revision' => $revision,
                'years' => $years,
                'recommendations' => array_values(decision_support_recommendations($drafts)),
                'notice' => 'Verify these rule-based observations against the source records before acting.',
                'ai_available' => decision_support_ai_available(),
            ];
        }

        try {
            switch ($section) {
                case 'dashboard':
                    return annual_dashboard_stats($pdo, $selectedYear, 0);
                case 'faculty':
                case 'accreditation':
                case 'reports':
                    $dataset = $section === 'reports' ? ($_GET['dataset'] ?? 'accreditation') : $section;
                    if (!in_array($dataset, ['faculty', 'accreditation'], true)) throw new InvalidArgumentException('Choose a valid report.');
                    $calendarYear = $dataset === 'accreditation' ? licensure_year($_GET['year'] ?? null, 'accreditation year') : null;
                    $facultyYear = $_GET['year'] ?? null;
                    if (is_string($facultyYear) && preg_match('/^\d{4}$/D', $facultyYear)) {
                        $facultyYear .= '-' . ((int) $facultyYear + 1);
                    }
                    $academicYear = $dataset === 'faculty' && $facultyYear ? faculty_record_year($facultyYear) : null;
                    $includeLegacyDuplicates = $isIqaAccount && $section !== 'reports';
                    $records = $dataset === 'faculty' ? annual_faculty_records($pdo, $academicYear, $includeLegacyDuplicates)
                        : annual_accreditation_records($pdo, $calendarYear, $includeLegacyDuplicates);
                    $items = annual_filter_records($records, $dataset, $_GET);
                    if (($_GET['export'] ?? '') === 'csv') annual_export($items, $dataset, $_GET);
                    $lookups = [
                        'catalog_choices' => portal_catalog_choices($pdo),
                        'demo' => getenv('APP_DEMO_DATA') === '1',
                        'departments' => $pdo->query('SELECT id, name FROM departments ORDER BY name')->fetchAll(),
                        'campuses' => $pdo->query('SELECT id, name FROM campuses ORDER BY name')->fetchAll(),
                        'program_campuses' => $pdo->query('SELECT program_id, campus_id FROM program_campuses')->fetchAll(),
                        'programs' => $pdo->query('SELECT p.id, p.name, p.board_exam, p.department_id, d.name AS department FROM programs p JOIN departments d ON d.id = p.department_id ORDER BY d.name, p.name')->fetchAll(),
                    ];
                    $payload = ['items' => $items, 'lookups' => $lookups, 'years' => annual_years($pdo, $includeLegacyDuplicates)[$dataset]];
                    if ($dataset === 'accreditation') {
                        $scope = accreditation_record_scope($includeLegacyDuplicates);
                        $payload['levels'] = $pdo->query("SELECT DISTINCT a.accreditation_level FROM program_accreditations a
                            WHERE {$scope} ORDER BY a.accreditation_level")->fetchAll(PDO::FETCH_COLUMN);
                    }
                    return $payload;
                case 'users':
                    $yearCondition = $selectedYear === null ? '' : ' AND EXTRACT(YEAR FROM created_at) = ' . $selectedYear;
                    $items = $pdo->query("SELECT id,display_name,email,role,active,created_at FROM accounts WHERE role <> 'archived'" . $yearCondition . ' ORDER BY display_name')->fetchAll();
                    $items = array_values(array_filter($items, static fn ($account) => portal_account_allowed($account['email'])));
                    return ['items' => $items, 'roles' => PORTAL_ACCOUNT_ROLES];
                case 'audit':
                    $yearCondition = $selectedYear === null ? '' : ' WHERE EXTRACT(YEAR FROM l.created_at) = ' . $selectedYear;
                    $items = $pdo->query('SELECT l.id,l.action,l.entity,l.entity_id,l.details,l.created_at,a.display_name,a.email FROM audit_logs l LEFT JOIN accounts a ON a.id=l.account_id' . $yearCondition . ' ORDER BY l.created_at DESC LIMIT 200')->fetchAll();
                    return ['items' => $items];
                default:
                    http_response_code(404);
                    return ['error' => 'Workspace section not found.'];
            }
        } catch (InvalidArgumentException $error) {
            http_response_code(422);
            return ['error' => $error->getMessage()];
        } finally {
            if ($pdo->inTransaction()) $pdo->rollBack();
        }
    });
}

if ($method !== 'POST') {
    header('Allow: GET, POST');
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed.']);
    exit;
}

if ($section === 'ai-support') {
    respond(function () use ($pdo, $selectedYear): array {
        if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '', 2)[0])) !== 'application/json') {
            http_response_code(415);
            return ['error' => 'Send the request as JSON.'];
        }
        $input = json_input();
        $pdo->beginTransaction();
        $pdo->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
        $revision = portal_record_revision($pdo);
        $drafts = decision_support_drafts($pdo, $selectedYear);
        $pdo->commit();
        $recommendations = decision_support_recommendations($drafts);
        $hasSelection = array_key_exists('finding_ids', $input);
        if ($hasSelection) {
            $findingIds = $input['finding_ids'];
            $knownIds = array_column($drafts, 'id');
            if (!is_array($findingIds) || !array_is_list($findingIds) || !$findingIds
                || count($findingIds) > count($knownIds)
                || array_filter($findingIds, static fn ($id) => !in_array($id, $knownIds, true))) {
                http_response_code(400);
                return ['error' => 'Select at least one finding from the review queue.'];
            }
            $recommendations = array_intersect_key($recommendations, array_fill_keys($findingIds, true));
        }
        $aiAvailable = decision_support_ai_available();
        $briefing = null;
        if ($recommendations && $aiAvailable) {
            $now = time();
            $retryAfter = 20 - ($now - ($_SESSION['last_ai_briefing'] ?? 0));
            if ($retryAfter > 0) {
                http_response_code(429);
                header("Retry-After: {$retryAfter}");
                return ['error' => "Try generating another briefing in {$retryAfter} second" . ($retryAfter === 1 ? '.' : 's.')];
            }
            $_SESSION['last_ai_briefing'] = $now;
            session_write_close();
            $briefing = decision_support_briefing($drafts, $recommendations, $selectedYear);
        }

        if (portal_record_revision($pdo) !== $revision) {
            http_response_code(409);
            return ['error' => 'Source records changed while this briefing was being prepared. Review the updated findings and try again.'];
        }
        $actions = $briefing['recommendations'] ?? array_values($recommendations);
        $status = '';
        if (!$actions && $hasSelection) {
            $status = 'The selected checks no longer flag any findings. Review the latest records below.';
        } elseif ($briefing === null && $actions) {
            $status = 'Gemini could not complete this briefing. The action plan has been updated using the latest record checks.';
        }
        return [
            'revision' => $revision,
            'briefing_summary' => $briefing['summary'] ?? implode(' ', array_column($actions, 'evidence')),
            'briefing' => $actions ? implode("\n", array_column($actions, 'action'))
                : 'No follow-up actions were flagged for this reporting period.',
            'recommendations' => $actions,
            'drafts' => $drafts,
            'ai_available' => $aiAvailable,
            'briefing_source' => $briefing !== null ? 'gemini' : 'rules',
            'briefing_status' => $status,
        ];
    });
}

$managesRecords = in_array($section, ['faculty', 'accreditation'], true);
if ($managesRecords && !$isIqaAccount) {
    http_response_code(403);
    echo json_encode(['error' => 'Only IQA can change faculty and accreditation records.']);
    exit;
}

$contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '', 2)[0]));
$upload = $managesRecords && $contentType === 'multipart/form-data' && ($_SERVER['HTTP_X_WORKSPACE_UPLOAD'] ?? '') === '1';
if (!$upload && $contentType !== 'application/json') {
    http_response_code(415);
    echo json_encode(['error' => 'Use the workspace form to save or upload records.']);
    exit;
}
$input = $upload ? json_decode($_POST['payload'] ?? '{}', true) : json_input();
try {
    if (!is_array($input)) throw new InvalidArgumentException('Enter valid record details.');
    $preview = false;
    $pdo->beginTransaction();
    $result = [];
    if ($managesRecords) {
        portal_lock_records($pdo);
        $action = $input['action'] ?? 'save';
        $preview = $action === 'import' && ($input['preview'] ?? false) === true;
        $result = match (true) {
            $action === 'delete' => annual_delete($pdo, $user, $section, $input),
            $section === 'faculty' && $action === 'carry' => faculty_carry_forward($pdo, $user, $input),
            $section === 'faculty' && $action === 'import' && $upload => faculty_import($pdo, $user, $_FILES['file'] ?? [], $preview),
            $section === 'faculty' && $action === 'upload-photo' => annual_faculty_upload_photo($pdo, $user, $input),
            $section === 'faculty' && $action === 'save' => faculty_save($pdo, $user, $input),
            $section === 'accreditation' && $action === 'save' => accreditation_save($pdo, $user, $input, $_FILES['documents'] ?? $_FILES['document'] ?? []),
            default => throw new InvalidArgumentException('Choose a valid record action.'),
        };
    } else if ($section === 'users') {
        $name = trim((string) ($input['display_name'] ?? ''));
        $email = trim((string) ($input['email'] ?? ''));
        $password = (string) ($input['password'] ?? '');
        $role = $input['role'] ?? '';
        if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < PORTAL_MIN_PASSWORD_LENGTH
            || !in_array($role, PORTAL_ACCOUNT_ROLES, true)) {
            throw new InvalidArgumentException('Provide a name, valid email, password of at least ' . PORTAL_MIN_PASSWORD_LENGTH . ' characters, and valid role.');
        }
        $statement = $pdo->prepare('INSERT INTO accounts (display_name, email, password_hash, role) VALUES (?, ?, ?, ?) RETURNING id');
        $statement->execute([$name, $email, password_hash($password, PASSWORD_DEFAULT), $role]);
        $id = (int) $statement->fetchColumn();
        write_audit($pdo, $user, 'created', 'account', $id, ['email' => $email, 'role' => $role]);
        $result = ['id' => $id];
    } else {
        throw new InvalidArgumentException('This section does not accept new records.');
    }
    if ($preview) $pdo->rollBack();
    else $pdo->commit();
    http_response_code($preview ? 200 : 201);
    echo json_encode(['ok' => true] + $result, JSON_THROW_ON_ERROR);
} catch (InvalidArgumentException | DomainException | OutOfBoundsException $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    http_response_code($error instanceof OutOfBoundsException ? 404 : ($error instanceof DomainException ? 409 : 422));
    echo json_encode(['error' => $error->getMessage()]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    if ($error instanceof PDOException && in_array($error->getCode(), ['23505', '40001', '40P01'], true)) {
        http_response_code(409);
        echo json_encode(['error' => $managesRecords
            ? 'A record already exists for this year or was changed by another account. Reload and verify your entry.'
            : 'An account already uses this email address.']);
        exit;
    }
    error_log((string) $error);
    http_response_code(500);
    echo json_encode(['error' => 'Could not save this record. Check that the supplied options are valid.']);
}
