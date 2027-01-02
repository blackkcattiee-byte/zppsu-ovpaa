<?php
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/decision_support.php';
respond(function () {
    $pdo = db();
    $pdo->query('SELECT version FROM licensure_students LIMIT 0');
    $pdo->query('SELECT result, archived_at, examinee_number FROM licensure_attempts LIMIT 0');
    $pdo->query('SELECT academic_year, deleted_at FROM faculty LIMIT 0');
    $pdo->query('SELECT accreditation_year, deleted_at FROM program_accreditations LIMIT 0');
    $pdo->query('SELECT exam_source FROM program_catalog_choices LIMIT 0');
    $pdo->query('SELECT major_id FROM faculty_roster_assignments LIMIT 0');
    portal_record_revision($pdo);
    $features = ['annual_records_sync', 'official_examinee_numbers', 'faculty_and_accreditation_history', 'lemu_licensure', 'lemu_record_management', 'licensure_csv_excel_import', 'licensure_reporting', 'kpi_scorecard_edit', 'kpi_scorecard_choices', 'vpaa_decision_support', 'vpaa_decision_reporting_periods', 'vpaa_ai_briefing_selected_findings'];
    if (decision_support_ai_available()) $features[] = 'vpaa_ai_briefings';
    $features[] = 'campus_monitoring_catalog';
    return [
        'status' => 'ok',
        'features' => $features,
    ];
});
