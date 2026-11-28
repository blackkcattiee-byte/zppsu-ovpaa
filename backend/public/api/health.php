<?php
require_once dirname(__DIR__, 2) . '/src/bootstrap.php';
respond(function () {
    db()->query('SELECT 1');
    return ['status' => 'ok'];
});
