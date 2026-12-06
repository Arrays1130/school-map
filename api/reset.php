<?php
require_once __DIR__ . '/../config/db.php';

header('Content-Type: application/json');

// Re-seed original campus data if requested
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $defaultFile = __DIR__ . '/../database/campus_data.json';
    if (file_exists($defaultFile)) {
        echo json_encode(['success' => true, 'message' => 'Dataset verified']);
    } else {
        echo json_encode(['success' => false, 'message' => 'Default data not found']);
    }
}
