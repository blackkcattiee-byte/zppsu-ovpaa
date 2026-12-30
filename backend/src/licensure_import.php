<?php
declare(strict_types=1);

const LICENSURE_IMPORT_ROWS = 2000;

function licensure_spreadsheet_xml(ZipArchive $archive, string $path, bool $required = true): ?SimpleXMLElement
{
    $entry = $archive->statName($path);
    if (!$entry && !$required) return null;
    if (!$entry || $entry['size'] > 12 * 1024 * 1024) {
        throw new InvalidArgumentException('The Excel worksheet is missing or too large.');
    }
    $contents = $archive->getFromName($path);
    if (!is_string($contents) || str_contains($contents, "\0") || stripos($contents, '<!DOCTYPE') !== false
        || ($xml = @simplexml_load_string($contents, SimpleXMLElement::class, LIBXML_NONET)) === false) {
        throw new InvalidArgumentException('The Excel workbook contains invalid worksheet data.');
    }
    return $xml;
}

function licensure_spreadsheet_text(SimpleXMLElement $cell): string
{
    $parts = $cell->xpath('./*[local-name()="t"] | ./*[local-name()="r"]/*[local-name()="t"]') ?: [];
    return implode('', array_map('strval', $parts));
}

function licensure_excel_rows(string $path, bool $includeTypes = false): Generator
{
    if (!class_exists(ZipArchive::class) || !function_exists('simplexml_load_string')) {
        throw new RuntimeException('Excel import requires PHP ZipArchive and SimpleXML.');
    }
    $archive = new ZipArchive();
    if ($archive->open($path, ZipArchive::RDONLY) !== true) {
        throw new InvalidArgumentException('Choose a valid .xlsx workbook.');
    }
    try {
        $workbook = licensure_spreadsheet_xml($archive, 'xl/workbook.xml');
        $properties = $workbook->xpath('/*/*[local-name()="workbookPr"]')[0] ?? null;
        $date1904 = in_array((string) ($properties['date1904'] ?? ''), ['true', '1'], true);
        $sheet = $workbook->xpath('/*/*[local-name()="sheets"]/*[local-name()="sheet"]')[0] ?? null;
        $sheetId = null;
        foreach ($sheet?->getNamespaces(true) ?? [] as $namespace) {
            $attribute = $sheet->attributes($namespace)['id'] ?? null;
            if ($attribute !== null) $sheetId = (string) $attribute;
        }
        $relations = licensure_spreadsheet_xml($archive, 'xl/_rels/workbook.xml.rels');
        $sheetPath = null;
        foreach ($relations->xpath('/*/*[local-name()="Relationship"]') ?: [] as $relation) {
            if ((string) $relation['Id'] !== $sheetId || (string) $relation['TargetMode'] === 'External') continue;
            $target = (string) $relation['Target'];
            $sheetPath = str_starts_with($target, '/') ? ltrim($target, '/') : 'xl/' . $target;
        }
        if ($sheetPath === null || !preg_match('~^xl/worksheets/[\w.-]+\.xml$~D', $sheetPath)) {
            throw new InvalidArgumentException('The workbook must contain a worksheet as its first sheet.');
        }

        $strings = licensure_spreadsheet_xml($archive, 'xl/sharedStrings.xml', false);
        $shared = array_map('licensure_spreadsheet_text', $strings?->xpath('/*/*[local-name()="si"]') ?: []);
        $worksheet = licensure_spreadsheet_xml($archive, $sheetPath);
        foreach ($worksheet->xpath('/*/*[local-name()="sheetData"]/*[local-name()="row"]') ?: [] as $row) {
            $fields = $nonText = [];
            foreach ($row->xpath('./*[local-name()="c"]') ?: [] as $cell) {
                if (!preg_match('/^([A-Z]{1,3})[1-9][0-9]*$/D', (string) $cell['r'], $reference)) {
                    throw new InvalidArgumentException('An Excel cell has an invalid reference.');
                }
                $type = (string) $cell['t'];
                $value = (string) ($cell->xpath('./*[local-name()="v"]')[0] ?? '');
                if ($type === 'inlineStr') {
                    $inline = $cell->xpath('./*[local-name()="is"]')[0] ?? null;
                    $value = $inline ? licensure_spreadsheet_text($inline) : '';
                } elseif ($type === 's') {
                    $value = $shared[$value] ?? throw new InvalidArgumentException('An Excel cell references missing text.');
                }
                if (trim($value) === '') continue;
                if ($type === 'e') throw new InvalidArgumentException('Correct the Excel cell error at ' . (string) $cell['r'] . '.');
                $column = 0;
                foreach (str_split($reference[1]) as $letter) $column = $column * 26 + ord($letter) - 64;
                if ($column > 32) throw new InvalidArgumentException('Keep import data within the first 32 columns.');
                $fields[$column - 1] = $value;
                if (!in_array($type, ['inlineStr', 's', 'str'], true) || $cell->xpath('./*[local-name()="f"]')) {
                    $nonText[$column - 1] = true;
                }
            }
            yield (int) $row['r'] => $includeTypes ? [$fields, $nonText, $date1904] : $fields;
        }
    } finally {
        $archive->close();
    }
}

function licensure_csv_rows(string $path): Generator
{
    $stream = fopen($path, 'rb');
    if (!$stream) throw new InvalidArgumentException('Could not open the CSV file.');
    try {
        $bom = fread($stream, 3);
        if ($bom !== "\xEF\xBB\xBF") rewind($stream);
        $row = 0;
        while (($fields = fgetcsv($stream, null, ',', '"', '')) !== false) yield ++$row => $fields;
    } finally {
        fclose($stream);
    }
}

