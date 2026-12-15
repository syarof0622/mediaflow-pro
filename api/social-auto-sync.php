<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit(1);
}

@set_time_limit(900);
$GLOBALS['MFP_SYNC_BUDGET'] = 300;

require __DIR__ . '/_auth-helper.php';
require __DIR__ . '/_ai-helper.php';
require __DIR__ . '/_social-sync-engine.php';

$storeDir = mfp_social_store_dir();
$globalLock = @fopen($storeDir . '/autosync.lock', 'c+');
if ($globalLock === false || !flock($globalLock, LOCK_EX | LOCK_NB)) {
    exit(0);
}

$config = mfp_load_config();
$serviceKey = (string) ($config['private']['SUPABASE_SERVICE_ROLE_KEY'] ?? '');
$supabaseBase = rtrim((string) ($config['runtime']['SUPABASE_URL'] ?? ''), '/');
$defaultYouTubeKey = trim((string) ($config['private']['YOUTUBE_API_KEY'] ?? ''));
$defaultIgToken = trim((string) ($config['private']['META_DEFAULT_IG_TOKEN'] ?? ''));
$defaultIgUserId = trim((string) ($config['private']['META_DEFAULT_IG_USER_ID'] ?? ''));
$hasServerIgDiscovery = ($defaultIgToken !== '' && $defaultIgUserId !== '');
$hasAdminDb = ($serviceKey !== '' && $supabaseBase !== '');
$adminHeaders = $hasAdminDb ? mfp_ai_admin_headers($serviceKey) : [];
$jsonAdminHeaders = $hasAdminDb ? array_merge($adminHeaders, ['Content-Type: application/json']) : [];

$dbTablesReady = false;
if ($hasAdminDb) {
    [$chkSt] = mfp_curl('GET', $supabaseBase . '/rest/v1/social_connections?select=id&limit=1', $adminHeaders, null, 8);
    $dbTablesReady = ($chkSt === 200);
}

// Discover configured workspaces purely from local disk snapshots (0 bytes Supabase SELECT egress)
$workspaceIds = [];
foreach (glob($storeDir . '/data_*.json') ?: [] as $dataPath) {
    $base = basename($dataPath);
    if (preg_match('/^data_([0-9a-f-]{36})\.json$/i', $base, $m)) {
        $workspaceIds[strtolower($m[1])] = true;
    }
}
foreach (glob($storeDir . '/site_mfp_*.json') ?: [] as $sitePath) {
    $meta = mfp_social_read_json($sitePath, []);
    $ws = strtolower(trim((string) ($meta['workspace_id'] ?? '')));
    if (preg_match('/^[0-9a-f-]{36}$/i', $ws)) {
        $workspaceIds[$ws] = true;
    }
}

$now = time();
$probeIntervalSec = 270;   // ~5 min cadence (allows slight cron jitter)
$syncIntervalSec = 1740;   // ~30 min cadence
$dbConnHeartbeatSec = 1800; // max 1 DB connection heartbeat every 30 min unless status flips
$taskLinksTtlSec = 3600;   // refresh task_media_links at most once per hour

$summaryLines = [];

