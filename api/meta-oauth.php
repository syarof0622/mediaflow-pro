<?php
declare(strict_types=1);

require __DIR__ . '/_auth-helper.php';
require __DIR__ . '/_ai-helper.php';
require __DIR__ . '/_social-sync-engine.php';

$config = mfp_load_config();
$storeDir = mfp_social_store_dir();

$renderPopupResponse = static function (array $payload): void {
    header('Content-Type: text/html; charset=UTF-8');
    header('Cache-Control: no-store');
    $json = json_encode($payload, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_SLASHES);
    $ok = !empty($payload['ok']);
    $msg = htmlspecialchars((string) ($ok ? ($payload['message'] ?? 'Instagram berhasil dihubungkan!') : ($payload['error'] ?? 'OAuth gagal.')), ENT_QUOTES, 'UTF-8');
    echo <<<HTML
<!doctype html>
<html lang="id">
<head><meta charset="utf-8"><title>Instagram Connection</title></head>
<body style="font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8f9fb;color:#14151a;">
  <div style="background:#fff;border:1px solid #eaecef;border-radius:14px;padding:24px;max-width:380px;text-align:center;">
    <h2 style="margin:0 0 8px;font-size:16px;">{$msg}</h2>
    <p style="margin:0;font-size:12px;color:#666d7c;">Jendela ini akan tertutup otomatis...</p>
  </div>
  <script>
    try {
      if (window.opener) {
        window.opener.postMessage({$json}, window.location.origin);
      }
    } catch (e) {}
    setTimeout(function () { window.close(); }, 1100);
  </script>
</body>
</html>
HTML;
    exit;
};

