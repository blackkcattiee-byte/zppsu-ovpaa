<?php
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
respond(function () {
    $pdo = db();
    $pdo->query('SELECT review_status, review_version FROM board_exam_records LIMIT 0');
    $pdo->query('SELECT status, version FROM vp_student_submissions LIMIT 0');
    return [
        'status' => 'ok',
        'features' => ['board_exam_review', 'board_exam_reporting', 'board_exam_request_groups', 'board_exam_request_entry', 'kpi_scorecard_edit', 'kpi_scorecard_choices', 'vp_student_requests'],
    ];
});
