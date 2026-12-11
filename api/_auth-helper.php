<?php
declare(strict_types=1);

/** Shared authentication and Supabase REST helpers for public PHP endpoints. */

function mfp_json(int $status, array $payload): void {
    http_response_code($status);
    header('Content-Type: application/json');
    echo json_encode($payload);
    exit;
}

function mfp_load_config(): array {
    static $config = null;
    if ($config !== null) return $config;

    $runtimePath = dirname(__DIR__) . '/config/runtime-config.json';
    $runtime = is_file($runtimePath) ? json_decode((string) file_get_contents($runtimePath), true) : null;
    if (!is_array($runtime) || empty($runtime['SUPABASE_URL']) || empty($runtime['SUPABASE_ANON_KEY'])) {
        mfp_json(500, ['error' => 'Server configuration unavailable']);
    }

    define('MFP_INTERNAL', true);
    $privatePath = dirname(__DIR__) . '/config/storage-config.php';
    $private = is_file($privatePath) ? require $privatePath : [];
    if (!is_array($private)) $private = [];

    $config = ['runtime' => $runtime, 'private' => $private];
    return $config;
}

function mfp_apply_cors(array $config): void {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $allowed = array_filter(array_map('trim', explode(',', (string) ($config['private']['APP_ALLOWED_ORIGINS'] ?? ''))));
    // Same-origin requests do not need CORS headers. Cross-origin access is opt-in only.
    if ($origin !== '' && in_array($origin, $allowed, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization');
    }
}

function mfp_curl(string $method, string $url, array $headers, ?string $body = null, int $timeoutSeconds = 15): array {
    if (!function_exists('curl_init')) mfp_json(500, ['error' => 'Server HTTP client unavailable']);
    $handle = curl_init($url);
    curl_setopt_array($handle, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => $timeoutSeconds,
        CURLOPT_CONNECTTIMEOUT => 5,
    ]);
    if ($body !== null) curl_setopt($handle, CURLOPT_POSTFIELDS, $body);
    $response = curl_exec($handle);
    $status = (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
    curl_close($handle);
    return [$status, json_decode(is_string($response) ? $response : '', true)];
}

function mfp_curl_multi(array $requests): array {
    if (!function_exists('curl_multi_init')) mfp_json(500, ['error' => 'Server HTTP client unavailable']);
    $mh = curl_multi_init();
    $handles = [];
    foreach ($requests as $key => $req) {
        $ch = curl_init($req['url']);
        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST => $req['method'] ?? 'GET',
            CURLOPT_HTTPHEADER => $req['headers'] ?? [],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $req['timeout'] ?? 15,
            CURLOPT_CONNECTTIMEOUT => 5,
        ]);
        if (isset($req['body']) && $req['body'] !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, $req['body']);
        }
        curl_multi_add_handle($mh, $ch);
        $handles[$key] = $ch;
    }
    
    $running = null;
    do {
        $status = curl_multi_exec($mh, $running);
        if ($running) {
            curl_multi_select($mh, 1);
        }
    } while ($running > 0 && $status === CURLM_OK);
    
    $results = [];
    foreach ($handles as $key => $ch) {
        $response = curl_multi_getcontent($ch);
        $statusCode = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_multi_remove_handle($mh, $ch);
        curl_close($ch);
        $results[$key] = [$statusCode, json_decode(is_string($response) ? $response : '', true)];
    }
    curl_multi_close($mh);
    return $results;
}

function mfp_bearer_token(): string {
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (!preg_match('/^Bearer\s+(.+)$/i', $header, $matches)) mfp_json(401, ['error' => 'Unauthorized']);
    return trim($matches[1]);
}

function mfp_jwt_expiry(string $token): int {
    $parts = explode('.', $token);
    if (count($parts) !== 3) return time() + 45;
    $b64 = strtr($parts[1], '-_', '+/');
    $pad = strlen($b64) % 4;
    if ($pad > 0) $b64 .= str_repeat('=', 4 - $pad);
    $decoded = json_decode((string) base64_decode($b64, true), true);
    $exp = is_array($decoded) ? (int) ($decoded['exp'] ?? 0) : 0;
    return $exp > 0 ? $exp : (time() + 45);
}

function mfp_auth_cache_dir(): string {
    return mfp_ensure_cache_dir('auth-session');
}

