<?php
declare(strict_types=1);
require __DIR__ . '/_auth-helper.php';

$config = mfp_load_config();
mfp_apply_cors($config);
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit();
if ($_SERVER['REQUEST_METHOD'] !== 'POST') mfp_json(405, ['error' => 'Method not allowed']);
$data = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($data)) mfp_json(400, ['error' => 'Invalid request']);

$user = mfp_authenticated_user($config);
$workspaceId = (string) ($data['workspace_id'] ?? '');
$role = mfp_require_workspace_member($config, $user, $workspaceId);
mfp_require_non_guest_role($role);
mfp_rate_limit($workspaceId . ':' . $user['id'], 'delete', 60);
$path = ltrim((string) ($data['path'] ?? ''), '/');
if (str_starts_with($path, 'storage/')) $path = substr($path, strlen('storage/'));
$path = mfp_authorized_storage_path($config, $user, $workspaceId, $path);
$target = mfp_safe_storage_file($path);

if (is_file($target)) {
    $filename = pathinfo($target, PATHINFO_FILENAME);
    $storageRoot = dirname(__DIR__) . '/storage';
    $thumbFolderPath = mfp_workspace_path($workspaceId, 'workspaces/' . $workspaceId . '/thumbnails');
    $thumbTarget = $storageRoot . '/' . $thumbFolderPath . '/thumb_' . $filename . '.webp';
    if (is_file($thumbTarget)) {
        @unlink($thumbTarget);
    }

    if (!unlink($target)) {
        mfp_json(500, ['error' => 'Delete failed']);
    }
}

mfp_json(200, ['success' => true]);
