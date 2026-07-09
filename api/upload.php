<?php
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization, x-api-key");
header("Content-Type: application/json");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// 2. Terapkan API Key Ringan untuk mencegah Bot luar mengupload file
$expected_key = "RAHASIA_APP_MEDIAFLOW_2026";
// For Nginx/PHP-FPM compatibility
$headers = function_exists('apache_request_headers') ? apache_request_headers() : [];
$api_key = isset($headers['x-api-key']) ? $headers['x-api-key'] : (isset($_SERVER['HTTP_X_API_KEY']) ? $_SERVER['HTTP_X_API_KEY'] : '');

if ($api_key !== $expected_key) {
    http_response_code(401);
    echo json_encode(["error" => "Unauthorized upload access"]);
    exit();
}

// ==========================================
// KATEGORISASI BERDASARKAN ENTITY PATH
// ==========================================
$folder_path = isset($_POST['folder_path']) ? $_POST['folder_path'] : 'general/anonymous';

// Sanitize the folder path strictly to prevent directory traversal
$folder_path = str_replace('..', '', $folder_path); // Remove parent directory references
$folder_path = preg_replace('/[^a-zA-Z0-9_\-\/]/', '', $folder_path); // Allow only alphanumeric, dash, underscore, and slash
$folder_path = trim($folder_path, '/'); // Remove leading/trailing slashes

if (empty($folder_path)) {
    $folder_path = 'general/anonymous';
}

$relative_dir = $folder_path . "/";
$target_dir = "../storage/" . $relative_dir; 

if (!file_exists($target_dir)) {
    mkdir($target_dir, 0755, true); // Menggunakan 0755 lebih aman (bukan 0777)
}
// ==========================================

if (!isset($_FILES["file"])) {
    http_response_code(400);
    echo json_encode(["error" => "No file uploaded"]);
    exit();
}

// 3. Batasi Ukuran File (Maksimal 50MB, bisa diubah)
$max_size_bytes = 50 * 1024 * 1024; // 50MB
if ($_FILES["file"]["size"] > $max_size_bytes) {
    http_response_code(413); // Payload Too Large
    echo json_encode(["error" => "File exceeds the 50MB limit"]);
    exit();
}

// Security: Check file extension
$filename = basename($_FILES["file"]["name"]);
$file_ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION));

$allowed_extensions = ["jpg", "jpeg", "png", "gif", "webp", "mp4", "webm", "pdf", "csv", "doc", "docx", "xls", "xlsx"];
if (!in_array($file_ext, $allowed_extensions)) {
    http_response_code(400);
    echo json_encode(["error" => "File type not allowed"]);
    exit();
}

// Keamanan Tambahan: Verifikasi Mime Type aslinya khusus untuk gambar
if (in_array($file_ext, ["jpg", "jpeg", "png", "gif", "webp"])) {
    if (function_exists('finfo_open')) {
        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        $mime_type = finfo_file($finfo, $_FILES["file"]["tmp_name"]);
        finfo_close($finfo);
        if (strpos($mime_type, 'image/') !== 0) {
            http_response_code(400);
            echo json_encode(["error" => "Fake image detected"]);
            exit();
        }
    } else {
        // Fallback jika ekstensi fileinfo tidak aktif di cPanel
        $img_info = @getimagesize($_FILES["file"]["tmp_name"]);
        if ($img_info === false) {
            http_response_code(400);
            echo json_encode(["error" => "Fake image detected"]);
            exit();
        }
    }
}

// Generate unique filename to avoid overwriting
$new_filename = uniqid() . '_' . time() . '.' . $file_ext;
$target_file = $target_dir . $new_filename;

if (move_uploaded_file($_FILES["file"]["tmp_name"], $target_file)) {
    // Generate public URL
    $protocol = isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on' ? "https" : "http";
    $host = $_SERVER['HTTP_HOST'];
    $path = str_replace($_SERVER['DOCUMENT_ROOT'], "", dirname(__DIR__));
    
    // ==========================================
    // PERUBAHAN: UPDATE URL UNTUK MERUJUK KE FOLDER STORAGE
    // ==========================================
    $public_url = $protocol . "://" . $host . $path . "/storage/" . $relative_dir . $new_filename;
    
    echo json_encode([
        "success" => true,
        "url" => $public_url,
        "path" => "storage/" . $relative_dir . $new_filename
    ]);
} else {
    http_response_code(500);
    echo json_encode(["error" => "Failed to move uploaded file"]);
}
?>
