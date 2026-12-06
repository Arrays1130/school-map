<?php
require_once __DIR__ . '/../config/db.php';

header('Content-Type: application/json');

$data = CampusDatabase::getCampusData();
echo json_encode($data);
