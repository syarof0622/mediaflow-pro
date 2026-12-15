<?php
declare(strict_types=1);

/**
 * Backup database MediaFlow Pro ke Cloudflare R2 (S3-compatible). CLI only (cron).
 *
 *   php api/r2-backup.php            # auto: Minggu = full, hari lain = light
 *   php api/r2-backup.php --full     # semua tabel
 *   php api/r2-backup.php --light    # tanpa tabel besar yang bisa dibangun ulang
 *   php api/r2-backup.php --test     # cek koneksi R2 saja (tulis + hapus 1 file kecil)
 *
 * Config (config/storage-config.php, di server, jangan di-commit):
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
 *   opsional: R2_ENDPOINT, R2_BACKUP_RETENTION_DAYS (default 30), R2_BACKUP_PREFIX (default "backups")
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit(1);
}

// ---------- SigV4 / R2 helpers ----------

function r2_uri_encode(string $s, bool $keepSlash = false): string {
    $out = rawurlencode($s);
    return $keepSlash ? str_replace('%2F', '/', $out) : $out;
}

/** @return array{headers:string[],url:string,canonical:string,signature:string} */
function r2_sign(string $method, string $host, string $path, array $query, string $payloadHash, string $accessKey, string $secret, ?int $now = null, string $region = 'auto'): array {
    $now = $now ?? time();
    $amzDate = gmdate('Ymd\THis\Z', $now);
    $date = gmdate('Ymd', $now);
    ksort($query);
    $qs = [];
    foreach ($query as $k => $v) {
        $qs[] = r2_uri_encode((string) $k) . '=' . r2_uri_encode((string) $v);
    }
    $canonicalQuery = implode('&', $qs);
    $canonicalUri = r2_uri_encode($path, true);
    $signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
    $canonicalHeaders = "host:$host\nx-amz-content-sha256:$payloadHash\nx-amz-date:$amzDate\n";
    $canonical = implode("\n", [$method, $canonicalUri, $canonicalQuery, $canonicalHeaders, $signedHeaders, $payloadHash]);
    $scope = "$date/$region/s3/aws4_request";
    $toSign = implode("\n", ['AWS4-HMAC-SHA256', $amzDate, $scope, hash('sha256', $canonical)]);
    $kDate = hash_hmac('sha256', $date, 'AWS4' . $secret, true);
    $kRegion = hash_hmac('sha256', $region, $kDate, true);
    $kService = hash_hmac('sha256', 's3', $kRegion, true);
    $kSigning = hash_hmac('sha256', 'aws4_request', $kService, true);
    $signature = hash_hmac('sha256', $toSign, $kSigning);
    $auth = "AWS4-HMAC-SHA256 Credential=$accessKey/$scope, SignedHeaders=$signedHeaders, Signature=$signature";
    return [
        'headers' => ["Authorization: $auth", "x-amz-content-sha256: $payloadHash", "x-amz-date: $amzDate"],
        'url' => 'https://' . $host . $canonicalUri . ($canonicalQuery !== '' ? '?' . $canonicalQuery : ''),
        'canonical' => $canonical,
        'signature' => $signature,
    ];
}

