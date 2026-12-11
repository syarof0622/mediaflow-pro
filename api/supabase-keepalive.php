<?php
declare(strict_types=1);

/**
 * Supabase keep-alive for Free-plan projects (CLI / cron only).
 *
 * Free projects pause after ~7 days of low database activity. This sends one
 * HEAD request (no response body) that runs a tiny query, so egress is a few
 * hundred bytes. Suggested cPanel cron, twice a day:
 *   17 8,20 * * * php /home/USER/public_html/api/supabase-keepalive.php >/dev/null 2>&1
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit(1);
}

require __DIR__ . '/_auth-helper.php';

$config = mfp_load_config();
$base = rtrim((string) ($config['runtime']['SUPABASE_URL'] ?? ''), '/');
$anonKey = (string) ($config['runtime']['SUPABASE_ANON_KEY'] ?? '');
if ($base === '' || $anonKey === '' || !function_exists('curl_init')) {
    fwrite(STDERR, "Supabase keep-alive: configuration or cURL unavailable\n");
    exit(1);
}

$handle = curl_init($base . '/rest/v1/workspaces?select=id&limit=1');
curl_setopt_array($handle, [
    CURLOPT_NOBODY => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 20,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_HTTPHEADER => ['apikey: ' . $anonKey, 'Authorization: Bearer ' . $anonKey],
]);
curl_exec($handle);
$status = (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
curl_close($handle);

$ok = $status >= 200 && $status < 300;
@file_put_contents(
    mfp_ensure_cache_dir() . '/supabase-keepalive.json',
    json_encode(['checked_at' => gmdate('c'), 'http_status' => $status, 'ok' => $ok]),
    LOCK_EX
);

if (!$ok) {
    fwrite(STDERR, "Supabase keep-alive failed with HTTP {$status}\n");
    exit(1);
}
echo "Supabase keep-alive OK (HTTP {$status})\n";
