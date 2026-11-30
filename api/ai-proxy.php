<?php
declare(strict_types=1);
require __DIR__ . '/_auth-helper.php';

$config = mfp_load_config();
mfp_apply_cors($config);
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit();
if ($_SERVER['REQUEST_METHOD'] !== 'POST') mfp_json(405, ['error' => 'Method not allowed']);
$request = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($request)) mfp_json(400, ['error' => 'Invalid request']);

$user = mfp_authenticated_user($config);
$workspaceId = (string) ($request['workspace_id'] ?? '');
mfp_require_workspace_member($config, $user, $workspaceId);
mfp_rate_limit($workspaceId . ':' . $user['id'], 'ai', 20);

$serviceKey = (string) ($config['private']['SUPABASE_SERVICE_ROLE_KEY'] ?? '');
if ($serviceKey === '') mfp_json(503, ['error' => 'AI server credential is missing in config/storage-config.php']);
$requestedOperation = (string) ($request['operation'] ?? 'generateContent');
$runtime = $config['runtime'];
$adminHeaders = ['apikey: ' . $serviceKey];
// New Supabase `sb_secret_...` keys are opaque API keys, not JWTs. Sending
// them as Bearer tokens produces `Invalid JWT`; legacy service_role JWTs still
// require the Authorization header.
if (!str_starts_with($serviceKey, 'sb_secret_')) {
    $adminHeaders[] = 'Authorization: Bearer ' . $serviceKey;
}
$query = '/rest/v1/user_integration_secrets?select=api_key,relay_keys,relay_enabled&provider=eq.gemini&user_id=eq.' . rawurlencode($user['id'])
    . '&workspace_id=eq.' . rawurlencode($workspaceId) . '&limit=1';
[$status, $rows] = mfp_curl('GET', rtrim($runtime['SUPABASE_URL'], '/') . $query, $adminHeaders);
if ($status !== 200) {
    mfp_json(502, ['error' => 'AI credential store is unavailable. Verify the cPanel Supabase secret belongs to this project.']);
}
$secret = is_array($rows) && isset($rows[0]) && is_array($rows[0]) ? $rows[0] : [];
$apiKey = isset($secret['api_key']) ? (string) $secret['api_key'] : '';
if ($apiKey === '' && !empty($secret['relay_enabled']) && !empty($secret['relay_keys']) && is_array($secret['relay_keys'])) {
    foreach ($secret['relay_keys'] as $relayKey) {
        if (is_string($relayKey) && strlen(trim($relayKey)) >= 10) {
            $apiKey = trim($relayKey);
            break;
        }
    }
}

// Backward-compatible read for installations that have not yet migrated the
// Gemini key out of user_preferences. The value remains server-side.
if ($apiKey === '') {
    $legacyQuery = '/rest/v1/user_preferences?select=preferences&user_id=eq.' . rawurlencode($user['id'])
        . '&workspace_id=eq.' . rawurlencode($workspaceId) . '&limit=1';
    [$legacyStatus, $legacyRows] = mfp_curl('GET', rtrim($runtime['SUPABASE_URL'], '/') . $legacyQuery, $adminHeaders);
    $legacyPreferences = $legacyStatus === 200 && is_array($legacyRows) && isset($legacyRows[0]['preferences']) && is_array($legacyRows[0]['preferences'])
        ? $legacyRows[0]['preferences']
        : [];
    $legacyKey = $legacyPreferences['gemini_api_key'] ?? '';
    if (is_string($legacyKey) && strlen(trim($legacyKey)) >= 10) $apiKey = trim($legacyKey);
}

if ($requestedOperation === 'health') {
    mfp_json(200, [
        'configured' => $apiKey !== '',
        'message' => $apiKey !== '' ? null : 'Gemini key is not stored for the active user and workspace',
    ]);
}
if ($apiKey === '') mfp_json(422, ['error' => 'Gemini key is not stored for the active user and workspace. Reconnect it in Settings > Integrations.']);

$model = (string) ($request['model'] ?? '');
$operation = $requestedOperation;
$payload = $request['payload'] ?? null;
if (!preg_match('/^[a-zA-Z0-9._-]+$/', $model) || !in_array($operation, ['generateContent', 'predict'], true) || !is_array($payload)) {
    mfp_json(400, ['error' => 'Invalid request']);
}
$url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':' . $operation . '?key=' . rawurlencode($apiKey);
[$upstreamStatus, $upstream] = mfp_curl('POST', $url, ['Content-Type: application/json'], json_encode($payload), 90);
http_response_code($upstreamStatus ?: 502);
header('Content-Type: application/json');
echo json_encode(is_array($upstream) ? $upstream : ['error' => ['message' => 'AI request failed']]);
