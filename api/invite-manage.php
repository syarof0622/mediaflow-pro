<?php
declare(strict_types=1);

require_once __DIR__ . '/_auth-helper.php';

$config = mfp_load_config();
mfp_apply_cors($config);

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    mfp_json(405, ['error' => 'Method not allowed']);
}

$user = mfp_authenticated_user($config);

$rawBody = file_get_contents('php://input');
$payload = is_string($rawBody) && $rawBody !== '' ? json_decode($rawBody, true) : null;
if (!is_array($payload)) {
    mfp_json(400, ['error' => 'Invalid JSON request body']);
}

$action = trim((string) ($payload['action'] ?? ''));
if ($action !== 'delete_invite') {
    mfp_json(400, ['error' => 'Unsupported action']);
}

$inviteId = trim((string) ($payload['invite_id'] ?? ''));
if (!preg_match('/^[0-9a-f-]{36}$/i', $inviteId)) {
    mfp_json(400, ['error' => 'Invalid invite ID']);
}

$supabaseUrl = rtrim((string) ($config['runtime']['SUPABASE_URL'] ?? ''), '/');
$serviceKey = trim((string) ($config['private']['SUPABASE_SERVICE_ROLE_KEY'] ?? ''));
if ($supabaseUrl === '' || $serviceKey === '') {
    mfp_json(500, ['error' => 'Server admin service configuration unavailable']);
}

$adminHeaders = ['apikey: ' . $serviceKey];
if (!str_starts_with($serviceKey, 'sb_secret_')) {
    $adminHeaders[] = 'Authorization: Bearer ' . $serviceKey;
}

[$inviteStatus, $inviteRows] = mfp_curl(
    'GET',
    $supabaseUrl . '/rest/v1/invite_links?select=id,workspace_id&id=eq.' . rawurlencode($inviteId) . '&limit=1',
    $adminHeaders
);

if ($inviteStatus !== 200 || !is_array($inviteRows)) {
    mfp_json(502, ['error' => 'Failed to inspect invite link']);
}
if (count($inviteRows) === 0) {
    mfp_json(404, ['error' => 'Invite link not found']);
}

$workspaceId = trim((string) ($inviteRows[0]['workspace_id'] ?? ''));
if (!preg_match('/^[0-9a-f-]{36}$/i', $workspaceId)) {
    mfp_json(500, ['error' => 'Invite link has invalid workspace reference']);
}

mfp_rate_limit($workspaceId . ':' . $user['id'], 'invite-manage', 60);

$authorized = false;

[$memberStatus, $memberRows] = mfp_curl(
    'GET',
    $supabaseUrl . '/rest/v1/workspace_members?select=role,status&workspace_id=eq.' . rawurlencode($workspaceId) . '&user_id=eq.' . rawurlencode($user['id']) . '&limit=1',
    $adminHeaders
);
if ($memberStatus === 200 && is_array($memberRows) && count($memberRows) === 1) {
    $memberRole = strtolower(trim((string) ($memberRows[0]['role'] ?? '')));
    $memberState = strtolower(trim((string) ($memberRows[0]['status'] ?? 'active')));
    if (
        ($memberState === '' || $memberState === 'active') &&
        in_array($memberRole, ['owner', 'admin', 'editor'], true)
    ) {
        $authorized = true;
    }
}

if (!$authorized) {
    [$wsStatus, $wsRows] = mfp_curl(
        'GET',
        $supabaseUrl . '/rest/v1/workspaces?select=owner_id&id=eq.' . rawurlencode($workspaceId) . '&limit=1',
        $adminHeaders
    );
    if ($wsStatus === 200 && is_array($wsRows) && count($wsRows) === 1) {
        if (trim((string) ($wsRows[0]['owner_id'] ?? '')) === $user['id']) {
            $authorized = true;
        }
    }
}

if (!$authorized) {
    [$profileStatus, $profileRows] = mfp_curl(
        'GET',
        $supabaseUrl . '/rest/v1/profiles?select=is_super_admin&id=eq.' . rawurlencode($user['id']) . '&limit=1',
        $adminHeaders
    );
    if ($profileStatus === 200 && is_array($profileRows) && count($profileRows) === 1 && !empty($profileRows[0]['is_super_admin'])) {
        $authorized = true;
    }
}

if (!$authorized) {
    mfp_json(403, ['error' => 'Insufficient permissions to delete invite links']);
}

[$delStatus, $delRows] = mfp_curl(
    'DELETE',
    $supabaseUrl . '/rest/v1/invite_links?id=eq.' . rawurlencode($inviteId),
    array_merge($adminHeaders, [
        'Content-Type: application/json',
        'Prefer: return=representation',
    ])
);

if ($delStatus < 200 || $delStatus >= 300 || !is_array($delRows) || count($delRows) === 0) {
    mfp_json(502, ['error' => 'Failed to delete invite link']);
}

mfp_json(200, [
    'success' => true,
    'deleted_id' => $inviteId,
]);
