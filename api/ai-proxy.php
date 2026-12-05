<?php
declare(strict_types=1);
require __DIR__ . '/_auth-helper.php';
require __DIR__ . '/_ai-helper.php';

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
$supabaseBase = rtrim((string) ($runtime['SUPABASE_URL'] ?? ''), '/');

$adminHeaders = ['apikey: ' . $serviceKey];
// New Supabase `sb_secret_...` keys are opaque API keys, not JWTs. Sending
// them as Bearer tokens produces `Invalid JWT`; legacy service_role JWTs still
// require the Authorization header.
if (!str_starts_with($serviceKey, 'sb_secret_')) {
    $adminHeaders[] = 'Authorization: Bearer ' . $serviceKey;
}

/**
 * Fetch stored API key + relay keys for a provider from user_integration_secrets.
 */
$fetchProviderSecret = static function (string $provider) use ($supabaseBase, $adminHeaders, $user, $workspaceId): array {
    $query = '/rest/v1/user_integration_secrets?select=api_key,relay_keys,relay_enabled&provider=eq.'
        . rawurlencode($provider)
        . '&user_id=eq.' . rawurlencode($user['id'])
        . '&workspace_id=eq.' . rawurlencode($workspaceId)
        . '&limit=1';
    [$status, $rows] = mfp_curl('GET', $supabaseBase . $query, $adminHeaders);
    if ($status !== 200) {
        mfp_json(502, ['error' => 'AI credential store is unavailable. Verify the cPanel Supabase secret belongs to this project.']);
    }
    $secret = is_array($rows) && isset($rows[0]) && is_array($rows[0]) ? $rows[0] : [];
    $primary = isset($secret['api_key']) ? trim((string) $secret['api_key']) : '';
    $relays = [];
    if (!empty($secret['relay_enabled']) && !empty($secret['relay_keys']) && is_array($secret['relay_keys'])) {
        foreach ($secret['relay_keys'] as $rk) {
            if (is_string($rk) && strlen(trim($rk)) >= 10) {
                $relays[] = trim($rk);
            }
        }
    }
    return ['primary' => $primary, 'relays' => $relays];
};

// Handle server-side secret storage for supported providers (DeepSeek)
if ($requestedOperation === 'saveSecret') {
    $provider = strtolower(trim((string) ($request['provider'] ?? '')));
    $newKey = trim((string) ($request['api_key'] ?? ''));
    if ($provider !== 'deepseek') {
        mfp_json(400, ['error' => 'Unsupported provider for secret storage']);
    }
    if (strlen($newKey) < 10) {
        mfp_json(400, ['error' => 'API key is invalid or too short']);
    }
    $upsertHeaders = array_merge($adminHeaders, [
        'Content-Type: application/json',
        'Prefer: resolution=merge-duplicates,return=minimal',
    ]);
    $upsertBody = json_encode([[
        'workspace_id' => $workspaceId,
        'user_id' => $user['id'],
        'provider' => $provider,
        'api_key' => $newKey,
        'relay_keys' => [],
        'relay_enabled' => false,
    ]]);
    [$upStatus] = mfp_curl(
        'POST',
        $supabaseBase . '/rest/v1/user_integration_secrets?on_conflict=workspace_id,user_id,provider',
        $upsertHeaders,
        $upsertBody
    );
    if ($upStatus < 200 || $upStatus >= 300) {
        mfp_json(502, ['error' => 'Failed to save provider credential']);
    }
    mfp_json(200, ['saved' => true, 'provider' => $provider]);
}

if ($requestedOperation === 'clearSecret') {
    $provider = strtolower(trim((string) ($request['provider'] ?? '')));
    if ($provider !== 'deepseek') {
        mfp_json(400, ['error' => 'Unsupported provider']);
    }
    $delUrl = $supabaseBase . '/rest/v1/user_integration_secrets?provider=eq.'
        . rawurlencode($provider)
        . '&user_id=eq.' . rawurlencode($user['id'])
        . '&workspace_id=eq.' . rawurlencode($workspaceId);
    [$delStatus] = mfp_curl('DELETE', $delUrl, $adminHeaders);
    if ($delStatus < 200 || $delStatus >= 300) {
        mfp_json(502, ['error' => 'Failed to remove provider credential']);
    }
    mfp_json(200, ['cleared' => true, 'provider' => $provider]);
}

$geminiSecret = $fetchProviderSecret('gemini');
$geminiKey = $geminiSecret['primary'];
if ($geminiKey === '' && !empty($geminiSecret['relays'])) {
    $geminiKey = $geminiSecret['relays'][0];
}

