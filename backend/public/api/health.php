<?php
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
require_once dirname($bootstrap) . '/decision_support.php';
respond(function () {
    $pdo = db();
    $pdo->query('SELECT review_status, review_version FROM board_exam_records LIMIT 0');
    $pdo->query('SELECT status, version FROM vp_student_submissions LIMIT 0');
    $features = ['board_exam_review', 'board_exam_reporting', 'board_exam_request_groups', 'board_exam_request_entry', 'board_exam_request_save', 'board_exam_save_readback', 'board_exam_save_returns_row', 'board_exam_graduation_year', 'board_exam_row_actions', 'kpi_scorecard_edit', 'kpi_scorecard_choices', 'vp_student_requests', 'vpaa_decision_support', 'vpaa_decision_reporting_periods'];
    $features[] = 'board_exam_department_submissions';
    $features[] = 'vpaa_board_exam_request_dashboard';
    $features[] = 'vpaa_ai_briefing_selected_findings';
    if (decision_support_ai_available()) $features[] = 'vpaa_ai_briefings';
    return [
        'status' => 'ok',
        'features' => $features,
    ];
});