function mfp_auth_cache_get(string $key): ?array {
    $path = mfp_auth_cache_dir() . '/' . hash('sha256', $key) . '.json';
    if (!is_file($path)) return null;
    $raw = @file_get_contents($path);
    if (!is_string($raw) || $raw === '') return null;
    $data = json_decode($raw, true);
    if (!is_array($data) || (int) ($data['expires_at'] ?? 0) <= time()) {
        @unlink($path);
        return null;
    }
    return is_array($data['payload'] ?? null) ? $data['payload'] : null;
}

function mfp_auth_cache_set(string $key, array $payload, int $ttlSeconds, ?int $hardExpiry = null): void {
    $exp = time() + max(1, $ttlSeconds);
    if ($hardExpiry !== null) {
        $exp = min($exp, $hardExpiry);
    }
    if ($exp <= time()) return;
    $path = mfp_auth_cache_dir() . '/' . hash('sha256', $key) . '.json';
    @file_put_contents($path, json_encode(['expires_at' => $exp, 'payload' => $payload]), LOCK_EX);
}

function mfp_authenticated_user(array $config): array {
    $token = mfp_bearer_token();
    $runtime = $config['runtime'];
    $cacheKey = 'auth:' . ($runtime['SUPABASE_URL'] ?? '') . ':' . $token;
    $cached = mfp_auth_cache_get($cacheKey);
    if ($cached && !empty($cached['id'])) {
        return ['id' => (string) $cached['id'], 'token' => $token];
    }

    [$status, $user] = mfp_curl('GET', rtrim($runtime['SUPABASE_URL'], '/') . '/auth/v1/user', [
        'apikey: ' . $runtime['SUPABASE_ANON_KEY'],
        'Authorization: Bearer ' . $token,
    ]);
    if ($status !== 200 || !is_array($user) || empty($user['id'])) mfp_json(401, ['error' => 'Unauthorized']);

    mfp_auth_cache_set($cacheKey, ['id' => $user['id']], 45, mfp_jwt_expiry($token));
    return ['id' => $user['id'], 'token' => $token];
}

/**
 * Verify active workspace membership (and license) and return the member's
 * role in lowercase (owner, admin, member, guest, ...).
 */
function mfp_require_workspace_member(array $config, array $user, string $workspaceId, bool $requireLicense = true): string {
    if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i', $workspaceId)) {
        mfp_json(400, ['error' => 'Invalid request']);
    }
    $runtime = $config['runtime'];
    $memberCacheKey = 'member:' . ($runtime['SUPABASE_URL'] ?? '') . ':' . $workspaceId . ':' . $user['id'] . ':' . ($requireLicense ? '1' : '0');
    $cachedMember = mfp_auth_cache_get($memberCacheKey);
    if ($cachedMember !== null && isset($cachedMember['role'])) {
        return (string) $cachedMember['role'];
    }

    $query = '/rest/v1/workspace_members?select=workspace_id,role,workspaces!inner(license_status)'
        . '&workspace_id=eq.' . rawurlencode($workspaceId)
        . '&user_id=eq.' . rawurlencode($user['id']) . '&status=eq.active&limit=1';
    [$status, $rows] = mfp_curl('GET', rtrim($runtime['SUPABASE_URL'], '/') . $query, [
        'apikey: ' . $runtime['SUPABASE_ANON_KEY'],
        'Authorization: Bearer ' . $user['token'],
    ]);
    if ($status !== 200 || !is_array($rows) || count($rows) !== 1) mfp_json(403, ['error' => 'Forbidden']);
    $license = $rows[0]['workspaces']['license_status'] ?? null;
    if ($requireLicense && $license !== 'valid') {
        // Match the frontend's installation-wide license fallback. This avoids
        // allowing the UI while rejecting upload/delete/AI for an invited or
        // newly selected workspace in the same licensed installation.
        [$globalStatus, $globalLicense] = mfp_curl(
            'POST',
            rtrim($runtime['SUPABASE_URL'], '/') . '/rest/v1/rpc/get_global_license_status',
            [
                'apikey: ' . $runtime['SUPABASE_ANON_KEY'],
                'Authorization: Bearer ' . $user['token'],
                'Content-Type: application/json',
            ],
            '{}'
        );
        if ($globalStatus !== 200 || !is_array($globalLicense) || empty($globalLicense['valid'])) {
            mfp_json(403, ['error' => 'License required']);
        }
    }

    $role = strtolower(trim((string) ($rows[0]['role'] ?? '')));
    mfp_auth_cache_set($memberCacheKey, ['ok' => true, 'role' => $role], 45);
    return $role;
}