// ── GET: Meta OAuth Callback ────────────────────────────────────────────────
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET' && ($_GET['action'] ?? '') === 'callback') {
    $state = trim((string) ($_GET['state'] ?? ''));
    if (!preg_match('/^[a-f0-9]{48}$/', $state)) {
        $renderPopupResponse(['type' => 'MFP_META_OAUTH_RESULT', 'ok' => false, 'error' => 'Invalid OAuth state.']);
    }

    $stateFile = $storeDir . '/oauth_state_' . $state . '.json';
    $stateData = mfp_social_read_json($stateFile, []);
    @unlink($stateFile); // Single-use CSRF state

    if (empty($stateData['workspace_id']) || (int) ($stateData['expires_at'] ?? 0) < time()) {
        $renderPopupResponse(['type' => 'MFP_META_OAUTH_RESULT', 'ok' => false, 'error' => 'Sesi OAuth sudah kedaluwarsa, silakan coba lagi.']);
    }

    if (!empty($_GET['error'])) {
        $errDesc = (string) ($_GET['error_description'] ?? $_GET['error_reason'] ?? $_GET['error']);
        $renderPopupResponse(['type' => 'MFP_META_OAUTH_RESULT', 'ok' => false, 'error' => $errDesc]);
    }

    $code = trim((string) ($_GET['code'] ?? ''));
    if ($code === '') {
        $renderPopupResponse(['type' => 'MFP_META_OAUTH_RESULT', 'ok' => false, 'error' => 'Kode otorisasi Meta tidak ditemukan.']);
    }

    $appId = trim((string) ($config['private']['META_APP_ID'] ?? ''));
    $appSecret = trim((string) ($config['private']['META_APP_SECRET'] ?? ''));
    if ($appId === '' || $appSecret === '') {
        $renderPopupResponse(['type' => 'MFP_META_OAUTH_RESULT', 'ok' => false, 'error' => 'META_APP_ID / META_APP_SECRET belum terkonfigurasi.']);
    }

    $host = (string) ($_SERVER['HTTP_HOST'] ?? 'media.jtrends.web.id');
    $redirectUri = 'https://' . $host . '/api/meta-oauth.php?action=callback';

    // 1. Exchange code -> short-lived user token
    $tokenUrl = 'https://graph.facebook.com/v21.0/oauth/access_token?' . http_build_query([
        'client_id' => $appId,
        'client_secret' => $appSecret,
        'redirect_uri' => $redirectUri,
        'code' => $code,
    ]);
    [$tSt, $tRes] = mfp_curl('GET', $tokenUrl, []);
    $shortToken = trim((string) ($tRes['access_token'] ?? ''));
    if ($tSt !== 200 || $shortToken === '') {
        $err = $tRes['error']['message'] ?? 'Gagal menukar kode OAuth dengan token Meta.';
        $renderPopupResponse(['type' => 'MFP_META_OAUTH_RESULT', 'ok' => false, 'error' => (string) $err]);
    }

    // 2. Upgrade to ~60-day Long-Lived User Token
    $llUrl = 'https://graph.facebook.com/v21.0/oauth/access_token?' . http_build_query([
        'grant_type' => 'fb_exchange_token',
        'client_id' => $appId,
        'client_secret' => $appSecret,
        'fb_exchange_token' => $shortToken,
    ]);
    [$llSt, $llRes] = mfp_curl('GET', $llUrl, []);
    $longToken = ($llSt === 200 && !empty($llRes['access_token'])) ? trim((string) $llRes['access_token']) : $shortToken;

    // 3. Find connected Facebook Page -> Instagram Business Account
    $pagesUrl = 'https://graph.facebook.com/v21.0/me/accounts?' . http_build_query([
        'fields' => 'id,name,access_token,instagram_business_account{id,username,name,followers_count}',
        'access_token' => $longToken,
    ]);
    [$pSt, $pRes] = mfp_curl('GET', $pagesUrl, []);
    $pages = ($pSt === 200 && is_array($pRes['data'] ?? null)) ? $pRes['data'] : [];

    $chosenIg = null;
    $chosenToken = $longToken;
    foreach ($pages as $page) {
        $ig = $page['instagram_business_account'] ?? null;
        if (is_array($ig) && !empty($ig['id'])) {
            $chosenIg = $ig;
            if (!empty($page['access_token'])) {
                $chosenToken = trim((string) $page['access_token']);
            }
            break;
        }
    }

    if ($chosenIg === null) {
        $renderPopupResponse([
            'type' => 'MFP_META_OAUTH_RESULT',
            'ok' => false,
            'error' => 'Tidak ditemukan akun Instagram Business yang terhubung ke Facebook Page Anda.',
        ]);
    }

    $workspaceId = strtolower((string) $stateData['workspace_id']);
    $userId = (string) ($stateData['user_id'] ?? '');
    $secretsFile = $storeDir . '/secrets_' . $workspaceId . '.json';
    $snapshotFile = $storeDir . '/data_' . $workspaceId . '.json';

    $allSecrets = mfp_social_read_json($secretsFile, []);
    $existingIgSec = is_array($allSecrets['instagram'] ?? null) ? $allSecrets['instagram'] : [];
    $existingIgSec['access_token'] = $chosenToken;
    $allSecrets['instagram'] = $existingIgSec;
    mfp_social_write_json($secretsFile, $allSecrets);

    $igUserId = (string) $chosenIg['id'];
    $username = (string) ($chosenIg['username'] ?? 'instagram');
    $displayName = (string) ($chosenIg['name'] ?? ('@' . $username));
    $followers = (int) ($chosenIg['followers_count'] ?? 0);

    $serviceKey = (string) ($config['private']['SUPABASE_SERVICE_ROLE_KEY'] ?? '');
    $supabaseBase = rtrim((string) ($config['runtime']['SUPABASE_URL'] ?? ''), '/');
    $hasAdminDb = ($serviceKey !== '' && $supabaseBase !== '');
    $adminHeaders = $hasAdminDb ? mfp_ai_admin_headers($serviceKey) : [];
    $jsonAdminHeaders = $hasAdminDb ? array_merge($adminHeaders, ['Content-Type: application/json']) : [];
    $dbReady = false;
    if ($hasAdminDb) {
        [$chkSt] = mfp_curl('GET', $supabaseBase . '/rest/v1/social_connections?select=id&limit=1', $adminHeaders, null, 6);
        $dbReady = ($chkSt === 200);
    }

    $conn = [
        'platform' => 'instagram',
        'display_name' => $displayName,
        'handle' => '@' . ltrim($username, '@'),
        'status' => 'connected',
        'followers_count' => $followers,
        'config' => ['ig_user_id' => $igUserId, 'mode' => 'oauth'],
        'last_synced_at' => gmdate('c'),
        'last_error' => null,
        'created_by' => $userId !== '' ? $userId : null,
    ];

    try {
        mfp_social_persist_bundle([
            'db_ready' => $dbReady,
            'supabase_base' => $supabaseBase,
            'json_admin_headers' => $jsonAdminHeaders,
            'workspace_id' => $workspaceId,
            'snapshot_file' => $snapshotFile,
            'connection' => $conn,
            'metrics' => [],
            'mentions' => [],
            'log_entry' => [
                'platform' => 'instagram',
                'status' => 'success',
                'summary' => "Connected Instagram @{$username} via Meta OAuth",
                'items_synced' => 0,
                'created_by' => $userId !== '' ? $userId : null,
            ],
            'delta_only' => true,
            'push_conn_to_db' => true,
            'push_log_to_db' => true,
        ]);
    } catch (Throwable $e) {
        $renderPopupResponse(['type' => 'MFP_META_OAUTH_RESULT', 'ok' => false, 'error' => $e->getMessage()]);
    }

    $renderPopupResponse([
        'type' => 'MFP_META_OAUTH_RESULT',
        'ok' => true,
        'message' => '@' . ltrim($username, '@') . ' berhasil terhubung!',
        'connection' => $conn,
    ]);
}