/** @return array{0:int,1:string} status, body */
function r2_request(array $cfg, string $method, string $key, array $query = [], ?string $file = null, int $timeout = 120): array {
    $path = '/' . $cfg['bucket'] . ($key !== '' ? '/' . $key : '');
    $payloadHash = $file !== null ? hash_file('sha256', $file) : hash('sha256', '');
    $sig = r2_sign($method, $cfg['host'], $path, $query, (string) $payloadHash, $cfg['access'], $cfg['secret']);
    $ch = curl_init($sig['url']);
    $opts = [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $sig['headers'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => 10,
    ];
    $fh = null;
    if ($file !== null) {
        $fh = fopen($file, 'rb');
        $opts[CURLOPT_UPLOAD] = true;
        $opts[CURLOPT_INFILE] = $fh;
        $opts[CURLOPT_INFILESIZE] = filesize($file);
    }
    curl_setopt_array($ch, $opts);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    if ($body === false) $body = curl_error($ch);
    curl_close($ch);
    if (is_resource($fh)) fclose($fh);
    return [$status, (string) $body];
}

/** @return string[] semua key di bawah prefix */
function r2_list(array $cfg, string $prefix): array {
    $keys = [];
    $token = '';
    for ($i = 0; $i < 200; $i++) {
        $q = ['list-type' => '2', 'prefix' => $prefix];
        if ($token !== '') $q['continuation-token'] = $token;
        [$st, $body] = r2_request($cfg, 'GET', '', $q, null, 60);
        if ($st !== 200) throw new RuntimeException("R2 list gagal ($st): " . substr($body, 0, 200));
        if (preg_match_all('#<Key>(.*?)</Key>#s', $body, $m)) {
            foreach ($m[1] as $k) $keys[] = html_entity_decode($k, ENT_QUOTES | ENT_XML1);
        }
        if (preg_match('#<IsTruncated>true</IsTruncated>#', $body) && preg_match('#<NextContinuationToken>(.*?)</NextContinuationToken>#s', $body, $t)) {
            $token = html_entity_decode($t[1], ENT_QUOTES | ENT_XML1);
        } else {
            break;
        }
    }
    return $keys;
}

/** Key yang tanggalnya (backups/YYYY-MM-DD/...) lebih tua dari cutoff 'YYYY-MM-DD'. */
function r2_expired_keys(array $keys, string $prefix, string $cutoff): array {
    $out = [];
    $re = '#^' . preg_quote(trim($prefix, '/'), '#') . '/(\d{4}-\d{2}-\d{2})/#';
    foreach ($keys as $k) {
        if (preg_match($re, $k, $m) && strcmp($m[1], $cutoff) < 0) $out[] = $k;
    }
    return $out;
}

function r2_config(array $private): ?array {
    $account = trim((string) ($private['R2_ACCOUNT_ID'] ?? ''));
    $access = trim((string) ($private['R2_ACCESS_KEY_ID'] ?? ''));
    $secret = trim((string) ($private['R2_SECRET_ACCESS_KEY'] ?? ''));
    $bucket = trim((string) ($private['R2_BUCKET'] ?? ''));
    if ($access === '' || $secret === '' || $bucket === '') return null;
    $endpoint = trim((string) ($private['R2_ENDPOINT'] ?? ''));
    if ($endpoint !== '') {
        $host = preg_replace('#^https?://#', '', rtrim($endpoint, '/'));
    } elseif ($account !== '') {
        $host = $account . '.r2.cloudflarestorage.com';
    } else {
        return null;
    }
    if (!preg_match('/^[A-Za-z0-9.-]+$/', (string) $host)) return null;
    $retention = (int) ($private['R2_BACKUP_RETENTION_DAYS'] ?? 30);
    return [
        'host' => (string) $host,
        'access' => $access,
        'secret' => $secret,
        'bucket' => $bucket,
        'prefix' => trim((string) ($private['R2_BACKUP_PREFIX'] ?? 'backups'), '/') ?: 'backups',
        'retention' => max(2, min(365, $retention ?: 30)),
    ];
}

// ---------- Supabase dump ----------

const R2_HEAVY_TABLES = ['social_mentions', 'social_post_metrics'];
const R2_FALLBACK_TABLES = [
    'activity_logs', 'ai_agent_actions', 'ai_agent_runs', 'app_connection_settings', 'brainstorming_boards',
    'campaign_members', 'campaign_teams', 'campaigns', 'chat_channel_members', 'chat_channels', 'chat_context_links',
    'chat_message_reactions', 'chat_messages', 'content_tasks', 'content_templates', 'creative_requests',
    'integration_request_log', 'invite_acceptances', 'invite_links', 'mcp_access_tokens', 'media_assets',
    'media_program_campaigns', 'media_programs', 'media_reports', 'meeting_participants', 'meetings', 'notifications',
    'profiles', 'publication_goals', 'sections', 'social_connections', 'social_mentions', 'social_post_metrics',
    'social_sync_logs', 'support_tickets', 'system_error_logs', 'task_comments', 'task_dependencies',
    'task_media_comments', 'task_media_links', 'task_subtasks', 'team_members', 'teams', 'upgrade_notice_reads',
    'upgrade_notices', 'user_integration_secrets', 'user_preferences', 'workflow_automation_runs',
    'workflow_automations', 'workspace_members', 'workspaces',
];

function r2_discover_tables(string $base, array $headers): array {
    [$st, $json] = mfp_curl('GET', $base . '/rest/v1/', array_merge($headers, ['Accept: application/openapi+json']), null, 30);
    if ($st === 200 && is_array($json) && isset($json['paths']) && is_array($json['paths'])) {
        $tables = [];
        foreach (array_keys($json['paths']) as $p) {
            if (preg_match('#^/([a-z0-9_]+)$#i', (string) $p, $m)) $tables[] = $m[1];
        }
        sort($tables);
        if ($tables) return $tables;
    }
    return R2_FALLBACK_TABLES;
}

/** Tulis satu tabel ke file .json.gz; return jumlah baris. */
function r2_dump_table(string $base, array $headers, string $table, string $gzPath): int {
    $gz = gzopen($gzPath, 'wb6');
    if ($gz === false) throw new RuntimeException('Tidak bisa menulis file sementara');
    gzwrite($gz, '[');
    $total = 0;
    $page = 1000;
    $order = 'order=id.asc';
    for ($offset = 0; ; $offset += $page) {
        $url = $base . '/rest/v1/' . rawurlencode($table) . '?select=*&limit=' . $page . '&offset=' . $offset . ($order !== '' ? '&' . $order : '');
        [$st, $rows] = mfp_curl('GET', $url, $headers, null, 90);
        if ($st === 400 && $order !== '' && $offset === 0) { // tabel tanpa kolom id
            $order = '';
            [$st, $rows] = mfp_curl('GET', preg_replace('/&order=id\.asc$/', '', $url), $headers, null, 90);
        }
        if ($st !== 200 || !is_array($rows)) {
            gzclose($gz);
            throw new RuntimeException("Baca $table gagal (HTTP $st)");
        }
        foreach ($rows as $row) {
            gzwrite($gz, ($total > 0 ? ',' : '') . "\n" . json_encode($row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE));
            $total++;
        }
        if (count($rows) < $page) break;
    }
    gzwrite($gz, "\n]\n");
    gzclose($gz);
    return $total;
}

function r2_log(string $msg): void {
    echo '[' . gmdate('Y-m-d H:i:s') . ' UTC] ' . $msg . "\n";
}

// ---------- main ----------

function r2_main(array $argv): int {
    require __DIR__ . '/_auth-helper.php';
    require __DIR__ . '/_ai-helper.php';
    require __DIR__ . '/_social-sync-engine.php';
    @set_time_limit(0);
    @ini_set('memory_limit', '256M');

    $config = mfp_load_config();
    $cfg = r2_config($config['private']);
    if ($cfg === null) {
        r2_log('R2 belum dikonfigurasi (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET di config/storage-config.php).');
        return 2;
    }

    if (in_array('--test', $argv, true)) {
        $tmp = tempnam(sys_get_temp_dir(), 'r2t');
        file_put_contents($tmp, 'ok ' . gmdate('c'));
        $key = $cfg['prefix'] . '/_test/ping.txt';
        [$st, $body] = r2_request($cfg, 'PUT', $key, [], $tmp);
        @unlink($tmp);
        if ($st < 200 || $st >= 300) { r2_log("Tulis gagal (HTTP $st): " . substr($body, 0, 300)); return 1; }
        [$st2] = r2_request($cfg, 'DELETE', $key);
        r2_log("R2 OK: tulis dan hapus berhasil (bucket {$cfg['bucket']}, hapus HTTP $st2).");
        return 0;
    }

    $serviceKey = (string) ($config['private']['SUPABASE_SERVICE_ROLE_KEY'] ?? '');
    $base = rtrim((string) ($config['runtime']['SUPABASE_URL'] ?? ''), '/');
    if ($serviceKey === '' || $base === '') {
        r2_log('SUPABASE_SERVICE_ROLE_KEY / SUPABASE_URL tidak tersedia.');
        return 2;
    }

    $storeDir = mfp_social_store_dir();
    $lock = @fopen($storeDir . '/r2-backup.lock', 'c+');
    if ($lock === false || !flock($lock, LOCK_EX | LOCK_NB)) {
        r2_log('Backup lain masih berjalan, dilewati.');
        return 0;
    }

    $full = in_array('--full', $argv, true) || (!in_array('--light', $argv, true) && gmdate('w') === '0');
    $headers = mfp_ai_admin_headers($serviceKey);
    $tables = r2_discover_tables($base, $headers);
    if (!$full) $tables = array_values(array_diff($tables, R2_HEAVY_TABLES));

    $day = gmdate('Y-m-d');
    $prefix = $cfg['prefix'] . '/' . $day . '/' . ($full ? 'full' : 'light');
    r2_log(($full ? 'Full' : 'Light') . ' backup: ' . count($tables) . ' tabel → ' . $cfg['bucket'] . '/' . $prefix);

    $manifest = ['created_at' => gmdate('c'), 'mode' => $full ? 'full' : 'light', 'tables' => []];
    $failed = 0;
    foreach ($tables as $table) {
        $tmp = tempnam(sys_get_temp_dir(), 'r2b');
        try {
            $rows = r2_dump_table($base, $headers, $table, $tmp);
            [$st, $body] = r2_request($cfg, 'PUT', $prefix . '/' . $table . '.json.gz', [], $tmp, 300);
            if ($st < 200 || $st >= 300) throw new RuntimeException("Upload gagal (HTTP $st): " . substr($body, 0, 200));
            $manifest['tables'][$table] = ['rows' => $rows, 'bytes' => (int) filesize($tmp)];
            r2_log(sprintf('  %-28s %6d baris  %8.1f KB', $table, $rows, filesize($tmp) / 1024));
        } catch (Throwable $e) {
            $failed++;
            $manifest['tables'][$table] = ['error' => $e->getMessage()];
            r2_log("  $table GAGAL: " . $e->getMessage());
        } finally {
            @unlink($tmp);
        }
    }

    $manifest['failed'] = $failed;
    $tmp = tempnam(sys_get_temp_dir(), 'r2m');
    file_put_contents($tmp, json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
    r2_request($cfg, 'PUT', $prefix . '/manifest.json', [], $tmp, 60);
    @unlink($tmp);

    // Retensi
    try {
        $cutoff = gmdate('Y-m-d', time() - $cfg['retention'] * 86400);
        $old = r2_expired_keys(r2_list($cfg, $cfg['prefix'] . '/'), $cfg['prefix'], $cutoff);
        foreach ($old as $k) r2_request($cfg, 'DELETE', $k);
        if ($old) r2_log('Retensi: ' . count($old) . " file lebih lama dari {$cfg['retention']} hari dihapus.");
    } catch (Throwable $e) {
        r2_log('Retensi dilewati: ' . $e->getMessage());
    }

    r2_log($failed === 0 ? 'Selesai.' : "Selesai dengan $failed tabel gagal.");
    return $failed === 0 ? 0 : 1;
}

if (!defined('MFP_R2_NO_MAIN')) {
    exit(r2_main($argv ?? []));
}