/** Reject guests (read-only collaborators) from destructive or sharing actions. */
function mfp_require_non_guest_role(string $role): void {
    if ($role === '' || $role === 'guest') {
        mfp_json(403, ['error' => 'Insufficient permissions']);
    }
}

/**
 * Canonical public HTTPS origin of this installation (no trailing slash).
 * Order: APP_BASE_URL (storage-config.php), VERIFIED_DOMAIN or an absolute
 * CPANEL_UPLOAD_URL (runtime-config.json), the request host, then the
 * original production origin so existing deployments keep working.
 */
function mfp_public_origin(?array $config = null): string {
    $config = $config ?? mfp_load_config();
    $candidates = [
        (string) ($config['private']['APP_BASE_URL'] ?? ''),
        (string) ($config['runtime']['VERIFIED_DOMAIN'] ?? ''),
        (string) ($config['runtime']['CPANEL_UPLOAD_URL'] ?? ''),
        (string) ($_SERVER['HTTP_HOST'] ?? ''),
    ];
    foreach ($candidates as $candidate) {
        $candidate = trim($candidate);
        if ($candidate === '') continue;
        if (!preg_match('#^https?://#i', $candidate)) {
            // Bare host names only; relative paths such as /api/upload.php are skipped.
            if (str_starts_with($candidate, '/')) continue;
            $candidate = 'https://' . $candidate;
        }
        $host = parse_url($candidate, PHP_URL_HOST);
        $port = parse_url($candidate, PHP_URL_PORT);
        if (!is_string($host) || !preg_match('/^[a-z0-9.-]+$/i', $host)) continue;
        if (in_array(strtolower($host), ['your-domain.com', 'management.example.com'], true)) continue;
        return 'https://' . strtolower($host) . ($port ? ':' . (int) $port : '');
    }
    return 'https://media.jtrends.web.id';
}

/**
 * Create a directory under cache/ and make sure the cache root denies web
 * access even when the deploy scripts did not create its .htaccess.
 */
function mfp_ensure_cache_dir(string $subdir = ''): string {
    $root = dirname(__DIR__) . '/cache';
    if (!is_dir($root)) @mkdir($root, 0750, true);
    $htaccess = $root . '/.htaccess';
    if (is_dir($root) && !is_file($htaccess)) {
        @file_put_contents($htaccess, "Require all denied\n<IfModule !mod_authz_core.c>\n  Deny from all\n</IfModule>\n", LOCK_EX);
    }
    $dir = $subdir === '' ? $root : $root . '/' . trim($subdir, '/');
    if (!is_dir($dir)) @mkdir($dir, 0750, true);
    return $dir;
}

function mfp_workspace_path(string $workspaceId, string $path): string {
    $path = trim(str_replace('\\', '/', $path), '/');
    $prefix = 'workspaces/' . $workspaceId . '/';
    if (!str_starts_with($path, $prefix) || str_contains($path, '..') || !preg_match('#^[A-Za-z0-9_./-]+$#', $path)) {
        mfp_json(403, ['error' => 'Forbidden']);
    }
    return $path;
}

function mfp_entity_belongs_to_workspace(array $config, array $user, string $table, string $entityId, string $workspaceId): bool {
    if (!in_array($table, ['content_tasks', 'campaigns', 'chat_channels'], true)) return false;
    if (!preg_match('/^[0-9a-f-]{36}$/i', $entityId)) return false;
    $runtime = $config['runtime'];
    $query = '/rest/v1/' . $table . '?select=id'
        . '&id=eq.' . rawurlencode($entityId)
        . '&workspace_id=eq.' . rawurlencode($workspaceId)
        . '&limit=1';
    [$status, $rows] = mfp_curl('GET', rtrim($runtime['SUPABASE_URL'], '/') . $query, [
        'apikey: ' . $runtime['SUPABASE_ANON_KEY'],
        'Authorization: Bearer ' . $user['token'],
    ]);
    return $status === 200 && is_array($rows) && count($rows) === 1;
}