// ── POST: Start OAuth Popup URL ─────────────────────────────────────────────
mfp_apply_cors($config);
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit();
if ($_SERVER['REQUEST_METHOD'] !== 'POST') mfp_json(405, ['error' => 'Method not allowed']);

$request = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($request)) mfp_json(400, ['error' => 'Invalid JSON request']);

$user = mfp_authenticated_user($config);
$workspaceId = trim((string) ($request['workspace_id'] ?? ''));
if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i', $workspaceId)) {
    mfp_json(400, ['error' => 'Invalid workspace_id']);
}
mfp_require_workspace_member($config, $user, $workspaceId);
mfp_rate_limit($workspaceId . ':' . $user['id'], 'meta-oauth', 20);

$serviceKey = (string) ($config['private']['SUPABASE_SERVICE_ROLE_KEY'] ?? '');
$supabaseBase = rtrim((string) ($config['runtime']['SUPABASE_URL'] ?? ''), '/');
$anonKey = (string) ($config['runtime']['SUPABASE_ANON_KEY'] ?? '');
$roleHeaders = ($serviceKey !== '' && $supabaseBase !== '')
    ? mfp_ai_admin_headers($serviceKey)
    : (($supabaseBase !== '' && $anonKey !== '') ? ['apikey: ' . $anonKey, 'Authorization: Bearer ' . $user['token'], 'Accept: application/json'] : []);

$canEdit = false;
if ($supabaseBase !== '' && $roleHeaders !== []) {
    $wsEsc = rawurlencode($workspaceId);
    $uidEsc = rawurlencode($user['id']);
    $batch = mfp_curl_multi([
        'wm' => ['url' => $supabaseBase . '/rest/v1/workspace_members?select=role&workspace_id=eq.' . $wsEsc . '&user_id=eq.' . $uidEsc . '&status=eq.active&limit=1', 'headers' => $roleHeaders, 'timeout' => 8],
        'ws' => ['url' => $supabaseBase . '/rest/v1/workspaces?select=owner_id&id=eq.' . $wsEsc . '&limit=1', 'headers' => $roleHeaders, 'timeout' => 8],
        'prof' => ['url' => $supabaseBase . '/rest/v1/profiles?select=is_super_admin&id=eq.' . $uidEsc . '&limit=1', 'headers' => $roleHeaders, 'timeout' => 8],
    ]);
    $wmRole = strtolower(trim((string) ($batch['wm'][1][0]['role'] ?? '')));
    if (in_array($wmRole, ['owner', 'admin', 'editor'], true)
        || (($batch['ws'][1][0]['owner_id'] ?? '') === $user['id'])
        || !empty($batch['prof'][1][0]['is_super_admin'])) {
        $canEdit = true;
    }
}
if (!$canEdit) {
    mfp_json(403, ['error' => 'Only workspace owners, admins, or editors can connect Instagram OAuth']);
}

$appId = trim((string) ($config['private']['META_APP_ID'] ?? ''));
$appSecret = trim((string) ($config['private']['META_APP_SECRET'] ?? ''));
if ($appId === '' || $appSecret === '') {
    mfp_json(503, ['error' => 'Meta App (META_APP_ID & META_APP_SECRET) belum diisi di config/storage-config.php server.']);
}

$state = bin2hex(random_bytes(24));
mfp_social_write_json($storeDir . '/oauth_state_' . $state . '.json', [
    'workspace_id' => strtolower($workspaceId),
    'user_id' => $user['id'],
    'expires_at' => time() + 600,
]);

$host = (string) ($_SERVER['HTTP_HOST'] ?? 'media.jtrends.web.id');
$redirectUri = 'https://' . $host . '/api/meta-oauth.php?action=callback';
$authUrl = 'https://www.facebook.com/v21.0/dialog/oauth?' . http_build_query([
    'client_id' => $appId,
    'redirect_uri' => $redirectUri,
    'state' => $state,
    'scope' => 'instagram_basic,instagram_manage_insights,pages_show_list,business_management',
    'response_type' => 'code',
]);

mfp_json(200, ['success' => true, 'auth_url' => $authUrl]);