function licensure_duplicate_message(PDOException $error): string
{
    return str_contains($error->getMessage(), 'licensure_active_examinee_schedule')
        ? 'This examinee number already exists for the selected program and examination schedule.'
        : 'A record already exists for this student and period.';
}

function licensure_import(PDO $pdo, array $user, string $mode, array $input, array $file, int $program, bool $preview): array
{
    $fileError = $file['error'] ?? UPLOAD_ERR_NO_FILE;
    if ($fileError !== UPLOAD_ERR_OK || ($file['size'] ?? 0) > 2 * 1024 * 1024) {
        throw new InvalidArgumentException('Choose a CSV or Excel .xlsx file no larger than 2 MB.');
    }
    $extension = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
    $source = match ($extension) {
        'csv' => licensure_csv_rows($file['tmp_name']),
        'xlsx' => licensure_excel_rows($file['tmp_name'], true),
        default => throw new InvalidArgumentException('Choose a CSV or Excel .xlsx file.'),
    };
    $required = match ($mode) {
        'students' => ['student_number', 'full_name'],
        'takers' => ['student_number', 'examinee_number', 'full_name', 'graduation_year', 'classification'],
        'passers' => ['examinee_number'],
        default => throw new InvalidArgumentException('Choose a licensure record type.'),
    };
    $allowed = match ($mode) {
        'students' => ['student_number', 'full_name', 'graduation_year'],
        'takers' => ['student_number', 'examinee_number', 'full_name', 'graduation_year', 'classification', 'result', 'percentile'],
        'passers' => ['examinee_number', 'student_number'],
    };
    unset($input['id'], $input['version'], $input['student_id']);
    $header = null;
    $count = 0;
    $seen = [];
    $issues = $sample = [];
    foreach ($source as $rowNumber => $cells) {
        $nonText = [];
        if ($extension === 'xlsx') [$cells, $nonText] = $cells;
        $cells = array_map(static fn ($value) => trim((string) $value), $cells);
        if (!array_filter($cells, static fn ($value) => $value !== '')) continue;
        if ($header === null) {
            $header = array_map(static function ($value): string {
                $key = strtolower((string) preg_replace('/[ _-]+/', '_', $value));
                return ['student_id' => 'student_number', 'year_of_graduation' => 'graduation_year',
                    'examinee_no' => 'examinee_number', 'taker_classification' => 'classification',
                    'examination_result' => 'result', 'score' => 'percentile'][$key] ?? $key;
            }, array_filter($cells, static fn ($value) => $value !== ''));
            if (array_diff($required, $header) || array_diff($header, $allowed) || count($header) !== count(array_unique($header))) {
                throw new InvalidArgumentException('Check the header row against the import template. Required columns are '
                    . implode(', ', $required) . '.');
            }
            continue;
        }
        if (++$count > LICENSURE_IMPORT_ROWS) throw new InvalidArgumentException('Import up to 2,000 rows per file.');
        if ($preview) $pdo->exec('SAVEPOINT import_row');
        try {
            if (array_filter(array_diff_key($cells, $header), static fn ($value) => $value !== '')) {
                throw new InvalidArgumentException('A value is missing a column heading.');
            }
            $record = [];
            foreach ($header as $index => $column) {
                if ($column === 'examinee_number' && isset($nonText[$index])) {
                    throw new InvalidArgumentException('Store the official examinee number as text in Excel.');
                }
                $record[$column] = $cells[$index] ?? '';
            }
            $keyColumn = $mode === 'passers' ? 'examinee_number' : 'student_number';
            $keyLabel = $mode === 'passers' ? 'examinee number' : 'student ID';
            $studentKey = mb_strtolower(licensure_text($record[$keyColumn], $keyLabel, 80, true));
            if (isset($seen[$studentKey])) throw new DomainException("This {$keyLabel} appears more than once in the file.");
            $seen[$studentKey] = true;
            if ($mode === 'takers') {
                $record['classification'] = match (strtolower($record['classification'])) {
                    'first-time', 'first-time taker', 'first time', 'first_time' => 'first_time',
                    'repeater' => 'repeater',
                    default => '',
                };
                $record['result'] = strtolower($record['result'] ?? '') ?: 'pending';
            }
            licensure_save_record($pdo, $user, $mode, $record + $input, $program);
            if ($preview && count($sample) < 10) $sample[] = ['row' => $rowNumber] + $record;
        } catch (InvalidArgumentException | DomainException | PDOException $error) {
            if ($error instanceof PDOException && $error->getCode() !== '23505') throw $error;
            $message = $error instanceof PDOException ? licensure_duplicate_message($error) : $error->getMessage();
            if (!$preview) throw new InvalidArgumentException("Row {$rowNumber}: {$message}", previous: $error);
            $pdo->exec('ROLLBACK TO SAVEPOINT import_row');
            $issues[] = "Row {$rowNumber}: {$message}";
        }
        if ($preview) $pdo->exec('RELEASE SAVEPOINT import_row');
    }
    if ($count === 0) throw new InvalidArgumentException('Add at least one data row below the headers.');
    if ($preview) return ['rows' => $count, 'sample' => $sample, 'issues' => $issues];
    write_audit($pdo, $user, 'imported', 'licensure_import', 0, ['rows' => $count, 'mode' => $mode,
        'program_id' => $program, 'academic_year' => $input['academic_year'] ?? null,
        'exam_year' => $input['exam_year'] ?? $input['planned_exam_year'] ?? null,
        'schedule' => $input['schedule'] ?? $input['planned_schedule'] ?? null]);
    return ['rows' => $count];
}
