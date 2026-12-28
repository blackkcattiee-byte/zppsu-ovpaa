<?php
declare(strict_types=1);
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/file_upload.php';
require_once dirname($bootstrap) . '/decision_support.php';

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
$yearValue = trim((string) ($_GET['year'] ?? ''));
$selectedYear = $yearValue !== '' && ctype_digit($yearValue) && (int) $yearValue >= 1900 && (int) $yearValue <= 2200 ? (int) $yearValue : null;
$facultyPhotoId = isset($_GET['photo_id']) && ctype_digit((string) $_GET['photo_id']) ? (int) $_GET['photo_id'] : 0;
$isIqaAccount = ($user['role'] ?? '') === 'iqa';
if (!in_array($section, ['dashboard', 'faculty', 'accreditation', 'reports', 'users', 'audit', 'ai-support'], true)) {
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

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET' && $section === 'faculty' && $facultyPhotoId > 0) {
    $photoQuery = $pdo->prepare("SELECT encode(photo_data, 'base64') AS photo_base64, photo_mime FROM faculty WHERE id=? AND photo_data IS NOT NULL");
    $photoQuery->execute([$facultyPhotoId]);
    $photo = $photoQuery->fetch();
    $photoBytes = $photo ? base64_decode((string) $photo['photo_base64'], true) : false;
    if (!$photo || $photoBytes === false) {
        http_response_code(404);
        echo json_encode(['error' => 'Faculty photo was not found.']);
        exit;
    }
    header('Content-Type: ' . $photo['photo_mime']);
    header('Cache-Control: private, max-age=300');
    header('X-Content-Type-Options: nosniff');
    echo $photoBytes;
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    respond(function () use ($pdo, $section, $isIqaAccount, $selectedYear): array {
        if ($section === 'ai-support') {
            $drafts = decision_support_drafts($pdo, $selectedYear);
            return [
                'drafts' => $drafts,
                'recommendations' => array_values(decision_support_recommendations($drafts)),
                'notice' => 'Verify these rule-based observations against the source records before acting.',
                'ai_available' => decision_support_ai_available(),
            ];
        }

        $lookups = [
            'departments' => $pdo->query('SELECT id, name FROM departments ORDER BY name')->fetchAll(),
            'campuses' => $pdo->query('SELECT id, name FROM campuses ORDER BY name')->fetchAll(),
            'programs' => $pdo->query('SELECT p.id, p.name, p.board_exam, p.department_id, d.name AS department FROM programs p JOIN departments d ON d.id = p.department_id ORDER BY d.name, p.name')->fetchAll(),
        ];
        switch ($section) {
            case 'dashboard':
                if (!$isIqaAccount) return ['error' => 'Workspace section not found.'];
                return ['counts' => [
                    'faculty' => (int) $pdo->query('SELECT COUNT(*) FROM faculty')->fetchColumn(),
                    'programs' => (int) $pdo->query('SELECT COUNT(*) FROM programs')->fetchColumn(),
                    'accredited_programs' => (int) $pdo->query("SELECT COUNT(DISTINCT (program_id, campus_id)) FROM program_accreditations WHERE status = 'current'")->fetchColumn(),
                ]];
            case 'faculty':
                $facultySql = 'SELECT f.id, f.employee_no, f.full_name, f.department_id, f.program_id, f.campus_id, f.application_date, f.studying_masters::int AS studying_masters, f.studying_doctorate::int AS studying_doctorate, f.studying_post_doctorate::int AS studying_post_doctorate, d.name AS department, p.name AS program, c.name AS campus, f.appointment_type, f.academic_rank, COALESCE(string_agg(DISTINCT q.degree_name, \' · \' ORDER BY q.degree_name), \'\') AS qualifications, COALESCE(string_agg(DISTINCT q.degree_level || \' | \' || q.degree_name || \' | \' || COALESCE(q.field_of_study, \'\') || \' | \' || COALESCE(q.institution, \'\') || \' | \' || COALESCE(q.graduation_date::text, q.year_completed::text, \'\'), E\'\\n\' ORDER BY q.degree_level || \' | \' || q.degree_name || \' | \' || COALESCE(q.field_of_study, \'\') || \' | \' || COALESCE(q.institution, \'\') || \' | \' || COALESCE(q.graduation_date::text, q.year_completed::text, \'\')), \'\') AS qualification_details, COALESCE(string_agg(DISTINCT q.degree_level, \',\' ORDER BY q.degree_level), \'\') AS attainment_levels, string_agg(DISTINCT q.year_completed::text, \' · \' ORDER BY q.year_completed::text) AS qualification_years, (SELECT qh.degree_level || \' | \' || qh.degree_name || \' | \' || COALESCE(qh.institution, \'\') || \' | \' || COALESCE(qh.graduation_date::text, qh.year_completed::text, \'\') FROM faculty_qualifications qh WHERE qh.faculty_id=f.id ORDER BY CASE qh.degree_level WHEN \'post_doctorate\' THEN 4 WHEN \'doctorate\' THEN 3 WHEN \'masters\' THEN 2 WHEN \'bachelors\' THEN 1 ELSE 0 END DESC, qh.graduation_date DESC NULLS LAST, qh.year_completed DESC NULLS LAST, qh.id DESC LIMIT 1) AS highest_education_detail FROM faculty f JOIN departments d ON d.id=f.department_id LEFT JOIN programs p ON p.id=f.program_id LEFT JOIN campuses c ON c.id=f.campus_id LEFT JOIN faculty_qualifications q ON q.faculty_id=f.id';
                if ($selectedYear !== null) $facultySql .= ' WHERE EXTRACT(YEAR FROM f.application_date) = ' . $selectedYear;
                $items = $pdo->query($facultySql . ' GROUP BY f.id, d.name, p.name, c.name ORDER BY lower(f.full_name), f.id')->fetchAll();
                return ['items' => $items, 'lookups' => $lookups];
            case 'accreditation':
                $accreditationSql = 'SELECT a.id,a.program_id,a.campus_id,p.department_id,a.accreditation_level,a.accrediting_body,a.status,a.valid_from,a.valid_until,a.notes,p.name AS program,d.name AS department,c.name AS campus FROM program_accreditations a JOIN programs p ON p.id=a.program_id JOIN departments d ON d.id=p.department_id JOIN campuses c ON c.id=a.campus_id';
                if ($selectedYear !== null) $accreditationSql .= ' WHERE (a.valid_from IS NULL OR a.valid_from <= make_date(' . $selectedYear . ',12,31)) AND (a.valid_until IS NULL OR a.valid_until >= make_date(' . $selectedYear . ',1,1))';
                $items = $pdo->query($accreditationSql . ' ORDER BY a.updated_at DESC')->fetchAll();
                return ['items' => $items, 'lookups' => $lookups];
            case 'users':
                $yearCondition = $selectedYear === null ? '' : ' AND EXTRACT(YEAR FROM created_at) = ' . $selectedYear;
                $items = $pdo->query("SELECT id,display_name,email,role,active,created_at FROM accounts WHERE role <> 'archived'" . $yearCondition . ' ORDER BY display_name')->fetchAll();
                $items = array_values(array_filter($items, static fn ($account) => portal_account_allowed($account['email'])));
                return ['items' => $items, 'roles' => PORTAL_ACCOUNT_ROLES];
            case 'audit':
                $yearCondition = $selectedYear === null ? '' : ' WHERE EXTRACT(YEAR FROM l.created_at) = ' . $selectedYear;
                $items = $pdo->query('SELECT l.id,l.action,l.entity,l.entity_id,l.details,l.created_at,a.display_name,a.email FROM audit_logs l LEFT JOIN accounts a ON a.id=l.account_id' . $yearCondition . ' ORDER BY l.created_at DESC LIMIT 200')->fetchAll();
                return ['items' => $items];
            case 'reports':
                if ($isIqaAccount) {
                    $yearCondition = $selectedYear === null ? '' : ' AND (a.valid_from IS NULL OR a.valid_from <= make_date(' . $selectedYear . ',12,31)) AND (a.valid_until IS NULL OR a.valid_until >= make_date(' . $selectedYear . ',1,1))';
                    $items = $pdo->query('SELECT CONCAT(p.id,\':\',c.id,\':\',COALESCE(a.id,0)) AS id,p.name AS program,c.name AS campus,a.accreditation_level,a.status,a.accrediting_body,a.valid_until FROM program_campuses pc JOIN programs p ON p.id=pc.program_id JOIN campuses c ON c.id=pc.campus_id LEFT JOIN program_accreditations a ON a.program_id=pc.program_id AND a.campus_id=pc.campus_id' . $yearCondition . ' ORDER BY c.name,p.name')->fetchAll();
                    return ['items' => $items];
                }
                http_response_code(404);
                return ['error' => 'Open licensure reports from the Licensure workspace.'];
            default:
                http_response_code(404);
                return ['error' => 'Workspace section not found.'];
        }
    });
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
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
        $drafts = decision_support_drafts($pdo, $selectedYear);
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

        $actions = $briefing['recommendations'] ?? array_values($recommendations);
        $status = '';
        if (!$actions && $hasSelection) {
            $status = 'The selected checks no longer flag any findings. Review the latest records below.';
        } elseif ($briefing === null && $actions) {
            $status = 'Gemini could not complete this briefing. The action plan has been updated using the latest record checks.';
        }
        return [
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

if ($section === 'accreditation' && !$isIqaAccount) {
    http_response_code(403);
    echo json_encode(['error' => 'Only IQA accounts can add accreditation records.']);
    exit;
}
if ($section === 'faculty' && !$isIqaAccount) {
    http_response_code(403);
    echo json_encode(['error' => 'Only IQA accounts can add or update faculty records.']);
    exit;
}
$input = json_input();
try {
    $pdo->beginTransaction();
    $id = 0;
    $responseCode = 201;
    switch ($section) {
        case 'faculty':
            if (($input['action'] ?? '') === 'upload-photo') {
                $responseCode = 200;
                $facultyId = filter_var($input['record_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
                if (!$facultyId) throw new InvalidArgumentException('Choose a faculty record for this photo.');
                [$encodedPhoto, $photoBytes, $photoMime, $photoName] = portal_decode_upload(
                    $input['file_base64'] ?? null,
                    is_string($input['file_name'] ?? null) ? $input['file_name'] : 'faculty-photo',
                    ['image/jpeg', 'image/png', 'image/webp'],
                    'photo'
                );
                $photoUpdate = $pdo->prepare("UPDATE faculty SET photo_data=decode(?, 'base64'), photo_mime=?, photo_name=? WHERE id=? RETURNING id");
                $photoUpdate->execute([$encodedPhoto, $photoMime, $photoName, $facultyId]);
                $id = (int) $photoUpdate->fetchColumn();
                if (!$id) throw new InvalidArgumentException('Faculty record was not found.');
                write_audit($pdo, $user, 'uploaded', 'faculty_photo', $id, ['file_name' => $photoName, 'mime_type' => $photoMime, 'size_bytes' => strlen($photoBytes)]);
                break;
            }
            $name = trim((string) ($input['full_name'] ?? ''));
            $departmentId = (int) ($input['department_id'] ?? 0);
            $appointment = (string) ($input['appointment_type'] ?? '');
            if ($name === '' || !$departmentId || !in_array($appointment, ['regular','visiting'], true)) throw new InvalidArgumentException('Name, department, and appointment type are required.');
            $programId = ($input['program_id'] ?? '') !== '' ? (int) $input['program_id'] : null;
            $campusId = ($input['campus_id'] ?? '') !== '' ? (int) $input['campus_id'] : null;
            $recordId = !empty($input['id']) ? (int) $input['id'] : 0;
            $employeeNo = trim((string) ($input['employee_no'] ?? '')) ?: null;
            $academicRank = trim((string) ($input['academic_rank'] ?? '')) ?: null;
            $applicationDate = trim((string) ($input['application_date'] ?? '')) ?: null;
            if (!in_array($appointment, ['regular','visiting'], true)) throw new InvalidArgumentException('Choose Regular or VL employment status.');
            $sameProgram = false;
            if ($recordId > 0) {
                $currentProgram = $pdo->prepare('SELECT program_id FROM faculty WHERE id = ?');
                $currentProgram->execute([$recordId]);
                $currentProgramId = $currentProgram->fetchColumn();
                if ($currentProgramId === false) throw new InvalidArgumentException('Faculty record was not found.');
                $sameProgram = $programId !== null && (int) $currentProgramId === $programId;
            }
            if ($programId !== null) {
                $programCheck = $pdo->prepare('SELECT 1 FROM programs WHERE id = ? AND department_id = ?');
                $programCheck->execute([$programId, $departmentId]);
                if (!$programCheck->fetchColumn()) throw new InvalidArgumentException('Choose a program offered by the selected department.');
                if (!$sameProgram) {
                    $programLock = $pdo->prepare('SELECT pg_advisory_xact_lock(hashtextextended(CAST(? AS TEXT), 0))');
                    $programLock->execute(['faculty_program_' . $programId]);
                    $capacityCheck = $pdo->prepare('SELECT COUNT(*) FROM faculty WHERE program_id = ? AND id <> ?');
                    $capacityCheck->execute([$programId, $recordId]);
                    if ((int) $capacityCheck->fetchColumn() >= 10) throw new InvalidArgumentException('A program can have at most 10 faculty records.');
                }
            }
            if (!empty($input['id'])) {
                $id = $recordId;
                $exists = $pdo->prepare('SELECT 1 FROM faculty WHERE id=?');
                $exists->execute([$id]);
                if (!$exists->fetchColumn()) throw new InvalidArgumentException('Faculty record was not found.');
                $stmt = $pdo->prepare('UPDATE faculty SET employee_no=?, full_name=?, department_id=?, program_id=?, campus_id=?, appointment_type=?, academic_rank=?, application_date=NULLIF(?,\'\')::date WHERE id=?');
                $stmt->execute([$employeeNo, $name, $departmentId, $programId, $campusId, $appointment, $academicRank, $applicationDate ?? '', $id]);
                $pdo->prepare('DELETE FROM faculty_qualifications WHERE faculty_id=?')->execute([$id]);
                $action = 'updated';
            } else {
                $stmt = $pdo->prepare('INSERT INTO faculty (employee_no,full_name,department_id,program_id,campus_id,appointment_type,academic_rank,application_date) VALUES (?,?,?,?,?,?,?,NULLIF(?,\'\')::date) RETURNING id');
                $stmt->execute([$employeeNo, $name, $departmentId, $programId, $campusId, $appointment, $academicRank, $applicationDate ?? '']);
                $id = (int) $stmt->fetchColumn();
                $action = 'created';
            }
            $studyStatuses = [];
            foreach (['studying_masters', 'studying_doctorate', 'studying_post_doctorate'] as $field) {
                if (array_key_exists($field, $input) && !is_bool($input[$field])) {
                    throw new InvalidArgumentException('Choose which graduate studies are in progress.');
                }
                $studyStatuses[] = isset($input[$field]) ? ($input[$field] ? 'true' : 'false') : null;
            }
            $studyUpdate = $pdo->prepare(
                'UPDATE faculty SET studying_masters = COALESCE(CAST(? AS boolean), studying_masters),
                     studying_doctorate = COALESCE(CAST(? AS boolean), studying_doctorate),
                     studying_post_doctorate = COALESCE(CAST(? AS boolean), studying_post_doctorate)
                 WHERE id = ?'
            );
            $studyUpdate->execute([...$studyStatuses, $id]);
            if (trim((string) ($input['degree_name'] ?? '')) !== '') {
                $graduationDate = trim((string) ($input['graduation_date'] ?? ''));
                if ($graduationDate !== '' && !preg_match('/^(19|20|21|22)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/', $graduationDate)) throw new InvalidArgumentException('Enter a valid graduation date.');
                if ($graduationDate !== '' && !checkdate((int) substr($graduationDate, 5, 2), (int) substr($graduationDate, 8, 2), (int) substr($graduationDate, 0, 4))) throw new InvalidArgumentException('Enter a valid graduation date.');
                $completedYear = $graduationDate !== '' ? substr($graduationDate, 0, 4) : trim((string) ($input['year_completed'] ?? ''));
                if ($completedYear !== '' && (!ctype_digit($completedYear) || (int) $completedYear < 1900 || (int) $completedYear > 2200)) throw new InvalidArgumentException('Graduation year must be between 1900 and 2200.');
                $q = $pdo->prepare('INSERT INTO faculty_qualifications (faculty_id,degree_level,degree_name,field_of_study,institution,year_completed,graduation_date) VALUES (?,?,?,?,?,NULLIF(?,\'\')::smallint,NULLIF(?,\'\')::date)');
                $q->execute([$id, $input['degree_level'] ?? 'masters', trim((string) $input['degree_name']), trim((string) ($input['field_of_study'] ?? '')) ?: null, trim((string) ($input['institution'] ?? '')) ?: null, $completedYear, $graduationDate]);
            }
            $levelAliases = ['bachelors' => 'bachelors', 'bachelor' => 'bachelors', 'masters' => 'masters', 'masteral' => 'masters', 'doctorate' => 'doctorate', 'doctoral' => 'doctorate', 'post_doctorate' => 'post_doctorate', 'post doctorate' => 'post_doctorate', 'other' => 'other'];
            $qualificationInsert = $pdo->prepare('INSERT INTO faculty_qualifications (faculty_id,degree_level,degree_name,field_of_study,institution,year_completed,graduation_date) VALUES (?,?,?,?,?,NULLIF(?,\'\')::smallint,NULLIF(?,\'\')::date)');
            foreach (preg_split('/\\r?\\n/', (string) ($input['additional_qualifications'] ?? '')) as $line) {
                if (trim($line) === '') continue;
                $parts = array_map('trim', explode('|', $line));
                $levelKey = strtolower($parts[0] ?? '');
                $degreeName = $parts[1] ?? '';
                if (!isset($levelAliases[$levelKey]) || $degreeName === '') throw new InvalidArgumentException('Additional qualifications must use: degree level | degree name | field | school | graduation date or year.');
                $completion = $parts[4] ?? '';
                $graduationDate = '';
                $year = '';
                if ($completion !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $completion)) {
                    if (!checkdate((int) substr($completion, 5, 2), (int) substr($completion, 8, 2), (int) substr($completion, 0, 4))) throw new InvalidArgumentException('Enter a valid graduation date for each qualification.');
                    $graduationDate = $completion;
                    $year = substr($completion, 0, 4);
                } else {
                    $year = $completion;
                    if ($year !== '' && (!ctype_digit($year) || (int) $year < 1900 || (int) $year > 2200)) throw new InvalidArgumentException('Graduation year must be between 1900 and 2200.');
                }
                $qualificationInsert->execute([$id, $levelAliases[$levelKey], $degreeName, ($parts[2] ?? '') ?: null, ($parts[3] ?? '') ?: null, $year, $graduationDate]);
            }
            write_audit($pdo,$user,$action,'faculty',$id,['full_name'=>$name]);
            break;
        case 'accreditation':
            if (empty($input['program_id']) || empty($input['campus_id']) || trim((string)($input['accreditation_level']??''))==='') throw new InvalidArgumentException('Program, campus, and accreditation level are required.');
            if (!in_array($input['status']??'current',['current','candidate','expired','planned'],true)) throw new InvalidArgumentException('Choose a valid accreditation status.');
            $stmt=$pdo->prepare('INSERT INTO program_accreditations (program_id,campus_id,accreditation_level,accrediting_body,status,valid_from,valid_until,evidence_url,notes,updated_by) VALUES (?,?,?,?,?,NULLIF(?,\'\')::date,NULLIF(?,\'\')::date,NULLIF(?,\'\'),NULLIF(?,\'\'),?) RETURNING id');
            $stmt->execute([(int)$input['program_id'],(int)$input['campus_id'],trim($input['accreditation_level']),trim((string)($input['accrediting_body']??''))?:null,$input['status'],(string)($input['valid_from']??''),(string)($input['valid_until']??''),trim((string)($input['evidence_url']??'')),trim((string)($input['notes']??'')),(int)$user['id']]);
            $id=(int)$stmt->fetchColumn();
            write_audit($pdo,$user,'created','program_accreditation',$id,['level'=>$input['accreditation_level']]);
            break;
        case 'users':
            $name=trim((string)($input['display_name']??'')); $email=trim((string)($input['email']??'')); $password=(string)($input['password']??''); $role=(string)($input['role']??'');
            if ($name===''||!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($password)<PORTAL_MIN_PASSWORD_LENGTH||!in_array($role,PORTAL_ACCOUNT_ROLES,true)) throw new InvalidArgumentException('Provide a name, valid email, password of at least ' . PORTAL_MIN_PASSWORD_LENGTH . ' characters, and valid role.');
            $stmt=$pdo->prepare('INSERT INTO accounts (display_name,email,password_hash,role) VALUES (?,?,?,?) RETURNING id');
            $stmt->execute([$name,$email,password_hash($password,PASSWORD_DEFAULT),$role]);
            $id=(int)$stmt->fetchColumn();
            write_audit($pdo,$user,'created','account',$id,['email'=>$email,'role'=>$role]);
            break;
        default:
            throw new InvalidArgumentException('This section does not accept new records.');
    }
    $pdo->commit();
    http_response_code($responseCode);
    echo json_encode(['ok' => true, 'id' => $id], JSON_THROW_ON_ERROR);
} catch (InvalidArgumentException $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    http_response_code(422);
    echo json_encode(['error'=>$error->getMessage()]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log((string)$error);
    http_response_code(500);
    echo json_encode(['error'=>'Could not save this record. Check that the supplied options are valid.']);
}
