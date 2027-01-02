<?php
declare(strict_types=1);

require_once __DIR__ . '/licensure.php';
require_once __DIR__ . '/licensure_write.php';
require_once __DIR__ . '/licensure_import.php';

function faculty_snapshot_sql(?int $year, int $department = 0): string
{
    $scope = faculty_record_scope();
    if ($year !== null) $scope .= " AND split_part(f.academic_year, '-', 1) = '{$year}'";
    $latest = "SELECT DISTINCT ON (f.faculty_key) f.* FROM faculty f WHERE {$scope}
        ORDER BY f.faculty_key, f.academic_year DESC NULLS LAST, f.updated_at DESC, f.id DESC";
    return $department > 0 ? "SELECT * FROM ({$latest}) latest WHERE department_id = {$department}" : $latest;
}

function accreditation_record_scope(bool $includeLegacyDuplicates = false): string
{
    return "a.deleted_at IS NULL" . ($includeLegacyDuplicates ? '' : ' AND NOT a.legacy_year_duplicate')
        . (getenv('APP_DEMO_DATA') === '1' ? ''
        : " AND COALESCE(a.notes, '') NOT LIKE '[DEMO] synthetic accreditation%'
            AND COALESCE(a.notes, '') NOT LIKE '[ZPPSU] synthetic accreditation%'");
}

function accreditation_portfolio_sql(?int $year, int $department = 0): string
{
    $date = $year === null ? 'CURRENT_DATE' : "make_date({$year}, 12, 31)";
    $asOfYear = $year === null ? 'EXTRACT(YEAR FROM CURRENT_DATE)' : (string) $year;
    $scope = accreditation_record_scope();
    $departmentScope = $department > 0 ? "WHERE p.department_id = {$department}" : '';
    return "SELECT p.id AS program_id, c.id AS campus_id, p.name AS program,
        CASE WHEN c.campus_type = 'main' THEN d.name ELSE c.name END AS academic_unit,
        CASE WHEN a.status IS NULL OR a.status = 'unverified' THEN 'Unverified'
             WHEN a.status = 'expired' OR a.valid_until < {$date} THEN 'Expired'
             WHEN a.status = 'planned' OR a.valid_from > {$date} OR a.accreditation_year > {$asOfYear} THEN 'Planned'
             WHEN a.status = 'candidate' THEN 'Under review'
             ELSE 'Current' END AS status,
        a.accreditation_level, a.valid_from, a.valid_until
        FROM program_campuses pc JOIN programs p ON p.id = pc.program_id
        JOIN departments d ON d.id = p.department_id JOIN campuses c ON c.id = pc.campus_id
        LEFT JOIN LATERAL (
            SELECT a.status, a.accreditation_year, a.accreditation_level, a.valid_from, a.valid_until
            FROM program_accreditations a
            WHERE a.program_id = p.id AND a.campus_id = c.id AND {$scope}
                AND (" . ($year === null ? 'TRUE' : "COALESCE(a.accreditation_year, 0) <= {$asOfYear}") . ")
            ORDER BY (a.status = 'current' AND COALESCE(a.accreditation_year, 0) <= {$asOfYear}
                AND (a.valid_from IS NULL OR a.valid_from <= {$date})
                AND (a.valid_until IS NULL OR a.valid_until >= {$date})) DESC,
                (a.valid_from IS NULL OR a.valid_from <= {$date}) DESC,
                a.accreditation_year DESC NULLS LAST, a.valid_from DESC NULLS LAST, a.updated_at DESC, a.id DESC
            LIMIT 1
        ) a ON TRUE {$departmentScope} ORDER BY p.name, academic_unit, c.id";
}

function annual_years(PDO $pdo, bool $includeLegacyDuplicates = false): array
{
    $faculty = faculty_record_scope($includeLegacyDuplicates);
    $accreditation = accreditation_record_scope($includeLegacyDuplicates);
    return [
        'faculty' => $pdo->query("SELECT DISTINCT f.academic_year FROM faculty f WHERE {$faculty}
            AND f.academic_year IS NOT NULL ORDER BY f.academic_year DESC")->fetchAll(PDO::FETCH_COLUMN),
        'accreditation' => $pdo->query("SELECT DISTINCT a.accreditation_year FROM program_accreditations a WHERE {$accreditation}
            AND a.accreditation_year IS NOT NULL ORDER BY a.accreditation_year DESC")->fetchAll(PDO::FETCH_COLUMN),
    ];
}

function portal_reporting_years(PDO $pdo, bool $includeLicensure, array $annual): array
{
    $years = array_merge($annual['accreditation'], array_map(static fn ($year) => substr($year, 0, 4), $annual['faculty']));
    if ($includeLicensure) {
        $demoScope = getenv('APP_DEMO_DATA') === '1' ? 'TRUE' : 'NOT s.is_demo';
        $years = array_merge($years, $pdo->query("SELECT DISTINCT b.exam_year FROM licensure_attempts b
            JOIN licensure_students s ON s.id = b.student_id WHERE b.archived_at IS NULL
            AND b.exam_year IS NOT NULL AND {$demoScope}")->fetchAll(PDO::FETCH_COLUMN));
    }
    $years = array_values(array_unique(array_map('intval', $years)));
    rsort($years, SORT_NUMERIC);
    return $years;
}

function annual_dashboard_stats(PDO $pdo, ?int $year, int $department): array
{
    $snapshot = faculty_snapshot_sql($year, $department);
    $education = $pdo->query("SELECT COUNT(DISTINCT f.id) FILTER (WHERE q.degree_level = 'bachelors') AS bachelors,
        COUNT(DISTINCT f.id) FILTER (WHERE q.degree_level = 'masters') AS masters,
        COUNT(DISTINCT f.id) FILTER (WHERE q.degree_level = 'doctorate') AS doctorate,
        COUNT(DISTINCT f.id) FILTER (WHERE q.degree_level = 'post_doctorate') AS post_doctorate
        FROM ({$snapshot}) f LEFT JOIN faculty_qualifications q ON q.faculty_id = f.id")->fetch();
    $faculty = $pdo->query("SELECT COUNT(*) FILTER (WHERE appointment_type = 'regular') AS regular,
        COUNT(*) FILTER (WHERE appointment_type = 'visiting') AS visiting,
        COUNT(*) FILTER (WHERE studying_masters) AS masters,
        COUNT(*) FILTER (WHERE studying_doctorate) AS doctorate,
        COUNT(*) FILTER (WHERE studying_post_doctorate) AS post_doctorate,
        COUNT(*) FILTER (WHERE studying_masters IS NULL OR studying_doctorate IS NULL
            OR studying_post_doctorate IS NULL) AS study_incomplete FROM ({$snapshot}) f")->fetch();
    $portfolio = $pdo->query(accreditation_portfolio_sql($year, $department))->fetchAll();
    $current = array_filter($portfolio, static fn ($row) => $row['status'] === 'Current');
    $departmentScope = $department > 0 ? "WHERE department_id = {$department}" : '';
    $programs = (int) $pdo->query("SELECT COUNT(*) FROM programs {$departmentScope}")->fetchColumn();
    $accredited = count(array_unique(array_column($current, 'program_id')));
    return [
        'counts' => [
            'faculty' => (int) $faculty['regular'] + (int) $faculty['visiting'],
            'accredited_programs' => $accredited,
            'non_accredited_programs' => $programs - $accredited,
            'programs' => $programs,
        ],
        'faculty_overview' => array_map('intval', $faculty),
        'faculty_education' => array_map('intval', $education),
        'accreditation_attention' => array_values(array_filter($portfolio, static fn ($row) => $row['status'] !== 'Current')),
    ];
}

function faculty_record_year(mixed $input): string
{
    $year = licensure_academic_year($input);
    if (!str_contains($year, '-')) throw new InvalidArgumentException('Enter an academic year as YYYY-YYYY.');
    return $year;
}

function annual_date(mixed $value, string $label): ?string
{
    $date = licensure_text($value, $label, 10);
    if ($date === null) return null;
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $date, $parts)
        || !checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1])) {
        throw new InvalidArgumentException("Enter a valid {$label}.");
    }
    return $date;
}

function annual_lock_record(PDO $pdo, string $section, array $input): array
{
    $id = licensure_id($input['id'] ?? null, 'record', true);
    $sql = $section === 'faculty' ? 'SELECT f.* FROM faculty f WHERE f.id = ? AND ' . faculty_record_scope(true)
        : 'SELECT a.* FROM program_accreditations a WHERE a.id = ? AND ' . accreditation_record_scope(true);
    $record = licensure_query($pdo, "{$sql} FOR UPDATE", [$id])->fetch();
    if (!$record) throw new OutOfBoundsException('This record is unavailable.');
    licensure_check_version($input, $record);
    return $record;
}

function annual_delete(PDO $pdo, array $user, string $section, array $input): array
{
    $record = annual_lock_record($pdo, $section, $input);
    $table = $section === 'faculty' ? 'faculty' : 'program_accreditations';
    $entity = $section === 'faculty' ? 'faculty' : 'program_accreditation';
    licensure_query($pdo, "UPDATE {$table} SET deleted_at = now(), updated_at = now(), version = version + 1 WHERE id = ?", [$record['id']]);
    unset($record['photo_data']);
    write_audit($pdo, $user, 'deleted', $entity, (int) $record['id'], ['before' => $record]);
    return ['id' => $record['id']];
}

function accreditation_save(PDO $pdo, array $user, array $input, array $files): array
{
    $previous = !empty($input['id']) ? annual_lock_record($pdo, 'accreditation', $input) : null;
    $program = licensure_id($input['program_id'] ?? null, 'program', true);
    $campus = licensure_id($input['campus_id'] ?? null, 'campus', true);
    if ((int) ($previous['program_id'] ?? 0) !== $program || (int) ($previous['campus_id'] ?? 0) !== $campus) {
        if (!licensure_query($pdo, 'SELECT 1 FROM program_catalog_choices WHERE campus_id = ?
            AND ? IN (program_id, choice_program_id)', [$campus, $program])->fetchColumn()) {
            throw new InvalidArgumentException('Choose a campus that offers this program.');
        }
    }
    $year = licensure_year($input['accreditation_year'] ?? null, 'accreditation year', true);
    if ($previous && $previous['accreditation_year'] !== null && $year !== (int) $previous['accreditation_year']
        && !$previous['legacy_year_duplicate'] && !$previous['accreditation_year_inferred']) {
        throw new InvalidArgumentException('Add a new record to document accreditation in a different year.');
    }
    $level = licensure_text($input['accreditation_level'] ?? null, 'accreditation level', 100, true);
    $body = licensure_text($input['accrediting_body'] ?? null, 'accrediting body', 180);
    $status = $input['status'] ?? '';
    if (!in_array($status, ['unverified', 'current', 'candidate', 'expired', 'planned'], true)) {
        throw new InvalidArgumentException('Choose a valid accreditation status.');
    }
    $from = annual_date($input['valid_from'] ?? null, 'valid-from date');
    $until = annual_date($input['valid_until'] ?? null, 'valid-until date');
    if ($from !== null && $until !== null && $until < $from) throw new InvalidArgumentException('The end date must follow the start date.');
    $url = licensure_text($input['evidence_url'] ?? null, 'evidence link', 2000);
    if ($url !== null && (!filter_var($url, FILTER_VALIDATE_URL) || !in_array(strtolower((string) parse_url($url, PHP_URL_SCHEME)), ['http', 'https'], true))) {
        throw new InvalidArgumentException('Enter an HTTP or HTTPS evidence link.');
    }
    $notes = $input['notes'] ?? '';
    if (!is_string($notes) || !mb_check_encoding($notes, 'UTF-8') || mb_strlen($notes) > 5000
        || str_contains($notes, "\0") || (getenv('APP_DEMO_DATA') !== '1' && str_starts_with($notes, '[DEMO] synthetic accreditation'))) {
        throw new InvalidArgumentException('Enter notes of up to 5,000 characters.');
    }
    $moved = !$previous || $year !== (int) $previous['accreditation_year']
        || $program !== (int) $previous['program_id'] || $campus !== (int) $previous['campus_id'];
    if ($moved && licensure_query($pdo, 'SELECT 1 FROM program_accreditations
        WHERE program_id = ? AND campus_id = ? AND accreditation_year = ? AND deleted_at IS NULL',
        [$program, $campus, $year])->fetchColumn()) {
        throw new DomainException('An accreditation record already exists for this program, campus, and year.');
    }
    $values = [$program, $campus, $year, $level, $body, $status, $from, $until, $url, trim($notes) ?: null, $user['id']];
    if ($previous) {
        $legacyDuplicate = $previous['legacy_year_duplicate'] && !$moved && licensure_query($pdo,
            'SELECT 1 FROM program_accreditations WHERE program_id = ? AND campus_id = ? AND accreditation_year = ?
                AND id <> ? AND deleted_at IS NULL AND NOT legacy_year_duplicate',
            [$program, $campus, $year, $previous['id']])->fetchColumn();
        $saved = licensure_query($pdo, 'UPDATE program_accreditations SET program_id = ?, campus_id = ?,
            accreditation_year = ?, accreditation_year_inferred = FALSE, accreditation_level = ?, accrediting_body = ?, status = ?, valid_from = ?,
            valid_until = ?, evidence_url = ?, notes = ?, updated_by = ?, updated_at = now(), version = version + 1,
            legacy_year_duplicate = ? WHERE id = ? RETURNING *',
            [...$values, $legacyDuplicate ? 'true' : 'false', $previous['id']])->fetch();
    } else {
        $saved = licensure_query($pdo, 'INSERT INTO program_accreditations (program_id, campus_id, accreditation_year,
            accreditation_level, accrediting_body, status, valid_from, valid_until, evidence_url, notes, updated_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *', $values)->fetch();
    }
    $documents = accreditation_save_documents($pdo, (int) $saved['id'], $files);
    write_audit($pdo, $user, $previous ? 'updated' : 'created', 'program_accreditation',
        (int) $saved['id'], ['before' => $previous, 'after' => $saved, 'documents' => $documents]);
    return ['id' => $saved['id']];
}

function accreditation_save_documents(PDO $pdo, int $id, array $files): array
{
    $errors = (array) ($files['error'] ?? []);
    if (count($errors) > 10 || array_sum((array) ($files['size'] ?? [])) > 5 * 1024 * 1024) {
        throw new InvalidArgumentException('Upload up to ten PDFs and 5 MB total per submission.');
    }
    $paths = (array) ($files['tmp_name'] ?? []);
    $names = (array) ($files['name'] ?? []);
    $saved = [];
    foreach ($errors as $index => $error) {
        if ($error === UPLOAD_ERR_NO_FILE) continue;
        if ($error !== UPLOAD_ERR_OK || !is_uploaded_file($paths[$index] ?? '')) {
            throw new InvalidArgumentException('Choose PDFs up to 5 MB total.');
        }
        $contents = file_get_contents($paths[$index]);
        if (!is_string($contents) || !str_starts_with($contents, '%PDF-')) {
            throw new InvalidArgumentException('Choose valid PDF documents.');
        }
        $name = licensure_text(basename(str_replace('\\', '/', $names[$index] ?? '')), 'document filename', 180, true);
        licensure_query($pdo, "INSERT INTO accreditation_documents (accreditation_id, filename, contents)
            VALUES (?, ?, decode(?, 'base64')) ON CONFLICT (accreditation_id, filename)
            DO UPDATE SET contents = EXCLUDED.contents", [$id, $name, base64_encode($contents)]);
        $saved[] = $name;
    }
    return $saved;
}

function faculty_carry_forward(PDO $pdo, array $user, array $input): array
{
    $source = faculty_record_year($input['source_year'] ?? null);
    $target = faculty_record_year($input['target_year'] ?? null);
    if ($target <= $source) throw new InvalidArgumentException('Choose a target academic year after the source year.');
    $scope = faculty_record_scope();
    $records = licensure_query($pdo, "SELECT DISTINCT ON (f.faculty_key) f.id FROM faculty f WHERE {$scope}
        AND f.academic_year = ? AND NOT EXISTS (SELECT 1 FROM faculty t WHERE t.faculty_key = f.faculty_key
            AND t.academic_year = ? AND t.deleted_at IS NULL)
        ORDER BY f.faculty_key, f.legacy_year_duplicate, f.id DESC", [$source, $target])->fetchAll(PDO::FETCH_COLUMN);
    foreach ($records as $id) {
        $created = licensure_query($pdo, 'INSERT INTO faculty (employee_no, full_name, department_id, program_id, campus_id,
            appointment_type, academic_rank, application_date, studying_masters, studying_doctorate, studying_post_doctorate,
            academic_year, source_faculty_id, photo_data, photo_mime, photo_name)
            SELECT employee_no, full_name, department_id, program_id, campus_id, appointment_type, academic_rank,
               application_date, studying_masters, studying_doctorate, studying_post_doctorate, ?, COALESCE(source_faculty_id, id),
               photo_data, photo_mime, photo_name
            FROM faculty WHERE id = ? RETURNING id', [$target, $id])->fetchColumn();
        licensure_query($pdo, 'INSERT INTO faculty_qualifications (faculty_id, degree_level, degree_name, field_of_study, institution, year_completed, graduation_date)
            SELECT ?, degree_level, degree_name, field_of_study, institution, year_completed, graduation_date FROM faculty_qualifications WHERE faculty_id = ?',
            [$created, $id]);
        licensure_query($pdo, 'INSERT INTO faculty_roster_assignments (faculty_id, campus_id, program_id, major_id)
            SELECT ?, campus_id, program_id, major_id FROM faculty_roster_assignments WHERE faculty_id = ?', [$created, $id]);
        write_audit($pdo, $user, 'carried forward', 'faculty', (int) $created, ['source_id' => $id, 'academic_year' => $target]);
    }
    return ['rows' => count($records)];
}

function faculty_save(PDO $pdo, array $user, array $input): array
{
    $previous = !empty($input['id']) ? annual_lock_record($pdo, 'faculty', $input) : null;
    $employee = licensure_text($input['employee_no'] ?? null, 'university number', 60, !$previous || !empty($previous['employee_no']));
    if ($employee !== null && getenv('APP_DEMO_DATA') !== '1' && preg_match('/' . DEMO_FACULTY_NUMBER . '/D', $employee)) {
        throw new InvalidArgumentException('This university number is reserved for demo faculty.');
    }
    $name = licensure_text($input['full_name'] ?? null, 'full name', 180, true);
    $department = licensure_id($input['department_id'] ?? null, 'department', true);
    $previousProgram = (int) ($previous['department_id'] ?? 0) === $department ? ($previous['program_id'] ?? null) : null;
    $program = licensure_id(array_key_exists('program_id', $input) ? $input['program_id'] : $previousProgram, 'program');
    $campus = licensure_id(array_key_exists('campus_id', $input) ? $input['campus_id'] : ($previous['campus_id'] ?? null), 'campus');
    $year = faculty_record_year($input['academic_year'] ?? null);
    if ($previous && $previous['academic_year'] !== null && $year !== $previous['academic_year']
        && !$previous['legacy_year_duplicate'] && !$previous['academic_year_inferred']) {
        throw new InvalidArgumentException('Add a new record or carry this academic year forward to preserve the history.');
    }
    $appointment = $input['appointment_type'] ?? '';
    if (!in_array($appointment, ['regular', 'visiting'], true)) throw new InvalidArgumentException('Choose Regular or Visiting Lecturer.');
    if (!licensure_query($pdo, 'SELECT 1 FROM departments WHERE id = ?', [$department])->fetchColumn()) {
        throw new InvalidArgumentException('Choose an existing department.');
    }
    if ($program !== null && !licensure_query($pdo, 'SELECT 1 FROM programs WHERE id = ? AND department_id = ?', [$program, $department])->fetchColumn()) {
        throw new InvalidArgumentException('Choose a program in the selected department.');
    }
    if ($campus !== null && !licensure_query($pdo, 'SELECT 1 FROM campuses WHERE id = ?', [$campus])->fetchColumn()) {
        throw new InvalidArgumentException('Choose an existing campus.');
    }
    $rank = licensure_text($input['academic_rank'] ?? null, 'academic rank', 120);
    $date = annual_date($input['application_date'] ?? null, 'application date');
    $identity = $employee === null ? false : licensure_query($pdo, 'SELECT faculty_key FROM faculty
        WHERE lower(btrim(employee_no)) = lower(?) AND id <> ? ORDER BY id LIMIT 1',
        [$employee, $previous['id'] ?? 0])->fetchColumn();
    if ($previous && $identity && (int) $identity !== (int) $previous['faculty_key'] && !empty($previous['employee_no'])) {
        throw new DomainException('This university number belongs to another faculty member.');
    }
    $facultyKey = $identity ?: ($previous['faculty_key'] ?? null);
    $moved = !$previous || $year !== $previous['academic_year']
        || ($employee !== null && mb_strtolower($employee) !== mb_strtolower($previous['employee_no'] ?? ''));
    if ($moved && licensure_query($pdo, 'SELECT 1 FROM faculty f WHERE f.academic_year = ? AND f.id <> ?
        AND f.deleted_at IS NULL AND (f.faculty_key = ? OR lower(btrim(f.employee_no)) = lower(?))',
        [$year, $previous['id'] ?? 0, $facultyKey, $employee])->fetchColumn()) {
        throw new DomainException('This faculty member already has a record for that academic year.');
    }
    $studies = [];
    foreach (['studying_masters', 'studying_doctorate', 'studying_post_doctorate'] as $field) {
        $value = array_key_exists($field, $input) ? $input[$field] : ($previous[$field] ?? null);
        if ($value !== null && !is_bool($value)) throw new InvalidArgumentException('Choose a valid graduate study status.');
        $studies[] = $value === null ? null : ($value ? 'true' : 'false');
    }
    $values = [$employee, $name, $department, $program, $campus, $appointment, $rank, $date, $year,
        ...$studies, $facultyKey == ($previous['id'] ?? 0) ? null : $facultyKey];
    if ($previous) {
        $legacyDuplicate = $previous['legacy_year_duplicate'] && !$moved && licensure_query($pdo,
            'SELECT 1 FROM faculty WHERE faculty_key = ? AND academic_year = ? AND id <> ?
                AND deleted_at IS NULL AND NOT legacy_year_duplicate',
            [$facultyKey, $year, $previous['id']])->fetchColumn();
        $saved = licensure_query($pdo, 'UPDATE faculty SET employee_no = ?, full_name = ?, department_id = ?,
            program_id = ?, campus_id = ?, appointment_type = ?, academic_rank = ?, application_date = ?,
            academic_year = ?, academic_year_inferred = FALSE, studying_masters = ?, studying_doctorate = ?,
            studying_post_doctorate = ?, source_faculty_id = ?,
            version = version + 1, updated_at = now(), legacy_year_duplicate = ?
            WHERE id = ? RETURNING *', [...$values, $legacyDuplicate ? 'true' : 'false', $previous['id']])->fetch();
    } else {
        $saved = licensure_query($pdo, 'INSERT INTO faculty (employee_no, full_name, department_id, program_id, campus_id,
            appointment_type, academic_rank, application_date, academic_year, studying_masters, studying_doctorate,
            studying_post_doctorate, source_faculty_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *', $values)->fetch();
    }
    $id = (int) $saved['id'];
    if (array_key_exists('assignments', $input)) {
        faculty_save_assignments($pdo, $id, $input['assignments']);
    } elseif (!$previous && $program !== null && $campus !== null) {
        licensure_query($pdo, 'INSERT INTO faculty_roster_assignments (faculty_id, campus_id, program_id, major_id)
            SELECT ?, pc.campus_id, COALESCE(x.program_id, pc.program_id),
                CASE WHEN x.major_name IS NOT NULL THEN x.choice_program_id END
            FROM program_campuses pc LEFT JOIN program_catalog_choices x
                ON x.campus_id = pc.campus_id AND x.choice_program_id = pc.program_id
            WHERE pc.campus_id = ? AND pc.program_id = ?', [$id, $campus, $program]);
    }
    if (array_key_exists('additional_qualifications', $input) || !empty($input['degree_name'])) {
        licensure_query($pdo, 'DELETE FROM faculty_qualifications WHERE faculty_id = ?', [$id]);
        faculty_save_qualifications($pdo, $id, $input);
    }
    unset($previous['photo_data'], $saved['photo_data']);
    write_audit($pdo, $user, $previous ? 'updated' : 'created', 'faculty', $id, ['before' => $previous, 'after' => $saved]);
    return ['id' => $id];
}

function faculty_save_assignments(PDO $pdo, int $id, mixed $assignments): void
{
    if (!is_array($assignments) || !array_is_list($assignments) || count($assignments) > 100) {
        throw new InvalidArgumentException('Enter up to 100 campus and program assignments.');
    }
    licensure_query($pdo, 'DELETE FROM faculty_roster_assignments WHERE faculty_id = ?', [$id]);
    $seen = [];
    foreach ($assignments as $assignment) {
        if (!is_array($assignment)) throw new InvalidArgumentException('Enter a valid roster assignment.');
        $campus = licensure_id($assignment['campus_id'] ?? null, 'assigned campus', true);
        $program = licensure_id($assignment['program_id'] ?? null, 'assigned program', true);
        $major = licensure_id($assignment['major_id'] ?? null, 'assigned major');
        $offering = "{$campus}:{$program}";
        if (isset($seen[$offering])) throw new InvalidArgumentException('Assign this faculty member once per campus and program.');
        $seen[$offering] = true;
        if (!licensure_query($pdo, 'SELECT 1 FROM program_catalog_offerings pc WHERE pc.campus_id = ? AND pc.program_id = ?
            AND (CAST(? AS bigint) IS NULL OR EXISTS (SELECT 1 FROM program_catalog_choices x
                WHERE x.campus_id = pc.campus_id AND x.program_id = pc.program_id
                AND x.choice_program_id = ? AND x.major_name IS NOT NULL))', [$campus, $program, $major, $major])->fetchColumn()) {
            throw new InvalidArgumentException('Choose a program and major offered at the assigned campus.');
        }
        licensure_query($pdo, 'INSERT INTO faculty_roster_assignments (faculty_id, campus_id, program_id, major_id)
            VALUES (?, ?, ?, ?)', [$id, $campus, $program, $major]);
    }
}

function faculty_save_qualifications(PDO $pdo, int $id, array $input): void
{
    $aliases = ['bachelors' => 'bachelors', 'bachelor' => 'bachelors', 'masters' => 'masters', 'masteral' => 'masters',
        'doctorate' => 'doctorate', 'doctoral' => 'doctorate', 'post_doctorate' => 'post_doctorate',
        'post doctorate' => 'post_doctorate', 'other' => 'other'];
    $text = $input['additional_qualifications'] ?? '';
    if (!is_string($text) || strlen($text) > 30000) throw new InvalidArgumentException('Enter up to 30,000 bytes of qualifications.');
    $rows = [];
    if (!empty($input['degree_name'])) {
        $rows[] = [$input['degree_level'] ?? 'masters', $input['degree_name'], $input['field_of_study'] ?? null,
            $input['institution'] ?? null, ($input['graduation_date'] ?? '') ?: ($input['year_completed'] ?? null)];
    }
    foreach (preg_split('/\r?\n/', $text) as $line) {
        if (trim($line) === '') continue;
        $columns = explode('|', $line);
        if (count($columns) > 5) throw new InvalidArgumentException('Use degree level | degree name | field | institution | year for qualifications.');
        $rows[] = array_pad($columns, 5, null);
    }
    $insert = $pdo->prepare('INSERT INTO faculty_qualifications (faculty_id, degree_level, degree_name, field_of_study,
        institution, year_completed, graduation_date) VALUES (?, ?, ?, ?, ?, ?, ?)');
    foreach ($rows as [$level, $degree, $field, $institution, $year]) {
        $key = strtolower(trim((string) $level));
        if (!isset($aliases[$key])) throw new InvalidArgumentException('Choose a valid qualification level.');
        $completion = trim((string) $year);
        $date = str_contains($completion, '-') ? annual_date($completion, 'graduation date') : null;
        $completedYear = licensure_year($date ? substr($date, 0, 4) : $completion, 'qualification year');
        $insert->execute([$id, $aliases[$key], licensure_text($degree, 'degree name', 200, true),
            licensure_text($field, 'field of study', 200), licensure_text($institution, 'institution', 200),
            $completedYear, $date]);
    }
}

const FACULTY_IMPORT_COLUMNS = ['employee_no', 'full_name', 'academic_year', 'department_id', 'program_id',
    'campus_id', 'appointment_type', 'academic_rank', 'application_date', 'degree_level', 'degree_name',
    'field_of_study', 'institution', 'year_completed', 'graduation_date', 'additional_qualifications', 'studying_masters',
    'studying_doctorate', 'studying_post_doctorate'];

function faculty_import_date(string $value, bool $excel, bool $date1904): string
{
    if (!$excel || $value === '') return $value;
    if (preg_match('/^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.0+)?$/D', $value, $parts)) return $parts[1];
    if (!preg_match('/^\d{1,6}(?:\.0+)?$/D', $value)) return $value;
    $days = (int) $value;
    if ($days > 110000 || (!$date1904 && $days === 60)) throw new InvalidArgumentException('Enter a valid Excel application date.');
    $origin = $date1904 ? '1904-01-01' : ($days < 60 ? '1899-12-31' : '1899-12-30');
    return (new DateTimeImmutable($origin))->modify("+{$days} days")->format('Y-m-d');
}

function faculty_import(PDO $pdo, array $user, array $file, bool $preview): array
{
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || $file['size'] > 2 * 1024 * 1024) {
        throw new InvalidArgumentException('Choose a CSV or Excel .xlsx file up to 2 MB.');
    }
    $extension = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
    $excel = $extension === 'xlsx';
    $source = match ($extension) {
        'csv' => licensure_csv_rows($file['tmp_name']),
        'xlsx' => licensure_excel_rows($file['tmp_name'], true),
        default => throw new InvalidArgumentException('Choose a CSV or Excel .xlsx file.'),
    };
    $header = $issues = $sample = [];
    $count = 0;
    foreach ($source as $rowNumber => $cells) {
        $nonText = [];
        $date1904 = false;
        if ($excel) [$cells, $nonText, $date1904] = $cells;
        $cells = array_map(static fn ($v) => trim((string) $v), $cells);
        $nonempty = array_filter($cells, static fn ($v) => $v !== '');
        if (!$nonempty) continue;
        if (!$header) {
            $header = array_map('strtolower', $nonempty);
            $required = ['employee_no', 'full_name', 'academic_year', 'department_id', 'appointment_type'];
            if (array_diff($required, $header) || array_diff($header, FACULTY_IMPORT_COLUMNS)
                || count($header) !== count(array_unique($header))) {
                throw new InvalidArgumentException('Use the faculty import template and include all required columns.');
            }
            continue;
        }
        if (++$count > LICENSURE_IMPORT_ROWS) throw new InvalidArgumentException('Import up to 2,000 rows per file.');
        if ($preview) $pdo->exec('SAVEPOINT faculty_import_row');
        try {
            if (array_diff_key($nonempty, $header)) throw new InvalidArgumentException('A value is missing a column heading.');
            $record = [];
            foreach ($header as $index => $column) {
                if ($column === 'employee_no' && isset($nonText[$index])) {
                    throw new InvalidArgumentException('Store the university number as text in Excel.');
                }
                $record[$column] = $cells[$index] ?? '';
            }
            $record['application_date'] = faculty_import_date($record['application_date'] ?? '', $excel, $date1904);
            $record['appointment_type'] = match (strtolower($record['appointment_type'])) {
                'vl', 'visiting', 'visiting lecturer' => 'visiting', default => strtolower($record['appointment_type']),
            };
            foreach (['studying_masters', 'studying_doctorate', 'studying_post_doctorate'] as $field) {
                $record[$field] = match (strtolower($record[$field] ?? '')) {
                    'yes', 'true', '1' => true,
                    'no', 'false', '0' => false,
                    '' => null,
                    default => throw new InvalidArgumentException('Graduate study status must be yes, no, or blank.'),
                };
            }
            faculty_save($pdo, $user, $record);
            if ($preview && count($sample) < 10) $sample[] = ['row' => $rowNumber] + $record;
        } catch (InvalidArgumentException | DomainException $error) {
            if (!$preview) throw new InvalidArgumentException("Row {$rowNumber}: " . $error->getMessage(), previous: $error);
            $pdo->exec('ROLLBACK TO SAVEPOINT faculty_import_row');
            $issues[] = "Row {$rowNumber}: " . $error->getMessage();
        }
        if ($preview) $pdo->exec('RELEASE SAVEPOINT faculty_import_row');
    }
    if (!$count) throw new InvalidArgumentException('Add at least one faculty row below the headers.');
    if (!$preview) write_audit($pdo, $user, 'imported', 'faculty', 0, ['rows' => $count]);
    return $preview ? ['rows' => $count, 'sample' => $sample, 'issues' => $issues] : ['rows' => $count];
}

function annual_faculty_records(PDO $pdo, ?string $year, bool $includeLegacyDuplicates): array
{
    $scope = faculty_record_scope($includeLegacyDuplicates);
    $records = licensure_query($pdo, "SELECT f.id, f.version, f.faculty_key, f.employee_no, f.full_name,
        f.academic_year, f.academic_year_inferred, f.department_id, f.program_id, f.campus_id, f.application_date, f.created_at, f.updated_at,
        f.studying_masters::int, f.studying_doctorate::int, f.studying_post_doctorate::int, f.legacy_year_duplicate,
        d.name AS department, p.name AS program, c.name AS campus, f.appointment_type, f.academic_rank,
        COALESCE(q.qualifications, '') AS qualifications, COALESCE(q.qualification_details, '') AS qualification_details,
        COALESCE(q.attainment_levels, '') AS attainment_levels, q.qualification_years,
        f.photo_data IS NOT NULL AS has_photo, highest.detail AS highest_education_detail,
        COALESCE(roster.assignments, '[]') AS assignments
        FROM faculty f JOIN departments d ON d.id = f.department_id
        LEFT JOIN programs p ON p.id = f.program_id LEFT JOIN campuses c ON c.id = f.campus_id
        LEFT JOIN LATERAL (
            SELECT json_agg(json_build_object('campus_id', r.campus_id, 'program_id', r.program_id,
                'major_id', r.major_id, 'campus', site.name, 'program', subject.name, 'major', x.major_name)
                ORDER BY site.name, subject.name) AS assignments
            FROM faculty_roster_assignments r JOIN campuses site ON site.id = r.campus_id
            JOIN programs subject ON subject.id = r.program_id
            LEFT JOIN program_catalog_choices x ON x.campus_id = r.campus_id AND x.choice_program_id = r.major_id
            WHERE r.faculty_id = f.id
        ) roster ON TRUE
        LEFT JOIN LATERAL (
            SELECT string_agg(DISTINCT degree_name, ' · ' ORDER BY degree_name) AS qualifications,
                string_agg(DISTINCT degree_level, ',' ORDER BY degree_level) AS attainment_levels,
                string_agg(DISTINCT year_completed::text, ' · ' ORDER BY year_completed::text) AS qualification_years,
                string_agg(details, chr(10) ORDER BY details) AS qualification_details
            FROM (
                SELECT DISTINCT degree_name, degree_level, year_completed,
                    concat_ws(' | ', degree_level, degree_name, COALESCE(field_of_study, ''),
                        COALESCE(institution, ''), COALESCE(graduation_date::text, year_completed::text, '')) AS details
                FROM faculty_qualifications WHERE faculty_id = f.id
            ) qualifications
        ) q ON TRUE
        LEFT JOIN LATERAL (
            SELECT concat_ws(' | ', grade.degree_level, grade.degree_name, COALESCE(grade.institution, ''),
                COALESCE(grade.graduation_date::text, grade.year_completed::text, '')) AS detail
            FROM faculty_qualifications grade WHERE grade.faculty_id = f.id
            ORDER BY CASE grade.degree_level WHEN 'post_doctorate' THEN 4 WHEN 'doctorate' THEN 3
                WHEN 'masters' THEN 2 WHEN 'bachelors' THEN 1 ELSE 0 END DESC,
                grade.graduation_date DESC NULLS LAST, grade.year_completed DESC NULLS LAST, grade.id DESC
            LIMIT 1
        ) highest ON TRUE WHERE {$scope}" . ($year === null ? '' : ' AND f.academic_year = ?') .
        ' ORDER BY f.academic_year DESC NULLS LAST, lower(f.full_name), f.id',
        $year === null ? [] : [$year])->fetchAll();
    foreach ($records as &$record) $record['assignments'] = json_decode($record['assignments'], true, flags: JSON_THROW_ON_ERROR);
    unset($record);
    return $records;
}

function annual_accreditation_records(PDO $pdo, ?int $year, bool $includeLegacyDuplicates): array
{
    $scope = accreditation_record_scope($includeLegacyDuplicates);
    $date = $year === null ? 'CURRENT_DATE' : "make_date({$year}, 12, 31)";
    $asOfYear = $year === null ? 'EXTRACT(YEAR FROM CURRENT_DATE)' : (string) $year;
    $records = licensure_query($pdo, "SELECT a.id, a.version, a.program_id, a.campus_id, p.department_id,
        a.accreditation_year, a.accreditation_year_inferred, a.accreditation_level, a.accrediting_body, a.status, a.valid_from, a.valid_until,
        a.notes, a.evidence_url, a.updated_at, a.legacy_year_duplicate, doc.document_name,
        COALESCE(doc.documents, '[]') AS documents,
        (a.status = 'current' AND a.accreditation_year IS NOT NULL
            AND (a.valid_from IS NULL OR a.valid_from <= make_date(a.accreditation_year, 12, 31))
            AND (a.valid_until IS NULL OR a.valid_until >= make_date(a.accreditation_year, 12, 31))) AS current_at_year_end,
        CASE WHEN a.status = 'unverified' THEN 'unverified'
             WHEN a.status = 'expired' OR a.valid_until < {$date} THEN 'expired'
             WHEN a.accreditation_year > {$asOfYear} OR a.valid_from > {$date} THEN 'planned'
             ELSE a.status END AS effective_status,
        COALESCE(parent.name, p.name) AS program, x.major_name AS major,
        COALESCE(x.program_id, p.id) AS catalog_program_id, d.name AS department, c.name AS campus
        FROM program_accreditations a JOIN programs p ON p.id = a.program_id
        JOIN departments d ON d.id = p.department_id JOIN campuses c ON c.id = a.campus_id
        LEFT JOIN program_catalog_choices x ON x.campus_id = a.campus_id AND x.choice_program_id = p.id
        LEFT JOIN programs parent ON parent.id = x.program_id
        LEFT JOIN LATERAL (
            SELECT string_agg(filename, ' · ' ORDER BY id) AS document_name,
                json_agg(json_build_object('id', id, 'name', filename) ORDER BY id) AS documents
            FROM accreditation_documents WHERE accreditation_id = a.id
        ) doc ON TRUE WHERE {$scope}"
        . ($year === null ? '' : ' AND a.accreditation_year = ?') .
        ' ORDER BY a.accreditation_year DESC NULLS LAST, a.updated_at DESC, a.id DESC',
        $year === null ? [] : [$year])->fetchAll();
    foreach ($records as &$record) $record['documents'] = json_decode($record['documents'], true, flags: JSON_THROW_ON_ERROR);
    unset($record);
    return $records;
}

function annual_filter_records(array $records, string $section, array $filters): array
{
    $equals = $section === 'faculty' ? ['department_id', 'appointment_type']
        : ['department_id', 'campus_id', 'accreditation_level', 'effective_status'];
    $program = licensure_id($filters['program_id'] ?? null, 'program');
    $campus = licensure_id($filters['campus_id'] ?? null, 'campus');
    $searchKeys = $section === 'faculty'
        ? ['full_name', 'employee_no', 'department', 'program', 'campus', 'academic_rank', 'qualifications', 'qualification_details', 'attainment_levels']
        : ['program', 'major', 'department', 'campus', 'accreditation_level', 'status', 'effective_status', 'accrediting_body'];
    $search = mb_strtolower(licensure_text($filters['q'] ?? null, 'search term', 180) ?? '');
    $matches = [];
    foreach ($equals as $key) $matches[$key] = licensure_text($filters[$key] ?? null, $key, 180);
    $education = licensure_text($filters['education'] ?? null, 'education filter', 30);
    $overview = licensure_text($filters['overview'] ?? null, 'overview filter', 30);
    $study = licensure_text($filters['study'] ?? null, 'study filter', 30);
    $studyKeys = ['studying_masters', 'studying_doctorate', 'studying_post_doctorate'];
    if ($section === 'faculty' && ($filters['snapshot'] ?? '') === '1') {
        usort($records, static fn ($left, $right) => strcmp($right['academic_year'] ?? '', $left['academic_year'] ?? '')
            ?: strcmp($right['updated_at'], $left['updated_at']) ?: $right['id'] <=> $left['id']);
        $latest = [];
        foreach ($records as $record) $latest[$record['faculty_key']] ??= $record;
        $records = array_values($latest);
    }
    return array_values(array_filter($records, static function (array $row) use ($matches, $search, $searchKeys,
        $section, $education, $overview, $study, $studyKeys, $program, $campus): bool {
        foreach ($matches as $key => $value) {
            if ($value !== null && (string) $row[$key] !== $value) return false;
        }
        $assignments = $row['assignments'] ?? [];
        $terms = implode(' ', array_map(static fn ($key) => $row[$key] ?? '', $searchKeys));
        foreach ($assignments as $assignment) $terms .= ' ' . implode(' ', [$assignment['program'], $assignment['campus'], $assignment['major']]);
        if ($search !== '' && !str_contains(mb_strtolower($terms), $search)) {
            return false;
        }
        if ($section !== 'faculty') return $program === null
            || in_array($program, [(int) $row['program_id'], (int) $row['catalog_program_id']], true);
        if ($program !== null || $campus !== null) {
            $scopes = $assignments ?: [$row];
            if (!array_filter($scopes, static fn ($assignment) =>
                ($campus === null || (int) $assignment['campus_id'] === $campus)
                && ($program === null || (int) $assignment['program_id'] === $program
                    || (int) ($assignment['major_id'] ?? 0) === $program))) return false;
        }
        $levels = explode(',', $row['attainment_levels']);
        if ($education !== null && !in_array($education, $levels, true)) return false;
        if ($overview !== null && $row['appointment_type'] !== $overview && !in_array($overview, $levels, true)) return false;
        if ($study === 'missing') return count(array_filter($studyKeys, static fn ($key) => $row[$key] === null)) > 0;
        return $study === null || (in_array($study, $studyKeys, true) && (int) $row[$study] === 1);
    }));
}

function annual_export(array $rows, string $section, array $filters): never
{
    $headers = $section === 'faculty' ? [
        'employee_no' => 'University number', 'full_name' => 'Full name', 'academic_year' => 'Academic year',
        'department' => 'Department', 'program' => 'Program', 'campus' => 'Campus', 'major' => 'Assigned major', 'appointment_type' => 'Employment status',
        'academic_rank' => 'Academic rank', 'qualifications' => 'Qualifications', 'attainment_levels' => 'Education levels',
        'qualification_details' => 'Qualification details', 'application_date' => 'Application date',
        'studying_masters' => 'Master’s in progress', 'studying_doctorate' => 'Doctoral in progress',
        'studying_post_doctorate' => 'Postdoctoral in progress', 'updated_at' => 'Last updated',
    ] : [
        'program' => 'Program', 'department' => 'Department', 'campus' => 'Campus', 'major' => 'Major', 'accreditation_year' => 'Accreditation year',
        'accreditation_level' => 'Level', 'accrediting_body' => 'Accrediting body', 'status' => 'Recorded status',
        'effective_status' => 'Effective status', 'valid_from' => 'Valid from', 'valid_until' => 'Valid until',
        'evidence_url' => 'Evidence link', 'document_name' => 'Supporting document', 'notes' => 'Notes', 'updated_at' => 'Last updated',
    ];
    header('Content-Type: text/csv; charset=utf-8');
    header("Content-Disposition: attachment; filename=\"{$section}-records.csv\"");
    $output = fopen('php://output', 'wb');
    fwrite($output, "\xEF\xBB\xBF");
    portal_csv_line($output, array_values($headers));
    foreach ($rows as $row) {
        $assignments = $row['assignments'] ?? [];
        $roster = $assignments ? array_filter($assignments, static fn (array $entry): bool =>
            (empty($filters['campus_id']) || (string) $entry['campus_id'] === (string) $filters['campus_id'])
            && (empty($filters['program_id']) || (string) $entry['program_id'] === (string) $filters['program_id']
                || (string) $entry['major_id'] === (string) $filters['program_id'])) : [[]];
        foreach ($roster as $assignment) {
            $entry = $assignment + $row;
            portal_csv_line($output, array_map(static fn ($key) => $entry[$key] ?? null, array_keys($headers)));
        }
    }
    fclose($output);
    exit;
}

function annual_faculty_upload_photo(PDO $pdo, array $user, array $input): array
{
    $facultyId = filter_var($input['record_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if (!$facultyId) throw new InvalidArgumentException('Choose a faculty record for this photo.');
    [$encodedPhoto, $photoBytes, $photoMime, $photoName] = portal_decode_upload(
        $input['file_base64'] ?? null,
        is_string($input['file_name'] ?? null) ? $input['file_name'] : 'faculty-photo',
        ['image/jpeg', 'image/png', 'image/webp'],
        'photo'
    );
    $scope = faculty_record_scope(true);
    $photoUpdate = $pdo->prepare("UPDATE faculty f SET photo_data=decode(?, 'base64'), photo_mime=?, photo_name=?, updated_at = now(), version = version + 1 WHERE id=? AND {$scope} RETURNING id");
    $photoUpdate->execute([$encodedPhoto, $photoMime, $photoName, $facultyId]);
    $id = (int) $photoUpdate->fetchColumn();
    if (!$id) throw new InvalidArgumentException('Faculty record was not found.');
    write_audit($pdo, $user, 'uploaded', 'faculty_photo', $id, ['file_name' => $photoName, 'mime_type' => $photoMime, 'size_bytes' => strlen($photoBytes)]);
    return ['id' => $id];
}
