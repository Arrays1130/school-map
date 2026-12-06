<?php
// Database & Storage Configuration for Campus AR Navigation System
// Seamlessly connects to MySQL if available, or transparently falls back to JSON file storage.

function requireCampusAdmin() {
    $allowed = array_filter(array_map('trim', explode(',', getenv('CAMPUS_ADMIN_USERS') ?: '')));
    $user = $_SERVER['REMOTE_USER'] ?? '';
    if (!$user || !in_array($user, $allowed, true)) {
        http_response_code(403);
        exit('Administrator access required');
    }
    if (!in_array($_SERVER['REQUEST_METHOD'], ['GET','HEAD'], true) &&
        ($_SERVER['HTTP_X_CAMPUS_EDIT'] ?? '') !== '1') {
        http_response_code(403);
        exit('Missing edit header');
    }
}

class CampusDatabase {
    private static $pdo = null;
    private static $jsonFile = __DIR__ . '/../database/campus_data.json';
    private static $connectedToMySQL = false;

    public static function getConnection() {
        if (self::$pdo !== null) {
            return self::$pdo;
        }

        $host = '127.0.0.1';
        $db   = 'school_map';
        $user = getenv('CAMPUS_MYSQL_USER');
        if (!$user) return null;
        $pass = getenv('CAMPUS_MYSQL_PASSWORD') ?: '';
        $charset = 'utf8mb4';

        $dsn = "mysql:host=$host;dbname=$db;charset=$charset";
        $options = [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_SILENT,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
            PDO::ATTR_TIMEOUT            => 2, // fast 2 second timeout for fallback
        ];

        try {
            self::$pdo = new PDO($dsn, $user, $pass, $options);
            self::$connectedToMySQL = true;
        } catch (\PDOException $e) {
            // MySQL unavailable; will use JSON fallback
            self::$pdo = null;
            self::$connectedToMySQL = false;
        }

        return self::$pdo;
    }

    public static function isMySQLConnected() {
        self::getConnection();
        return self::$connectedToMySQL;
    }

    public static function getCampusData() {
        // Return full JSON dataset
        if (file_exists(self::$jsonFile)) {
            $json = file_get_contents(self::$jsonFile);
            $data = json_decode($json, true);
            if ($data) {
                $data['storage_mode'] = self::isMySQLConnected() ? 'mysql' : 'json_fallback';
                return $data;
            }
        }
        return ['error' => 'No campus data found'];
    }

    public static function beginEdit() {
        requireCampusAdmin();
        static $lock;
        $lock = fopen(self::$jsonFile . '.lock', 'c');
        if (!$lock || !flock($lock, LOCK_EX)) throw new RuntimeException('Cannot lock campus data');
    }

    public static function saveCampusData($data) {
        if (!isset($data['nodes'], $data['edges'], $data['buildings'])) throw new RuntimeException('Incomplete dataset');
        $ids = [];
        foreach ($data['nodes'] as $node) {
            if (empty($node['id']) || isset($ids[$node['id']])) {
                http_response_code(422);
                exit('Invalid or duplicate node');
            }
            $ids[$node['id']] = true;
        }
        foreach ($data['edges'] as $edge) {
            if (!isset($ids[$edge['from']], $ids[$edge['to']])) {
                http_response_code(422);
                exit('Unknown edge endpoint');
            }
        }
        unset($data['storage_mode']);
        $json = json_encode($data, JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR);
        $tmp = tempnam(dirname(self::$jsonFile), '.campus-');
        try {
            if (file_put_contents($tmp, $json) !== strlen($json) || !rename($tmp, self::$jsonFile)) {
                throw new RuntimeException('Campus data save failed');
            }
        } finally {
            if (file_exists($tmp)) unlink($tmp);
        }
        error_log('Campus data updated by ' . $_SERVER['REMOTE_USER']);
        return true;
    }
}