/**
 * Accept the canonical workspace-scoped path and a small set of historical
 * layouts. Legacy entity paths are allowed only after checking that the entity
 * belongs to the authenticated workspace; no migration or deletion is implicit.
 */
function mfp_authorized_storage_path(array $config, array $user, string $workspaceId, string $path): string {
    $path = trim(str_replace('\\', '/', $path), '/');
    if (str_starts_with($path, 'workspaces/' . $workspaceId . '/')) {
        return mfp_workspace_path($workspaceId, $path);
    }
    if (str_contains($path, '..') || !preg_match('#^[A-Za-z0-9_./-]+$#', $path)) mfp_json(403, ['error' => 'Forbidden']);

    $legacyEntityTables = [
        'tasks' => 'content_tasks',
        'campaigns' => 'campaigns',
        'chat' => 'chat_channels',
    ];
    foreach ($legacyEntityTables as $prefix => $table) {
        if (preg_match('#^' . $prefix . '/([0-9a-f-]{36})/(?:[0-9a-f-]{36}/)?[^/]+$#i', $path, $matches)) {
            if (!mfp_entity_belongs_to_workspace($config, $user, $table, $matches[1], $workspaceId)) {
                mfp_json(403, ['error' => 'Forbidden']);
            }
            return $path;
        }
    }

    if (preg_match('#^avatars/([0-9a-f-]{36})/[^/]+$#i', $path, $matches) && $matches[1] === $user['id']) return $path;
    if (preg_match('#^(exports|comments)/([0-9a-f-]{36})/[^/]+$#i', $path, $matches) && $matches[2] === $workspaceId) return $path;
    mfp_json(403, ['error' => 'Forbidden']);
}

function mfp_safe_storage_file(string $relativePath): string {
    $root = realpath(dirname(__DIR__) . '/storage');
    if ($root === false) mfp_json(500, ['error' => 'Storage unavailable']);
    $target = $root . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $relativePath);
    $parent = realpath(dirname($target));
    if ($parent === false || !str_starts_with($parent . DIRECTORY_SEPARATOR, $root . DIRECTORY_SEPARATOR)) {
        mfp_json(403, ['error' => 'Forbidden']);
    }
    return $target;
}

function mfp_rate_limit(string $scope, string $operation, int $limit, int $windowSeconds = 60): void {
    $cacheDir = mfp_ensure_cache_dir();
    if (!is_dir($cacheDir)) {
        mfp_json(500, ['error' => 'Rate limiter unavailable']);
    }
    $file = $cacheDir . '/rate-' . hash('sha256', $scope . ':' . $operation) . '.json';
    $handle = fopen($file, 'c+');
    if ($handle === false || !flock($handle, LOCK_EX)) mfp_json(500, ['error' => 'Rate limiter unavailable']);
    $now = time();
    $entries = json_decode((string) stream_get_contents($handle), true);
    $entries = is_array($entries) ? array_values(array_filter($entries, fn($timestamp) => $timestamp > $now - $windowSeconds)) : [];
    if (count($entries) >= $limit) {
        flock($handle, LOCK_UN); fclose($handle);
        header('Retry-After: ' . $windowSeconds);
        mfp_json(429, ['error' => 'Too many requests']);
    }
    $entries[] = $now;
    ftruncate($handle, 0); rewind($handle); fwrite($handle, json_encode($entries));
    fflush($handle); flock($handle, LOCK_UN); fclose($handle);
}

/**
 * UTF-8 safe substring helper that works even when php-mbstring is not installed.
 */
function mfp_substr(string $str, int $start, ?int $length = null): string {
    if (function_exists('mb_substr')) {
        return $length === null ? mb_substr($str, $start, null, 'UTF-8') : mb_substr($str, $start, $length, 'UTF-8');
    }
    if (function_exists('iconv_substr')) {
        $res = $length === null
            ? iconv_substr($str, $start, (int) iconv_strlen($str, 'UTF-8'), 'UTF-8')
            : iconv_substr($str, $start, $length, 'UTF-8');
        if ($res !== false) return $res;
    }
    $chars = preg_split('//u', $str, -1, PREG_SPLIT_NO_EMPTY);
    if (is_array($chars)) {
        return implode('', $length === null ? array_slice($chars, $start) : array_slice($chars, $start, $length));
    }
    return $length === null ? substr($str, $start) : substr($str, $start, $length);
}
