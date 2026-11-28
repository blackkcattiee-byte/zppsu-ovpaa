<?php
$bootstrap = dirname(__DIR__, 2) . '/app/src/bootstrap.php';
if (!is_file($bootstrap)) $bootstrap = dirname(__DIR__, 2) . '/src/bootstrap.php';
require_once $bootstrap;
respond(function () {
    db()->query('SELECT 1');
    return ['status' => 'ok'];
});
