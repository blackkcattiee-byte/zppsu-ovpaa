<?php
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/decision_support.php';
respond(function () {
    $pdo = db();
    $pdo->query('SELECT version FROM licensure_students LIMIT 0');
    $pdo->query('SELECT result, archived_at FROM licensure_attempts LIMIT 0');
    $features = ['lemu_licensure', 'lemu_record_management', 'licensure_csv_excel_import', 'licensure_reporting', 'kpi_scorecard_edit', 'kpi_scorecard_choices', 'vpaa_decision_support', 'vpaa_decision_reporting_periods', 'vpaa_ai_briefing_selected_findings'];
    if (decision_support_ai_available()) $features[] = 'vpaa_ai_briefings';
    return [
        'status' => 'ok',
        'features' => $features,
    ];
});
