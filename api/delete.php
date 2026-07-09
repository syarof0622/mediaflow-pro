<?php
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization, x-api-key");
header("Content-Type: application/json");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(["error" => "Method not allowed"]);
    exit();
}

$expected_key = "RAHASIA_APP_MEDIAFLOW_2026";
// For Nginx/PHP-FPM compatibility
$headers = function_exists('apache_request_headers') ? apache_request_headers() : [];
$api_key = isset($headers['x-api-key']) ? $headers['x-api-key'] : (isset($_SERVER['HTTP_X_API_KEY']) ? $_SERVER['HTTP_X_API_KEY'] : '');

if ($api_key !== $expected_key) {
    http_response_code(401);
    echo json_encode(["error" => "Unauthorized delete access"]);
    exit();
}

// Get JSON payload
$json = file_get_contents('php://input');
$data = json_decode($json, true);

if (!isset($data['path']) || empty($data['path'])) {
    http_response_code(400);
    echo json_encode(["error" => "Path parameter is required"]);
    exit();
}

$path = $data['path'];

// ==========================================
// PERUBAHAN: CEK KEAMANAN PATH BARU
// ==========================================
// 1. Hapus slash di awal jika ada
$path = ltrim($path, '/');

// 2. Pastikan request path dimulai dengan folder "storage/"
if (strpos($path, 'storage/') !== 0) {
    http_response_code(400);
    echo json_encode(["error" => "Invalid path format"]);
    exit();
}

// 3. Cek Keamanan: Blokir Directory Traversal (..)
// Hacker menggunakan ../ untuk mundur ke folder sistem
if (strpos($path, '..') !== false) {
    http_response_code(403);
    echo json_encode(["error" => "Directory traversal detected! Action blocked."]);
    exit();
}

// 4. Bangun path yang benar
// Jika $path = "storage/workspace1/user1/filename.ext", maka file target = "../storage/workspace1/user1/filename.ext"
$target_file = "../" . $path;
// ==========================================

if (file_exists($target_file)) {
    if (unlink($target_file)) {
        echo json_encode(["success" => true, "message" => "File deleted successfully"]);
    } else {
        http_response_code(500);
        echo json_encode(["error" => "Failed to delete file"]);
    }
} else {
    // File not found is considered a success for idempotent deletion
    echo json_encode(["success" => true, "message" => "File not found or already deleted"]);
}
?>