// Backward-compatible read for installations that have not yet migrated the
// Gemini key out of user_preferences. The value remains server-side.
if ($geminiKey === '') {
    $legacyQuery = '/rest/v1/user_preferences?select=preferences&user_id=eq.' . rawurlencode($user['id'])
        . '&workspace_id=eq.' . rawurlencode($workspaceId) . '&limit=1';
    [$legacyStatus, $legacyRows] = mfp_curl('GET', $supabaseBase . $legacyQuery, $adminHeaders);
    $legacyPreferences = $legacyStatus === 200 && is_array($legacyRows) && isset($legacyRows[0]['preferences']) && is_array($legacyRows[0]['preferences'])
        ? $legacyRows[0]['preferences']
        : [];
    $legacyKey = $legacyPreferences['gemini_api_key'] ?? '';
    if (is_string($legacyKey) && strlen(trim($legacyKey)) >= 10) $geminiKey = trim($legacyKey);
}

$deepseekSecret = $fetchProviderSecret('deepseek');
$deepseekKey = $deepseekSecret['primary'];

if ($requestedOperation === 'health') {
    $anyConfigured = ($geminiKey !== '' || $deepseekKey !== '');
    mfp_json(200, [
        'configured' => $anyConfigured,
        'gemini_configured' => $geminiKey !== '',
        'deepseek_configured' => $deepseekKey !== '',
        'message' => $anyConfigured ? null : 'Gemini key is not stored for the active user and workspace',
    ]);
}

$model = (string) ($request['model'] ?? '');
$operation = $requestedOperation;
$payload = $request['payload'] ?? null;
if (!mfp_ai_is_allowed_model($model) || !in_array($operation, ['generateContent', 'predict'], true) || !is_array($payload)) {
    mfp_json(400, ['error' => 'Invalid request or unsupported model']);
}

// ── Route DeepSeek Models via unified web-tool-enabled runner ──
$geminiSearchKeys = [];
if ($geminiKey !== '') $geminiSearchKeys[] = $geminiKey;
foreach ($geminiSecret['relays'] as $rk) {
    if ($rk !== $geminiKey) $geminiSearchKeys[] = $rk;
}

if (str_starts_with(strtolower($model), 'deepseek-')) {
    if ($deepseekKey === '') {
        mfp_json(422, ['error' => 'DeepSeek API key is not stored for the active user and workspace. Connect it in Settings > Integrations.']);
    }
    $res = mfp_ai_call_single_model($model, $payload, [
        'gemini_keys' => $geminiSearchKeys,
        'deepseek_key' => $deepseekKey,
    ]);
    if (!empty($res['ok'])) {
        mfp_json(200, [
            'candidates' => [[
                'content' => [
                    'role' => 'model',
                    'parts' => [['text' => (string) $res['text']]],
                ],
                'finishReason' => 'STOP',
            ]],
            'provider' => 'deepseek',
            'model' => (string) ($res['model'] ?? $model),
            'web_sources' => $res['sources'] ?? [],
            'used_skills' => $res['used_skills'] ?? [],
            'usage' => $res['usage'] ?? null,
        ]);
    }
    mfp_json((int) ($res['status'] ?: 502), ['error' => ['message' => (string) ($res['error'] ?? 'DeepSeek API request failed')]]);
}

// ── Route Google Gemini & Gemma Models ──
if ($geminiKey === '') {
    mfp_json(422, ['error' => 'Gemini key is not stored for the active user and workspace. Reconnect it in Settings > Integrations.']);
}

$candidateKeys = [$geminiKey];
foreach ($geminiSecret['relays'] as $rk) {
    if ($rk !== $geminiKey) $candidateKeys[] = $rk;
}

if ($operation === 'generateContent') {
    $res = mfp_ai_call_single_model($model, $payload, [
        'gemini_keys' => $candidateKeys,
        'deepseek_key' => '',
    ]);
    if (!empty($res['ok'])) {
        mfp_json(200, [
            'candidates' => [[
                'content' => [
                    'role' => 'model',
                    'parts' => [['text' => (string) $res['text']]],
                ],
                'finishReason' => 'STOP',
            ]],
            'provider' => 'gemini',
            'model' => (string) ($res['model'] ?? $model),
            'web_sources' => $res['sources'] ?? [],
            'used_skills' => $res['used_skills'] ?? [],
            'usage' => $res['usage'] ?? null,
        ]);
    }
    mfp_json((int) ($res['status'] ?: 502), ['error' => ['message' => (string) ($res['error'] ?? 'AI request failed')]]);
}

// Legacy predict (Imagen) pass-through
unset($payload['enableWebSearch']);
$upstreamStatus = 502;
$upstream = null;
foreach ($candidateKeys as $tryKey) {
    $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':' . $operation . '?key=' . rawurlencode($tryKey);
    [$upstreamStatus, $upstream] = mfp_curl('POST', $url, ['Content-Type: application/json'], json_encode($payload), 90);
    if ($upstreamStatus >= 200 && $upstreamStatus < 300) {
        break;
    }
    if (!in_array($upstreamStatus, [429, 500, 503], true)) {
        break;
    }
}

http_response_code($upstreamStatus ?: 502);
header('Content-Type: application/json');
echo json_encode(is_array($upstream) ? $upstream : ['error' => ['message' => 'AI request failed']]);
