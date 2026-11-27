<?php
require_once '/var/www/app/src/bootstrap.php';
respond(function () {
    db()->query('SELECT 1');
    return ['status' => 'ok'];
});
