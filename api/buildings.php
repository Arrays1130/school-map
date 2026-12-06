<?php
require_once __DIR__ . '/../config/db.php';

header('Content-Type: application/json');

$method = $_SERVER['REQUEST_METHOD'];
if (!in_array($method, ['GET','HEAD'], true)) CampusDatabase::beginEdit();
$data = CampusDatabase::getCampusData();

if ($method === 'GET') {
    if (isset($_GET['id'])) {
        $id = $_GET['id'];
        foreach ($data['buildings'] as $bld) {
            if ($bld['id'] === $id) {
                echo json_encode(['success' => true, 'building' => $bld]);
                exit;
            }
        }
        echo json_encode(['success' => false, 'message' => 'Building not found']);
        exit;
    }
    echo json_encode(['success' => true, 'buildings' => $data['buildings']]);
    exit;
}

if ($method === 'POST') {
    $input = json_decode(file_get_contents('php://input'), true);
    if (!$input) {
        $input = $_POST;
    }

    if (empty($input['name']) || !isset($input['lat']) || !isset($input['lng'])) {
        echo json_encode(['success' => false, 'message' => 'Name, latitude, and longitude are required']);
        exit;
    }

    $id = !empty($input['id']) ? $input['id'] : ('bld_' . time() . '_' . rand(100, 999));
    $nodeId = !empty($input['node_id']) ? $input['node_id'] : ('n_' . $id);

    $floors = [];
    if (!empty($input['floors'])) {
        $floors = is_array($input['floors']) ? $input['floors'] : json_decode($input['floors'], true);
    }

    $newBuilding = [
        'id' => $id,
        'node_id' => $nodeId,
        'name' => htmlspecialchars($input['name']),
        'code' => htmlspecialchars($input['code'] ?? strtoupper(substr($input['name'], 0, 3))),
        'category' => htmlspecialchars($input['category'] ?? 'academic'),
        'lat' => floatval($input['lat']),
        'lng' => floatval($input['lng']),
        'description' => htmlspecialchars($input['description'] ?? ''),
        'image' => htmlspecialchars($input['image'] ?? 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?w=800&auto=format&fit=crop&q=60'),
        'hours' => htmlspecialchars($input['hours'] ?? 'Open regular hours'),
        'contact' => htmlspecialchars($input['contact'] ?? ''),
        'floors' => $floors ?: [
            ['level' => 'Ground Floor', 'rooms' => ['Entrance', 'Lobby']]
        ]
    ];

    // Check if updating existing
    $found = false;
    foreach ($data['buildings'] as $key => $bld) {
        if ($bld['id'] === $id) {
            $data['buildings'][$key] = $newBuilding;
            $found = true;
            break;
        }
    }
    if (!$found) {
        $data['buildings'][] = $newBuilding;
        // Also ensure node exists for routing
        $data['nodes'][] = [
            'id' => $nodeId,
            'name' => $newBuilding['name'] . ' Entrance',
            'lat' => $newBuilding['lat'],
            'lng' => $newBuilding['lng'],
            'type' => 'building'
        ];
    }

    CampusDatabase::saveCampusData($data);
    echo json_encode(['success' => true, 'building' => $newBuilding, 'message' => 'Building saved successfully']);
    exit;
}

if ($method === 'DELETE') {
    $input = json_decode(file_get_contents('php://input'), true);
    $id = $_GET['id'] ?? ($input['id'] ?? null);

    if (!$id) {
        echo json_encode(['success' => false, 'message' => 'Building ID is required']);
        exit;
    }

    $bldNodeId = null;
    $filtered = [];
    foreach ($data['buildings'] as $bld) {
        if ($bld['id'] === $id) {
            $bldNodeId = $bld['node_id'];
        } else {
            $filtered[] = $bld;
        }
    }
    $data['buildings'] = $filtered;

    if ($bldNodeId) {
        // Remove matching node and edges
        $data['nodes'] = array_values(array_filter($data['nodes'], fn($n) => $n['id'] !== $bldNodeId));
        $data['edges'] = array_values(array_filter($data['edges'], fn($e) => $e['from'] !== $bldNodeId && $e['to'] !== $bldNodeId));
    }

    CampusDatabase::saveCampusData($data);
    echo json_encode(['success' => true, 'message' => 'Building deleted']);
    exit;
}
