<?php
require_once __DIR__ . '/../config/db.php';

header('Content-Type: application/json');

$method = $_SERVER['REQUEST_METHOD'];
if (!in_array($method, ['GET','HEAD'], true)) CampusDatabase::beginEdit();
$data = CampusDatabase::getCampusData();

if ($method === 'GET') {
    echo json_encode([
        'success' => true,
        'nodes' => $data['nodes'],
        'edges' => $data['edges']
    ]);
    exit;
}

if ($method === 'POST') {
    $input = json_decode(file_get_contents('php://input'), true);
    if (!$input) {
        $input = $_POST;
    }

    $action = $input['action'] ?? 'add_node';

    if ($action === 'add_node') {
        $nodeId = $input['id'] ?? ('ix_' . time());
        $newNode = [
            'id' => $nodeId,
            'name' => htmlspecialchars($input['name'] ?? 'Pathway Intersection'),
            'lat' => floatval($input['lat']),
            'lng' => floatval($input['lng']),
            'type' => $input['type'] ?? 'intersection'
        ];
        $data['nodes'][] = $newNode;
        CampusDatabase::saveCampusData($data);
        echo json_encode(['success' => true, 'node' => $newNode]);
        exit;
    }

    if ($action === 'add_edge') {
        $from = $input['from'];
        $to = $input['to'];
        // Check if edge already exists
        $exists = false;
        foreach ($data['edges'] as $e) {
            if (($e['from'] === $from && $e['to'] === $to) || ($e['from'] === $to && $e['to'] === $from)) {
                $exists = true;
                break;
            }
        }
        if (!$exists) {
            $data['edges'][] = ['from' => $from, 'to' => $to];
            CampusDatabase::saveCampusData($data);
        }
        echo json_encode(['success' => true, 'message' => 'Edge connected']);
        exit;
    }

    if ($action === 'delete_node') {
        $nodeId = $input['id'];
        $data['nodes'] = array_values(array_filter($data['nodes'], fn($n) => $n['id'] !== $nodeId));
        $data['edges'] = array_values(array_filter($data['edges'], fn($e) => $e['from'] !== $nodeId && $e['to'] !== $nodeId));
        CampusDatabase::saveCampusData($data);
        echo json_encode(['success' => true, 'message' => 'Node removed']);
        exit;
    }

    if ($action === 'delete_edge') {
        $from = $input['from'];
        $to = $input['to'];
        $data['edges'] = array_values(array_filter($data['edges'], fn($e) => !(($e['from'] === $from && $e['to'] === $to) || ($e['from'] === $to && $e['to'] === $from))));
        CampusDatabase::saveCampusData($data);
        echo json_encode(['success' => true, 'message' => 'Edge removed']);
        exit;
    }
}
