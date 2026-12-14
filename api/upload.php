<?php
declare(strict_types=1);
@ini_set('upload_max_filesize', '200M');
@ini_set('post_max_size', '200M');
@ini_set('memory_limit', '512M');
@ini_set('max_execution_time', '600');
@ini_set('max_input_time', '600');

require __DIR__ . '/_auth-helper.php';

$config = mfp_load_config();
mfp_apply_cors($config);
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit();
if ($_SERVER['REQUEST_METHOD'] !== 'POST') mfp_json(405, ['error' => 'Method not allowed']);

// Check if request exceeded post_max_size
if (str_starts_with(strtolower($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/form-data') && empty($_FILES) && empty($_POST) && isset($_SERVER['CONTENT_LENGTH']) && (int)$_SERVER['CONTENT_LENGTH'] > 0) {
    $maxPost = ini_get('post_max_size');
    mfp_json(413, ['error' => "File exceeds post_max_size limit ({$maxPost}). Please adjust post_max_size in cPanel PHP configuration."]);
}

$json = json_decode((string) file_get_contents('php://input'), true);
$json = is_array($json) ? $json : [];
$user = mfp_authenticated_user($config);
$workspaceId = (string) ($_POST['workspace_id'] ?? $json['workspace_id'] ?? '');
mfp_require_workspace_member($config, $user, $workspaceId);
$action = (string) ($_POST['action'] ?? $json['action'] ?? 'upload');

function mfp_public_storage_directory(string $relativePath, bool $create): ?string {
    $storageRoot = dirname(__DIR__) . '/storage';
    if (!is_dir($storageRoot)) {
        if (!$create) return null;
        if (!mkdir($storageRoot, 0755, true) && !is_dir($storageRoot)) mfp_json(500, ['error' => 'Storage unavailable']);
    }
    $root = realpath($storageRoot);
    if ($root === false) mfp_json(500, ['error' => 'Storage unavailable']);
    @chmod($root, 0755);

    $directory = $root;
    foreach (explode('/', trim($relativePath, '/')) as $segment) {
        if ($segment === '') continue;
        if (!preg_match('/^[A-Za-z0-9_.-]+$/', $segment) || $segment === '..') mfp_json(403, ['error' => 'Forbidden']);
        $directory .= DIRECTORY_SEPARATOR . $segment;
        if (!is_dir($directory)) {
            if (!$create) return null;
            if (!mkdir($directory, 0755) && !is_dir($directory)) mfp_json(500, ['error' => 'Storage unavailable']);
        }
        if (!@chmod($directory, 0755)) mfp_json(500, ['error' => 'Storage permissions are invalid']);
    }
    $resolved = realpath($directory);
    if ($resolved === false || !str_starts_with($resolved . DIRECTORY_SEPARATOR, $root . DIRECTORY_SEPARATOR)) {
        mfp_json(403, ['error' => 'Forbidden']);
    }
    return $resolved;
}

function mfp_public_host(array $config): string {
    $configured = (string) ($config['private']['APP_PUBLIC_HOST'] ?? '');
    if ($configured === '' && !empty($config['runtime']['CPANEL_UPLOAD_URL'])) {
        $parsedHost = parse_url((string) $config['runtime']['CPANEL_UPLOAD_URL'], PHP_URL_HOST);
        if (is_string($parsedHost)) $configured = $parsedHost;
    }
    if ($configured === '') {
        $configured = (string) ($config['runtime']['VERIFIED_DOMAIN'] ?? $_SERVER['SERVER_NAME'] ?? '');
    }
    $configured = strtolower(trim($configured));
    if (!preg_match('/^[a-z0-9.-]+(?::[0-9]{1,5})?$/', $configured)) {
        mfp_json(500, ['error' => 'Invalid public host configuration']);
    }
    return $configured;
}

if ($action === 'list') {
    mfp_rate_limit($workspaceId . ':' . $user['id'], 'list-files', 60);
    $resourcePath = trim((string) ($json['resource_path'] ?? $_POST['resource_path'] ?? ''), '/');
    $relativeDirectory = mfp_workspace_path($workspaceId, 'workspaces/' . $workspaceId . '/' . $resourcePath);
    $directory = mfp_public_storage_directory($relativeDirectory, false);
    if ($directory === null) mfp_json(200, ['success' => true, 'files' => []]);

    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $basePath = rtrim(str_replace($_SERVER['DOCUMENT_ROOT'], '', dirname(__DIR__)), '/');
    $publicHost = mfp_public_host($config);
    $baseUrl = $scheme . '://' . $publicHost . $basePath . '/storage/' . $relativeDirectory . '/';
    $files = [];
    foreach (new DirectoryIterator($directory) as $entry) {
        if (!$entry->isFile() || $entry->isDot() || str_starts_with($entry->getFilename(), '.')) continue;
        @chmod($entry->getPathname(), 0644);
        $files[] = [
            'name' => $entry->getFilename(),
            'url' => $baseUrl . rawurlencode($entry->getFilename()),
            'created_at' => gmdate('c', $entry->getMTime()),
            'size' => $entry->getSize(),
        ];
    }
    usort($files, fn(array $a, array $b): int => strcmp($b['created_at'], $a['created_at']));
    mfp_json(200, ['success' => true, 'files' => array_slice($files, 0, 50)]);
}
if ($action !== 'upload') mfp_json(400, ['error' => 'Invalid action']);
mfp_rate_limit($workspaceId . ':' . $user['id'], 'upload', 30);

$folderPath = mfp_workspace_path($workspaceId, (string) ($_POST['folder_path'] ?? ''));
if (!isset($_FILES['file']) || !is_uploaded_file($_FILES['file']['tmp_name'])) {
    mfp_json(400, ['error' => 'No file uploaded or file size exceeds PHP upload limit']);
}
$file = $_FILES['file'];
if (($file['error'] ?? UPLOAD_ERR_OK) !== UPLOAD_ERR_OK) {
    $errCode = $file['error'] ?? 0;
    if ($errCode === UPLOAD_ERR_INI_SIZE || $errCode === UPLOAD_ERR_FORM_SIZE) {
        mfp_json(413, ['error' => 'File exceeds upload limit set in PHP configuration']);
    }
    mfp_json(400, ['error' => "Upload failed with code {$errCode}"]);
}

// Support up to 200MB limit
$maxSizeBytes = 200 * 1024 * 1024;
if (($file['size'] ?? 0) < 1 || $file['size'] > $maxSizeBytes) {
    mfp_json(413, ['error' => 'File exceeds the maximum limit of 200MB']);
}

$extension = strtolower(pathinfo((string) $file['name'], PATHINFO_EXTENSION));
$ole = ['application/CDFV2', 'application/x-ole-storage', 'application/octet-stream'];
$ooxml = ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'];
$allowed = [
    // Images
    'jpg' => ['image/jpeg'], 'jpeg' => ['image/jpeg'], 'png' => ['image/png'], 'gif' => ['image/gif'], 'webp' => ['image/webp'],
    'ico' => ['image/x-icon', 'image/vnd.microsoft.icon', 'application/octet-stream'],
    'psd' => ['image/vnd.adobe.photoshop', 'application/octet-stream', 'application/x-photoshop'],
    'ai'  => ['application/postscript', 'application/pdf', 'application/octet-stream'],

    // Documents & Spreadsheets
    'pdf' => ['application/pdf'], 'csv' => ['text/plain', 'text/csv', 'application/csv'],
    'txt' => ['text/plain'], 'md' => ['text/plain', 'text/markdown'],
    'json' => ['application/json', 'text/plain'],
    // Microsoft Office (legacy binary = OLE2, modern = zipped OOXML) and OpenDocument.
    // libmagic reports these inconsistently, so every plausible detected type is accepted; the file signature
    // check below is what really verifies the container.
    'doc'  => array_merge(['application/msword'], $ole),
    'dot'  => array_merge(['application/msword'], $ole),
    'xls'  => array_merge(['application/vnd.ms-excel'], $ole),
    'xlt'  => array_merge(['application/vnd.ms-excel'], $ole),
    'ppt'  => array_merge(['application/vnd.ms-powerpoint'], $ole),
    'pps'  => array_merge(['application/vnd.ms-powerpoint'], $ole),
    'pot'  => array_merge(['application/vnd.ms-powerpoint'], $ole),
    'vsd'  => array_merge(['application/vnd.visio'], $ole),
    'pub'  => array_merge(['application/vnd.ms-publisher'], $ole),
    'mpp'  => array_merge(['application/vnd.ms-project'], $ole),
    'msg'  => array_merge(['application/vnd.ms-outlook'], $ole),
    'docx' => array_merge(['application/vnd.openxmlformats-officedocument.wordprocessingml.document'], $ooxml),
    'dotx' => array_merge(['application/vnd.openxmlformats-officedocument.wordprocessingml.template'], $ooxml),
    'docm' => array_merge(['application/vnd.ms-word.document.macroEnabled.12'], $ooxml),
    'xlsx' => array_merge(['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], $ooxml),
    'xltx' => array_merge(['application/vnd.openxmlformats-officedocument.spreadsheetml.template'], $ooxml),
    'xlsm' => array_merge(['application/vnd.ms-excel.sheet.macroEnabled.12'], $ooxml),
    'xlsb' => array_merge(['application/vnd.ms-excel.sheet.binary.macroEnabled.12'], $ooxml),
    'pptx' => array_merge(['application/vnd.openxmlformats-officedocument.presentationml.presentation'], $ooxml),
    'ppsx' => array_merge(['application/vnd.openxmlformats-officedocument.presentationml.slideshow'], $ooxml),
    'potx' => array_merge(['application/vnd.openxmlformats-officedocument.presentationml.template'], $ooxml),
    'pptm' => array_merge(['application/vnd.ms-powerpoint.presentation.macroEnabled.12'], $ooxml),
    'vsdx' => array_merge(['application/vnd.ms-visio.drawing'], $ooxml),
    'odt'  => array_merge(['application/vnd.oasis.opendocument.text'], $ooxml),
    'ods'  => array_merge(['application/vnd.oasis.opendocument.spreadsheet'], $ooxml),
    'odp'  => array_merge(['application/vnd.oasis.opendocument.presentation'], $ooxml),
    'rtf'  => ['text/rtf', 'application/rtf', 'text/plain', 'application/octet-stream'],
    'eml'  => ['message/rfc822', 'text/plain', 'application/octet-stream'],

    // Videos
    'mp4' => ['video/mp4', 'application/octet-stream'], 
    'webm' => ['video/webm', 'application/octet-stream'],
    'mov' => ['video/quicktime', 'video/x-quicktime', 'application/octet-stream'],
    'avi' => ['video/x-msvideo', 'video/avi', 'application/octet-stream'],
    'mkv' => ['video/x-matroska', 'application/octet-stream'],

    // Audio
    'mp3' => ['audio/mpeg', 'audio/mp3', 'application/octet-stream'],
    'wav' => ['audio/wav', 'audio/x-wav', 'application/octet-stream'],
    'aac' => ['audio/aac', 'application/octet-stream'],
    'm4a' => ['audio/x-m4a', 'audio/mp4', 'application/octet-stream'],
    'ogg' => ['audio/ogg', 'application/ogg', 'application/octet-stream'],

    // Archives
    'zip' => ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
    'rar' => ['application/x-rar-compressed', 'application/octet-stream', 'application/vnd.rar'],
    '7z'  => ['application/x-7z-compressed', 'application/octet-stream'],
    'tar' => ['application/x-tar', 'application/octet-stream'],
    'gz'  => ['application/gzip', 'application/x-gzip', 'application/octet-stream'],
];

if (!array_key_exists($extension, $allowed)) {
    mfp_json(400, ['error' => "File type '.{$extension}' is not allowed"]);
}

$tmp = $file['tmp_name'];
$mime = function_exists('finfo_open') ? (string) finfo_file(finfo_open(FILEINFO_MIME_TYPE), $tmp) : '';
if ($mime !== '' && !in_array($mime, $allowed[$extension], true)) {
    mfp_json(400, ['error' => 'Invalid file content']);
}

$head = (string) file_get_contents($tmp, false, null, 0, 64);
if (($extension === 'pdf' && !str_starts_with($head, '%PDF-'))
    || ($extension === 'ico' && !str_starts_with($head, "\x00\x00\x01\x00"))
    || (in_array($extension, ['docx', 'dotx', 'docm', 'xlsx', 'xltx', 'xlsm', 'xlsb', 'pptx', 'ppsx', 'potx', 'pptm', 'vsdx', 'odt', 'ods', 'odp', 'zip'], true) && !str_starts_with($head, "PK\x03\x04"))
    || (in_array($extension, ['doc', 'dot', 'xls', 'xlt', 'ppt', 'pps', 'pot', 'vsd', 'pub', 'mpp', 'msg'], true) && !str_starts_with($head, "\xD0\xCF\x11\xE0"))
    || ($extension === 'rtf' && !str_starts_with(ltrim($head), '{\\rtf'))
    || ($extension === 'webm' && !str_starts_with($head, "\x1A\x45\xDF\xA3"))
    || ($extension === 'mp4' && strpos(substr($head, 4), 'ftyp') === false)) {
    mfp_json(400, ['error' => 'Invalid file signature']);
}

if (in_array($extension, ['jpg', 'jpeg', 'png', 'gif', 'webp'], true) && @getimagesize($tmp) === false) {
    mfp_json(400, ['error' => 'Invalid image content']);
}

function mfp_create_image_thumbnail(string $sourcePath, string $thumbPath, int $maxDim = 320): bool {
    if (!extension_loaded('gd') || !function_exists('imagecreatefromstring')) {
        return false;
    }
    $imageData = @file_get_contents($sourcePath);
    if ($imageData === false) return false;

    $srcImg = @imagecreatefromstring($imageData);
    if ($srcImg === false) return false;

    $origW = imagesx($srcImg);
    $origH = imagesy($srcImg);
    if ($origW <= 0 || $origH <= 0) {
        imagedestroy($srcImg);
        return false;
    }

    if ($origW > $maxDim || $origH > $maxDim) {
        if ($origW > $origH) {
            $newH = (int) round(($origH * $maxDim) / $origW);
            $newW = $maxDim;
        } else {
            $newW = (int) round(($origW * $maxDim) / $origH);
            $newH = $maxDim;
        }
    } else {
        $newW = $origW;
        $newH = $origH;
    }

    $thumbImg = imagecreatetruecolor($newW, $newH);
    if ($thumbImg === false) {
        imagedestroy($srcImg);
        return false;
    }

    imagealphablending($thumbImg, false);
    imagesavealpha($thumbImg, true);
    $transparent = imagecolorallocatealpha($thumbImg, 255, 255, 255, 127);
    imagefilledrectangle($thumbImg, 0, 0, $newW, $newH, $transparent);

    imagecopyresampled($thumbImg, $srcImg, 0, 0, 0, 0, $newW, $newH, $origW, $origH);

    $saved = false;
    if (function_exists('imagewebp')) {
        $saved = @imagewebp($thumbImg, $thumbPath, 80);
    } else if (function_exists('imagejpeg')) {
        $saved = @imagejpeg($thumbImg, $thumbPath, 80);
    }

    imagedestroy($srcImg);
    imagedestroy($thumbImg);
    if ($saved) {
        @chmod($thumbPath, 0644);
    }
    return $saved;
}

mfp_public_storage_directory($folderPath, true);
$relative = $folderPath . '/' . bin2hex(random_bytes(16)) . '_' . time() . '.' . $extension;
$target = mfp_safe_storage_file($relative);

if (!move_uploaded_file($tmp, $target)) {
    mfp_json(500, ['error' => 'Failed to save uploaded file']);
}

if (!@chmod($target, 0644)) {
    @unlink($target);
    mfp_json(500, ['error' => 'Uploaded file is not web-readable']);
}

$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$basePath = rtrim(str_replace($_SERVER['DOCUMENT_ROOT'], '', dirname(__DIR__)), '/');
$publicHost = mfp_public_host($config);
$mainUrl = $scheme . '://' . $publicHost . $basePath . '/storage/' . $relative;

$thumbUrl = null;
if (in_array($extension, ['jpg', 'jpeg', 'png', 'gif', 'webp'], true)) {
    $thumbFolderRelative = 'workspaces/' . $workspaceId . '/thumbnails';
    $thumbDirectory = mfp_public_storage_directory($thumbFolderRelative, true);
    if ($thumbDirectory !== null) {
        $thumbFilename = 'thumb_' . pathinfo($target, PATHINFO_FILENAME) . '.webp';
        $thumbTarget = $thumbDirectory . DIRECTORY_SEPARATOR . $thumbFilename;
        if (mfp_create_image_thumbnail($target, $thumbTarget, 320)) {
            $thumbUrl = $scheme . '://' . $publicHost . $basePath . '/storage/' . $thumbFolderRelative . '/' . $thumbFilename;
        }
    }
}

mfp_json(200, [
    'success' => true, 
    'url' => $mainUrl, 
    'thumbnail_url' => $thumbUrl ?? $mainUrl,
    'path' => 'storage/' . $relative
]);