foreach (array_keys($workspaceIds) as $workspaceId) {
    $lockPath = $storeDir . '/sync_' . $workspaceId . '.lock';
    $wsLock = @fopen($lockPath, 'c+');
    if ($wsLock !== false && !flock($wsLock, LOCK_EX | LOCK_NB)) {
        fclose($wsLock);
        continue; // Respect active manual sync
    }

    try {
        $snapshotFile = $storeDir . '/data_' . $workspaceId . '.json';
        $secretsFile = $storeDir . '/secrets_' . $workspaceId . '.json';
        $cronStateFile = $storeDir . '/cron_state_' . $workspaceId . '.json';

        $snap = mfp_social_normalize_state_platforms(
            mfp_social_read_json($snapshotFile, ['connections' => [], 'metrics' => [], 'mentions' => [], 'logs' => []])
        );
        $secrets = mfp_social_read_json($secretsFile, []);
        $cronState = mfp_social_read_json($cronStateFile, [
            'last_web_probe_at' => 0,
            'last_db_conn_push_at' => 0,
            'last_sync_by_plat' => [],
            'task_links_at' => 0,
            'task_links' => [],
        ]);

        $siteToken = mfp_social_site_token($workspaceId, $serviceKey);
        $conns = is_array($snap['connections'] ?? null) ? $snap['connections'] : [];
        if (empty($conns)) {
            $siteFile = $storeDir . '/site_' . strtolower($siteToken) . '.json';
            $siteMeta = mfp_social_read_json($siteFile, []);
            if (!empty($siteMeta['site_url'])) {
                $conns[] = [
                    'platform' => 'website',
                    'display_name' => (string) ($siteMeta['display_name'] ?? 'Website Tracker'),
                    'handle' => (string) ($siteMeta['allowed_host'] ?? ''),
                    'status' => 'connected',
                    'followers_count' => 0,
                    'config' => ['site_url' => (string) $siteMeta['site_url']],
                ];
            }
        }

        if (empty($conns)) {
            continue;
        }

        $connsByPlat = [];
        foreach ($conns as $c) {
            if (!empty($c['platform'])) {
                $connsByPlat[(string) $c['platform']] = $c;
            }
        }

        // 1. 5-MINUTE WEBSITE UPTIME & LATENCY PROBE (0 DB egress unless status flips or 30m heartbeat)
        if (isset($connsByPlat['website'])) {
            $webConn = $connsByPlat['website'];
            $webCfg = is_array($webConn['config'] ?? null) ? $webConn['config'] : [];
            $siteUrl = mfp_social_validate_external_url((string) ($webCfg['site_url'] ?? ($webConn['handle'] ?? '')));
            $lastProbeAt = (int) ($cronState['last_web_probe_at'] ?? 0);

            if ($siteUrl !== null && ($now - $lastProbeAt) >= $probeIntervalSec) {
                $probe = mfp_social_probe_website($siteUrl, $siteToken, true);
                $liveStats = mfp_social_read_live_web_stats($storeDir, $workspaceId);
                if (!$probe['script_detected'] && ($liveStats['total_pageviews'] > 0 || !empty($liveStats['last_hit_at']))) {
                    $probe['script_detected'] = true;
                }
                mfp_social_write_live_web_probe($storeDir, $workspaceId, $probe);
                $cronState['last_web_probe_at'] = $now;

                $prevStatus = (string) ($webConn['status'] ?? '');
                $newStatus = $probe['online'] ? 'connected' : 'error';
                $prevProbe = is_array($webCfg['probe'] ?? null) ? $webCfg['probe'] : [];
                $scriptChanged = (bool) ($prevProbe['script_detected'] ?? false) !== (bool) $probe['script_detected'];
                $statusFlipped = ($prevStatus !== $newStatus) || $scriptChanged;
                $heartbeatDue = ($now - (int) ($cronState['last_db_conn_push_at'] ?? 0)) >= $dbConnHeartbeatSec;

                $webCfg['site_url'] = $siteUrl;
                $webCfg['site_token'] = $siteToken;
                $webCfg['tracker_script'] = mfp_social_tracker_script($siteToken);
                $webCfg['probe'] = $probe;
                $webConn['config'] = $webCfg;
                $webConn['status'] = $newStatus;
                $webConn['followers_count'] = max((int) ($webConn['followers_count'] ?? 0), $liveStats['unique_visitors']);
                $webConn['last_synced_at'] = gmdate('c');
                $webConn['last_error'] = $probe['online'] ? null : ($probe['error'] ?? ('HTTP ' . $probe['http_status']));
                $connsByPlat['website'] = $webConn;

                if ($statusFlipped || $heartbeatDue) {
                    $cronState['last_db_conn_push_at'] = $now;
                }

                $logEntry = $statusFlipped
                    ? [
                        'platform' => 'website',
                        'status' => $probe['online'] ? 'success' : 'error',
                        'summary' => $probe['online']
                            ? "Auto-probe: {$siteUrl} Online (HTTP {$probe['http_status']} • {$probe['latency_ms']}ms)"
                            : "Auto-probe ALERT: {$siteUrl} Down (" . ($probe['error'] ?? ('HTTP ' . $probe['http_status'])) . ')',
                        'items_synced' => 0,
                        'created_by' => $webConn['created_by'] ?? null,
                    ]
                    : null;

                mfp_social_persist_bundle([
                    'db_ready' => $dbTablesReady,
                    'supabase_base' => $supabaseBase,
                    'json_admin_headers' => $jsonAdminHeaders,
                    'workspace_id' => $workspaceId,
                    'snapshot_file' => $snapshotFile,
                    'connection' => $webConn,
                    'metrics' => [],
                    'mentions' => [],
                    'log_entry' => $logEntry,
                    'delta_only' => true,
                    'push_conn_to_db' => ($statusFlipped || $heartbeatDue),
                    'push_log_to_db' => $statusFlipped,
                ]);
                $summaryLines[] = "{$workspaceId}:probe=" . ($probe['online'] ? 'ok' : 'down') . "({$probe['latency_ms']}ms)";
            }
        }

        // 2. 30-MINUTE FULL PLATFORM DELTA SYNC (YouTube, Instagram, TikTok, Website metrics)
        $duePlatforms = [];
        $lastSyncByPlat = is_array($cronState['last_sync_by_plat'] ?? null) ? $cronState['last_sync_by_plat'] : [];
        foreach ($connsByPlat as $plat => $c) {
            if (!in_array($plat, ['youtube', 'instagram', 'tiktok', 'website'], true)) continue;
            $sec = is_array($secrets[$plat] ?? null) ? $secrets[$plat] : [];
            $hasCreds = count(array_filter($sec, static fn($v) => trim((string) $v) !== '')) > 0
                || ($plat === 'youtube' && $defaultYouTubeKey !== '')
                || ($plat === 'instagram' && $hasServerIgDiscovery && !empty($c['handle']))
                || ($plat === 'website' && !empty($c['config']['site_url']));
            if (!$hasCreds) continue;

            $connLastTs = !empty($c['last_synced_at']) ? (int) strtotime((string) $c['last_synced_at']) : 0;
            $cronLastTs = (int) ($lastSyncByPlat[$plat] ?? 0);
            $effectiveLastTs = max($cronLastTs, $connLastTs);
            // Website metrics push can follow 30m cadence even though 5m probe runs above
            if ($plat === 'website') {
                $effectiveLastTs = $cronLastTs;
            }
            // An Instagram backfill that did not fit in one run (comments still pending) is resumed after 5 minutes, not 30.
            $backfillPending = in_array($plat, ['instagram', 'youtube'], true) && ((int) ($c['config']['comments_pending'] ?? 0) > 0 || empty($c['config']['media_complete'] ?? true));
            if (($now - $effectiveLastTs) >= ($backfillPending ? min(300, $syncIntervalSec) : $syncIntervalSec)) {
                $duePlatforms[] = $plat;
            }
        }

        if (!empty($duePlatforms)) {
            $needsTaskLinks = !empty(array_intersect($duePlatforms, ['youtube', 'instagram', 'tiktok']));
            $taskLinks = is_array($cronState['task_links'] ?? null) ? $cronState['task_links'] : [];
            if ($needsTaskLinks && ($now - (int) ($cronState['task_links_at'] ?? 0)) >= $taskLinksTtlSec) {
                $taskLinks = mfp_social_fetch_task_links($hasAdminDb, $supabaseBase, $adminHeaders, $workspaceId);
                $cronState['task_links'] = $taskLinks;
                $cronState['task_links_at'] = $now;
            }

            foreach ($duePlatforms as $plat) {
                $conn = $connsByPlat[$plat];
                $sec = is_array($secrets[$plat] ?? null) ? $secrets[$plat] : [];
                $lastSyncByPlat[$plat] = $now;

                try {
                    $syncOut = match ($plat) {
                        'youtube' => mfp_social_sync_youtube($conn, $sec, $defaultYouTubeKey, $taskLinks, false, $storeDir . '/igstate_' . $workspaceId . '.json'),
                        'instagram' => mfp_social_sync_instagram($conn, $sec, $taskLinks, [
                            'ig_token' => $defaultIgToken,
                            'ig_user_id' => $defaultIgUserId,
                            'state_file' => $storeDir . '/igstate_' . $workspaceId . '.json',
                        ]),
                        'tiktok' => mfp_social_sync_tiktok($conn, $sec, $taskLinks),
                        'website' => mfp_social_sync_website($conn, $storeDir, $workspaceId, $workspaceId, $siteToken, false),
                    };

                    $prevFollowers = (int) ($conn['followers_count'] ?? 0);
                    $newFollowers = (int) ($syncOut['connection']['followers_count'] ?? 0);
                    $connChanged = ($prevFollowers !== $newFollowers)
                        || ((string) ($conn['status'] ?? '') !== (string) ($syncOut['connection']['status'] ?? ''))
                        || ($plat !== 'website');

                    $res = mfp_social_persist_bundle([
                        'db_ready' => $dbTablesReady,
                        'supabase_base' => $supabaseBase,
                        'json_admin_headers' => $jsonAdminHeaders,
                        'workspace_id' => $workspaceId,
                        'snapshot_file' => $snapshotFile,
                        'connection' => $syncOut['connection'],
                        'metrics' => $syncOut['metrics'],
                        'mentions' => $syncOut['mentions'],
                        'reconcile' => $syncOut['reconcile'] ?? null,
                        'post_persist' => $syncOut['post_persist'] ?? null,
                        'log_entry' => [
                            'platform' => $plat,
                            'status' => 'success',
                            'summary' => 'Auto-sync: ' . $syncOut['summary'],
                            'items_synced' => count($syncOut['metrics']),
                            'created_by' => $conn['created_by'] ?? null,
                        ],
                        'delta_only' => true,
                        'push_conn_to_db' => $connChanged,
                        'push_log_to_db' => false, // Keep log local unless errors, saving Postgres egress
                    ]);
                    $summaryLines[] = "{$workspaceId}:{$plat}(delta={$res['db_rows_sent']})";
                } catch (Throwable $e) {
                    $errMsg = $e->getMessage();
                    $conn['status'] = ($plat === 'tiktok' && empty($sec['access_token'])) ? 'csv_only' : 'error';
                    $conn['last_error'] = $errMsg;
                    mfp_social_persist_bundle([
                        'db_ready' => $dbTablesReady,
                        'supabase_base' => $supabaseBase,
                        'json_admin_headers' => $jsonAdminHeaders,
                        'workspace_id' => $workspaceId,
                        'snapshot_file' => $snapshotFile,
                        'connection' => $conn,
                        'metrics' => [],
                        'mentions' => [],
                        'log_entry' => [
                            'platform' => $plat,
                            'status' => 'error',
                            'summary' => 'Auto-sync error: ' . $errMsg,
                            'items_synced' => 0,
                            'created_by' => $conn['created_by'] ?? null,
                        ],
                        'delta_only' => true,
                        'push_conn_to_db' => true,
                        'push_log_to_db' => true,
                    ]);
                    $summaryLines[] = "{$workspaceId}:{$plat}(ERR)";
                }
            }
            $cronState['last_sync_by_plat'] = $lastSyncByPlat;
        }

        mfp_social_write_json($cronStateFile, $cronState);
    } finally {
        if (isset($wsLock) && is_resource($wsLock)) {
            flock($wsLock, LOCK_UN);
            fclose($wsLock);
        }
    }
}

flock($globalLock, LOCK_UN);
fclose($globalLock);

if (!empty($summaryLines)) {
    echo '[' . gmdate('c') . '] ' . implode(' | ', $summaryLines) . "\n";
}
