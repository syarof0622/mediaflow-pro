<?php
declare(strict_types=1);
require __DIR__ . '/_auth-helper.php';
require __DIR__ . '/_ai-helper.php';
require __DIR__ . '/_social-sync-engine.php';

$config = mfp_load_config();
mfp_apply_cors($config);
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit();
if ($_SERVER['REQUEST_METHOD'] !== 'POST') mfp_json(405, ['error' => 'Method not allowed']);

$request = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($request)) mfp_json(400, ['error' => 'Invalid JSON request']);

// Thousands of comments are held in memory while syncing/serving: allow more, and never end in a blank 500
// (a fatal error becomes a readable message for the UI and a line in cache/last_fatal.txt).
@ini_set('memory_limit', '512M');
register_shutdown_function(static function (): void {
    $e = error_get_last();
    if ($e === null || !in_array($e['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR], true)) return;
    $msg = mfp_social_substr((string) $e['message'], 0, 220);
    @file_put_contents(mfp_social_store_dir() . '/last_fatal.txt', gmdate('c') . ' ' . $msg . ' @' . basename((string) $e['file']) . ':' . (int) $e['line'] . "\n", FILE_APPEND);
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json');
        echo json_encode(['error' => 'Server error: ' . $msg]);
    }
});

$user = mfp_authenticated_user($config);
$workspaceId = trim((string) ($request['workspace_id'] ?? ''));
if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i', $workspaceId)) {
    mfp_json(400, ['error' => 'Invalid workspace_id']);
}

mfp_require_workspace_member($config, $user, $workspaceId);

$action = trim((string) ($request['action'] ?? 'overview'));
mfp_rate_limit($workspaceId . ':' . $user['id'], 'social-sync', 60);

$storeDir = mfp_social_store_dir();
$safeWsKey = strtolower($workspaceId);

// Ultra-low-egress endpoint for 30s live website telemetry polling: reads local disk only (0 Supabase table queries)
if ($action === 'live_status') {
    $liveWeb = mfp_social_read_live_web_stats($storeDir, $safeWsKey);
    $liveProbe = mfp_social_read_live_web_probe($storeDir, $safeWsKey);
    mfp_json(200, [
        'success' => true,
        'web_stats' => [
            'active_visitors' => $liveWeb['active_visitors'],
            'unique_visitors' => $liveWeb['unique_visitors'],
            'total_pageviews' => $liveWeb['total_pageviews'],
            'last_hit_at' => $liveWeb['last_hit_at'],
        ],
        'probe' => $liveProbe,
    ]);
}

$serviceKey = (string) ($config['private']['SUPABASE_SERVICE_ROLE_KEY'] ?? '');
$supabaseBase = rtrim((string) ($config['runtime']['SUPABASE_URL'] ?? ''), '/');
$anonKey = (string) ($config['runtime']['SUPABASE_ANON_KEY'] ?? '');
$hasAdminDb = ($serviceKey !== '' && $supabaseBase !== '');
$adminHeaders = $hasAdminDb ? mfp_ai_admin_headers($serviceKey) : [];

$canEdit = false;
$roleHeaders = $hasAdminDb ? $adminHeaders : (
    ($supabaseBase !== '' && $anonKey !== '') ? [
        'apikey: ' . $anonKey,
        'Authorization: Bearer ' . $user['token'],
        'Accept: application/json',
    ] : []
);
$dbTablesReady = false;
$jsonAdminHeaders = $hasAdminDb ? array_merge($adminHeaders, ['Content-Type: application/json']) : [];
$prefetchedOverviewState = null;

/**
 * Posts and comments for the overview. Served from a local cache; Supabase only answers "what changed since" (see
 * mfp_social_cached_rows), so opening the page repeatedly does not re-download every comment each time.
 *
 * @return array{0: array<int,array<string,mixed>>, 1: array<int,array<string,mixed>>}
 */
$loadCachedLists = static function () use ($hasAdminDb, $supabaseBase, $adminHeaders, $workspaceId, $storeDir, $safeWsKey): array {
    if (!$hasAdminDb) return [[], []];
    $snap = $storeDir . '/data_' . $safeWsKey . '.json';
    $metrics = mfp_social_cached_rows(mfp_social_cache_path($snap, 'metrics'), 'social_post_metrics',
        'id,campaign_id,task_id,platform,post_url,title,format,published_at,views,reach,likes,comments,shares,saves,clicks,engagement_rate,source',
        $workspaceId, 'published_at.desc.nullslast', ['synced_at', 'updated_at', 'created_at'], $adminHeaders, $supabaseBase, null, 21600, 45, 1000, 20000);
    $mentions = mfp_social_cached_rows(mfp_social_cache_path($snap, 'mentions'), 'social_mentions',
        'id,platform,author_handle,post_title,post_url,comment_text,sentiment,linked_task_id,commented_at',
        $workspaceId, 'commented_at.desc', ['created_at'], $adminHeaders, $supabaseBase, null, 21600, 45, 1000, 50000);
    return [$metrics, $mentions];
};

if ($supabaseBase !== '' && ($roleHeaders !== [] || $hasAdminDb)) {
    $initRequests = [];
    $roleCacheFile = $storeDir . '/role_' . $safeWsKey . '_' . substr(hash('sha256', (string) $user['id']), 0, 16) . '.json';
    $roleCached = mfp_social_read_json($roleCacheFile, []);
    $hasValidRoleCache = isset($roleCached['can_edit'], $roleCached['exp']) && (int) $roleCached['exp'] > time();
    if ($hasValidRoleCache) {
        $canEdit = (bool) $roleCached['can_edit'];
    } elseif ($roleHeaders !== []) {
        $wsEsc = rawurlencode($workspaceId);
        $uidEsc = rawurlencode($user['id']);
        $initRequests['wm'] = [
            'url' => $supabaseBase . '/rest/v1/workspace_members?select=role&workspace_id=eq.' . $wsEsc . '&user_id=eq.' . $uidEsc . '&status=eq.active&limit=1',
            'headers' => $roleHeaders,
            'timeout' => 8,
        ];
        $initRequests['ws'] = [
            'url' => $supabaseBase . '/rest/v1/workspaces?select=owner_id&id=eq.' . $wsEsc . '&limit=1',
            'headers' => $roleHeaders,
            'timeout' => 8,
        ];
        $initRequests['prof'] = [
            'url' => $supabaseBase . '/rest/v1/profiles?select=is_super_admin&id=eq.' . $uidEsc . '&limit=1',
            'headers' => $roleHeaders,
            'timeout' => 8,
        ];
    }

    $dbReadyCacheFile = $storeDir . '/db_ready.json';
    $dbReadyCached = mfp_social_read_json($dbReadyCacheFile, []);
    $hasValidDbReadyCache = isset($dbReadyCached['ready'], $dbReadyCached['exp']) && (int) $dbReadyCached['exp'] > time();

    if ($hasAdminDb) {
        if ($action === 'overview') {
            $wsEsc = rawurlencode($workspaceId);
            $initRequests['conns'] = [
                'url' => $supabaseBase . '/rest/v1/social_connections?select=id,workspace_id,platform,display_name,handle,status,followers_count,config,last_synced_at,last_error,created_at,updated_at&workspace_id=eq.' . $wsEsc . '&order=platform.asc',
                'headers' => $adminHeaders,
                'timeout' => 10,
            ];
            $initRequests['logs'] = [
                'url' => $supabaseBase . '/rest/v1/social_sync_logs?select=id,platform,status,summary,items_synced,created_at&workspace_id=eq.' . $wsEsc . '&order=created_at.desc&limit=30',
                'headers' => $adminHeaders,
                'timeout' => 10,
            ];
        } elseif ($hasValidDbReadyCache) {
            $dbTablesReady = (bool) $dbReadyCached['ready'];
        } else {
            $initRequests['chk'] = [
                'url' => $supabaseBase . '/rest/v1/social_connections?select=id&limit=1',
                'headers' => $adminHeaders,
                'timeout' => 8,
            ];
        }
    }

    if ($initRequests !== []) {
        $initBatch = mfp_curl_multi($initRequests);
        if (!$hasValidRoleCache && $roleHeaders !== []) {
            [$wmStatus, $wmRows] = $initBatch['wm'] ?? [0, null];
            [$wsStatus, $wsRows] = $initBatch['ws'] ?? [0, null];
            [$profStatus, $profRows] = $initBatch['prof'] ?? [0, null];

            if ($wmStatus === 200 && is_array($wmRows) && isset($wmRows[0]['role'])) {
                $memberRole = strtolower(trim((string) $wmRows[0]['role']));
                if (in_array($memberRole, ['owner', 'admin', 'editor'], true)) {
                    $canEdit = true;
                }
            }
            if (!$canEdit && $wsStatus === 200 && is_array($wsRows) && ($wsRows[0]['owner_id'] ?? '') === $user['id']) {
                $canEdit = true;
            }
            if (!$canEdit && $profStatus === 200 && is_array($profRows) && !empty($profRows[0]['is_super_admin'])) {
                $canEdit = true;
            }
            mfp_social_write_json($roleCacheFile, ['can_edit' => $canEdit, 'exp' => time() + 60]);
        }

        if ($hasAdminDb) {
            if ($action === 'overview') {
                [$cSt, $conns] = $initBatch['conns'] ?? [0, null];
                [$lSt, $logs] = $initBatch['logs'] ?? [0, null];
                $dbTablesReady = ($cSt === 200);
                mfp_social_write_json($dbReadyCacheFile, ['ready' => $dbTablesReady, 'exp' => time() + 180]);
                if ($dbTablesReady) {
                    // Posts and comments come from a local cache + a tiny "what changed" query (Supabase egress guard).
                    [$metrics, $mentions] = $loadCachedLists();
                    $prefetchedOverviewState = [
                        'connections' => is_array($conns) ? $conns : [],
                        'metrics' => $metrics,
                        'mentions' => $mentions,
                        'logs' => ($lSt === 200 && is_array($logs)) ? $logs : [],
                    ];
                }
            } elseif (!$hasValidDbReadyCache) {
                [$chkStatus] = $initBatch['chk'] ?? [0, null];
                $dbTablesReady = ($chkStatus === 200);
                mfp_social_write_json($dbReadyCacheFile, ['ready' => $dbTablesReady, 'exp' => time() + 180]);
            }
        }
    }
}

$secretsFile = $storeDir . '/secrets_' . $safeWsKey . '.json';
$snapshotFile = $storeDir . '/data_' . $safeWsKey . '.json';

$readJsonFile = static fn(string $path, array $default = []): array => mfp_social_read_json($path, $default);
$writeJsonFile = static function (string $path, array $data): void { mfp_social_write_json($path, $data); };

$maskSecret = static function (?string $val): string {
    $s = trim((string) $val);
    if ($s === '') return '';
    $len = strlen($s);
    if ($len <= 8) return str_repeat('•', $len);
    return substr($s, 0, 4) . '••••' . substr($s, -4);
};

$toDbPlatform = static fn(string $p): string => mfp_social_to_db_platform($p);
$normalizeStatePlatforms = static fn(array $state): array => mfp_social_normalize_state_platforms($state);
$siteToken = mfp_social_site_token($workspaceId, $serviceKey);
$trackerScriptUrl = mfp_public_origin($config) . '/api/web-tracker.js';
$validateSafeExternalUrl = static fn(string $url): ?string => mfp_social_validate_external_url($url);

$fetchWorkspaceTaskLinks = static function () use ($hasAdminDb, $supabaseBase, $adminHeaders, $workspaceId): array {
    return mfp_social_fetch_task_links($hasAdminDb, $supabaseBase, $adminHeaders, $workspaceId);
};

$loadState = static function () use ($dbTablesReady, $hasAdminDb, $supabaseBase, $adminHeaders, $workspaceId, $snapshotFile, $readJsonFile, $normalizeStatePlatforms, $loadCachedLists, &$prefetchedOverviewState): array {
    if ($prefetchedOverviewState !== null) {
        $cached = $prefetchedOverviewState;
        $prefetchedOverviewState = null;
        return $normalizeStatePlatforms($cached);
    }
    if ($dbTablesReady && $hasAdminDb) {
        $wsEsc = rawurlencode($workspaceId);
        $batchReqs = [
            'conns' => [
                'url' => $supabaseBase . '/rest/v1/social_connections?select=id,workspace_id,platform,display_name,handle,status,followers_count,config,last_synced_at,last_error,created_at,updated_at&workspace_id=eq.' . $wsEsc . '&order=platform.asc',
                'headers' => $adminHeaders,
                'timeout' => 10,
            ],
            'logs' => [
                'url' => $supabaseBase . '/rest/v1/social_sync_logs?select=id,platform,status,summary,items_synced,created_at&workspace_id=eq.' . $wsEsc . '&order=created_at.desc&limit=30',
                'headers' => $adminHeaders,
                'timeout' => 10,
            ],
        ];
        $batch = mfp_curl_multi($batchReqs);

        [$cSt, $conns] = $batch['conns'] ?? [0, null];
                        [$lSt, $logs] = $batch['logs'] ?? [0, null];
        [$metrics, $mentions] = $loadCachedLists();

        return $normalizeStatePlatforms([
            'connections' => ($cSt === 200 && is_array($conns)) ? $conns : [],
            'metrics' => $metrics,
            'mentions' => $mentions,
            'logs' => ($lSt === 200 && is_array($logs)) ? $logs : [],
        ]);
    }

    return $normalizeStatePlatforms($readJsonFile($snapshotFile, [
        'connections' => [],
        'metrics' => [],
        'mentions' => [],
        'logs' => [],
    ]));
};

/**
 * Optional `period_days`: the page only needs the period on screen (30 days by default), so older posts and
 * comments stay on the server. Counters for everything stored travel along in `totals`.
 * 0 / missing = everything (reports and AI context ask for that).
 */
$periodDays = max(0, min(3650, (int) ($request['period_days'] ?? 0)));
$scopeListsToPeriod = static function (array $state) use ($periodDays): array {
    $metrics = is_array($state['metrics'] ?? null) ? $state['metrics'] : [];
    $mentions = is_array($state['mentions'] ?? null) ? $state['mentions'] : [];
    $byPlatform = static function (array $rows): array {
        $out = [];
        foreach ($rows as $row) {
            $p = (string) ($row['platform'] ?? '');
            $out[$p] = ($out[$p] ?? 0) + 1;
        }
        return $out;
    };
    $state['totals'] = [
        'metrics' => count($metrics),
        'mentions' => count($mentions),
        'metrics_by_platform' => (object) $byPlatform($metrics),
        'mentions_by_platform' => (object) $byPlatform($mentions),
    ];
    $state['period_days'] = $periodDays;
    if ($periodDays > 0) {
        // One hour of slack: the browser applies the exact cut-off itself.
        $cutoff = time() - $periodDays * 86400 - 3600;
        $keep = static function (array $rows, string $field) use ($cutoff): array {
            $out = [];
            foreach ($rows as $row) {
                $raw = $row[$field] ?? null;
                $ts = is_string($raw) && $raw !== '' ? strtotime($raw) : false;
                if ($ts === false || $ts >= $cutoff) $out[] = $row;
            }
            return $out;
        };
        $state['metrics'] = $keep($metrics, 'published_at');
        $state['mentions'] = $keep($mentions, 'commented_at');
    }
    return $state;
};

$loadSummaryState = static function () use (&$prefetchedOverviewState, $dbTablesReady, $hasAdminDb, $supabaseBase, $adminHeaders, $workspaceId, $snapshotFile, $readJsonFile, $normalizeStatePlatforms): array {
    if (is_array($prefetchedOverviewState)) {
        $cached = $prefetchedOverviewState;
        $prefetchedOverviewState = null;
        return $normalizeStatePlatforms($cached);
    }
    if ($dbTablesReady && $hasAdminDb) {
        $wsEsc = rawurlencode($workspaceId);
        $batch = mfp_curl_multi([
            'conns' => [
                'url' => $supabaseBase . '/rest/v1/social_connections?select=id,workspace_id,platform,display_name,handle,status,followers_count,config,last_synced_at,last_error,created_at,updated_at&workspace_id=eq.' . $wsEsc . '&order=platform.asc',
                'headers' => $adminHeaders,
                'timeout' => 10,
            ],
            'logs' => [
                'url' => $supabaseBase . '/rest/v1/social_sync_logs?select=id,platform,status,summary,items_synced,created_at&workspace_id=eq.' . $wsEsc . '&order=created_at.desc&limit=30',
                'headers' => $adminHeaders,
                'timeout' => 10,
            ],
        ]);
        [$cSt, $conns] = $batch['conns'] ?? [0, null];
        [$lSt, $logs] = $batch['logs'] ?? [0, null];
        return $normalizeStatePlatforms([
            'connections' => ($cSt === 200 && is_array($conns)) ? $conns : [],
            'metrics' => [],
            'mentions' => [],
            'logs' => ($lSt === 200 && is_array($logs)) ? $logs : [],
        ]);
    }
    return $normalizeStatePlatforms($readJsonFile($snapshotFile, [
        'connections' => [],
        'metrics' => [],
        'mentions' => [],
        'logs' => [],
    ]));
};

$persistConnection = static function (array $conn) use ($dbTablesReady, $hasAdminDb, $supabaseBase, $jsonAdminHeaders, $workspaceId, $snapshotFile, $readJsonFile, $writeJsonFile, $toDbPlatform): void {
    $conn['workspace_id'] = $workspaceId;
    if ($dbTablesReady && $hasAdminDb) {
        $allowedKeys = ['workspace_id', 'platform', 'display_name', 'handle', 'status', 'followers_count', 'config', 'last_synced_at', 'last_error', 'created_by'];
        $dbConn = [];
        foreach ($allowedKeys as $ak) {
            if (array_key_exists($ak, $conn)) {
                $dbConn[$ak] = $conn[$ak];
            }
        }
        $dbConn['platform'] = $toDbPlatform((string) ($conn['platform'] ?? ''));
        $dbConn['updated_at'] = gmdate('c');
        $headers = array_merge($jsonAdminHeaders, ['Prefer: resolution=merge-duplicates,return=minimal']);
        [$dbSt, $dbRes] = mfp_curl('POST', $supabaseBase . '/rest/v1/social_connections?on_conflict=workspace_id,platform', $headers, mfp_social_json($dbConn));
        if ($dbSt >= 400) {
            $dbMsg = is_array($dbRes) ? ($dbRes['message'] ?? json_encode($dbRes)) : 'HTTP ' . $dbSt;
            throw new RuntimeException('Gagal menyimpan koneksi ke Supabase: ' . $dbMsg);
        }
    }

    $snap = $readJsonFile($snapshotFile, ['connections' => [], 'metrics' => [], 'mentions' => [], 'logs' => []]);
    $found = false;
    foreach ($snap['connections'] as $i => $existing) {
        if (($existing['platform'] ?? '') === $conn['platform']) {
            $snap['connections'][$i] = array_merge($existing, $conn, ['updated_at' => gmdate('c')]);
            $found = true;
            break;
        }
    }
    if (!$found) {
        $conn['id'] = $conn['id'] ?? bin2hex(random_bytes(8));
        $conn['created_at'] = gmdate('c');
        $conn['updated_at'] = gmdate('c');
        $snap['connections'][] = $conn;
    }
    $writeJsonFile($snapshotFile, $snap);
};

$persistMetrics = static function (array $rows) use ($dbTablesReady, $hasAdminDb, $supabaseBase, $jsonAdminHeaders, $workspaceId, $snapshotFile, $readJsonFile, $writeJsonFile, $toDbPlatform): void {
    if (empty($rows)) return;
    $normalized = [];
    $dbRows = [];
    foreach ($rows as $row) {
        $row['workspace_id'] = $workspaceId;
        $row['synced_at'] = gmdate('c');
        $row = mfp_social_clamp_metrics_row($row);
        $normalized[] = $row;
        $dbRow = $row;
        $dbRow['platform'] = $toDbPlatform((string) ($row['platform'] ?? ''));
        $dbRows[] = $dbRow;
    }

    if ($dbTablesReady && $hasAdminDb) {
        $headers = array_merge($jsonAdminHeaders, ['Prefer: resolution=merge-duplicates,return=minimal']);
        foreach (array_chunk($dbRows, 100) as $batch) {
            [$dbSt, $dbRes] = mfp_curl('POST', $supabaseBase . '/rest/v1/social_post_metrics?on_conflict=workspace_id,platform,external_post_id', $headers, mfp_social_json($batch));
            if ($dbSt >= 400) {
                $dbMsg = is_array($dbRes) ? ($dbRes['message'] ?? json_encode($dbRes)) : 'HTTP ' . $dbSt;
                throw new RuntimeException('Gagal menyimpan metrik ke Supabase: ' . $dbMsg);
            }
        }
    }

    $snap = $readJsonFile($snapshotFile, ['connections' => [], 'metrics' => [], 'mentions' => [], 'logs' => []]);
    $byKey = [];
    foreach ($snap['metrics'] as $existing) {
        $key = ($existing['platform'] ?? '') . '::' . ($existing['external_post_id'] ?? '');
        $byKey[$key] = $existing;
    }
    foreach ($normalized as $item) {
        $key = ($item['platform'] ?? '') . '::' . ($item['external_post_id'] ?? '');
        $item['id'] = $byKey[$key]['id'] ?? bin2hex(random_bytes(8));
        $byKey[$key] = array_merge($byKey[$key] ?? [], $item);
    }
    $list = array_values($byKey);
    usort($list, static fn($a, $b) => strcmp((string) ($b['published_at'] ?? ''), (string) ($a['published_at'] ?? '')));
    $snap['metrics'] = array_slice($list, 0, 1000);
    $writeJsonFile($snapshotFile, $snap);
};

$persistMentions = static function (array $rows) use ($dbTablesReady, $hasAdminDb, $supabaseBase, $jsonAdminHeaders, $workspaceId, $snapshotFile, $readJsonFile, $writeJsonFile, $toDbPlatform): void {
    if (empty($rows)) return;
    $normalized = [];
    $dbRows = [];
    foreach ($rows as $row) {
        $row['workspace_id'] = $workspaceId;
        $normalized[] = $row;
        $dbRow = $row;
        $dbRow['platform'] = $toDbPlatform((string) ($row['platform'] ?? ''));
        $dbRows[] = $dbRow;
    }

    if ($dbTablesReady && $hasAdminDb) {
        $headers = array_merge($jsonAdminHeaders, ['Prefer: resolution=merge-duplicates,return=minimal']);
        mfp_curl('POST', $supabaseBase . '/rest/v1/social_mentions?on_conflict=workspace_id,platform,external_comment_id', $headers, mfp_social_json($dbRows));
    }

    $snap = $readJsonFile($snapshotFile, ['connections' => [], 'metrics' => [], 'mentions' => [], 'logs' => []]);
    $byKey = [];
    foreach ($snap['mentions'] as $existing) {
        $key = ($existing['platform'] ?? '') . '::' . ($existing['external_comment_id'] ?? '');
        $byKey[$key] = $existing;
    }
    foreach ($normalized as $item) {
        $key = ($item['platform'] ?? '') . '::' . ($item['external_comment_id'] ?? '');
        $item['id'] = $byKey[$key]['id'] ?? bin2hex(random_bytes(8));
        $byKey[$key] = array_merge($byKey[$key] ?? [], $item);
    }
    $list = array_values($byKey);
    usort($list, static fn($a, $b) => strcmp((string) ($b['commented_at'] ?? ''), (string) ($a['commented_at'] ?? '')));
    $snap['mentions'] = array_slice($list, 0, 500);
    $writeJsonFile($snapshotFile, $snap);
};

$appendLog = static function (string $platform, string $status, string $summary, int $count) use ($dbTablesReady, $hasAdminDb, $supabaseBase, $jsonAdminHeaders, $workspaceId, $user, $snapshotFile, $readJsonFile, $writeJsonFile, $toDbPlatform): void {
    $entry = [
        'workspace_id' => $workspaceId,
        'platform' => $platform,
        'status' => $status,
        'summary' => $summary,
        'items_synced' => $count,
        'created_by' => $user['id'],
        'created_at' => gmdate('c'),
    ];
    if ($dbTablesReady && $hasAdminDb) {
        $dbEntry = $entry;
        $dbEntry['platform'] = $toDbPlatform($platform);
        $headers = array_merge($jsonAdminHeaders, ['Prefer: return=minimal']);
        mfp_curl('POST', $supabaseBase . '/rest/v1/social_sync_logs', $headers, mfp_social_json($dbEntry));
    }
    $snap = $readJsonFile($snapshotFile, ['connections' => [], 'metrics' => [], 'mentions' => [], 'logs' => []]);
    $entry['id'] = bin2hex(random_bytes(8));
    array_unshift($snap['logs'], $entry);
    $snap['logs'] = array_slice($snap['logs'], 0, 30);
    $writeJsonFile($snapshotFile, $snap);
};

$defaultYouTubeKey = trim((string) ($config['private']['YOUTUBE_API_KEY'] ?? ''));
$defaultIgToken = trim((string) ($config['private']['META_DEFAULT_IG_TOKEN'] ?? ''));
$defaultIgUserId = trim((string) ($config['private']['META_DEFAULT_IG_USER_ID'] ?? ''));
$metaAppId = trim((string) ($config['private']['META_APP_ID'] ?? ''));
$metaAppSecret = trim((string) ($config['private']['META_APP_SECRET'] ?? ''));
$hasServerIgDiscovery = ($defaultIgToken !== '' && $defaultIgUserId !== '');
$hasServerIgOAuth = ($metaAppId !== '' && $metaAppSecret !== '');

$decorateConnections = static function (array $connections) use ($secretsFile, $readJsonFile, $maskSecret, $defaultYouTubeKey, $hasServerIgDiscovery, $siteToken, $trackerScriptUrl, $storeDir, $safeWsKey): array {
    $secrets = $readJsonFile($secretsFile, []);
    $liveWeb = null;
    $liveProbe = null;
    $out = [];
    foreach ($connections as $conn) {
        $plat = (string) ($conn['platform'] ?? '');
        $sec = is_array($secrets[$plat] ?? null) ? $secrets[$plat] : [];
        $masked = [];
        foreach ($sec as $k => $v) {
            $masked[$k] = $maskSecret((string) $v);
        }
        $hasCustomCreds = count(array_filter($sec, fn($v) => trim((string) $v) !== '')) > 0;
        $usesDefaultYt = ($plat === 'youtube' && !$hasCustomCreds && $defaultYouTubeKey !== '');
        $usesDefaultIg = ($plat === 'instagram' && !$hasCustomCreds && $hasServerIgDiscovery);
        if ($plat === 'website') {
            if ($liveWeb === null) {
                $liveWeb = mfp_social_read_live_web_stats($storeDir, $safeWsKey);
                $liveProbe = mfp_social_read_live_web_probe($storeDir, $safeWsKey);
            }
            $cfg = is_array($conn['config'] ?? null) ? $conn['config'] : [];
            $siteUrl = trim((string) ($cfg['site_url'] ?? ''));
            $cfg['site_token'] = $siteToken;
            $cfg['tracker_script'] = '<script defer src="' . $trackerScriptUrl . '" data-site="' . $siteToken . '"></script>';
            if ($liveProbe !== null) {
                $dbChecked = (string) ($cfg['probe']['checked_at'] ?? '');
                if ($dbChecked === '' || strcmp((string) $liveProbe['checked_at'], $dbChecked) > 0) {
                    $cfg['probe'] = $liveProbe;
                    $conn['status'] = !empty($liveProbe['online']) ? 'connected' : 'error';
                    $conn['last_synced_at'] = $liveProbe['checked_at'];
                    $conn['last_error'] = !empty($liveProbe['online']) ? null : ($liveProbe['error'] ?? ('HTTP ' . ($liveProbe['http_status'] ?? 0)));
                }
            }
            $conn['config'] = $cfg;
            $conn['has_credentials'] = ($siteUrl !== '');
            $conn['uses_default_key'] = true;
            $conn['followers_count'] = max((int) ($conn['followers_count'] ?? 0), $liveWeb['unique_visitors']);
            $conn['web_stats'] = [
                'active_visitors' => $liveWeb['active_visitors'],
                'unique_visitors' => $liveWeb['unique_visitors'],
                'total_pageviews' => $liveWeb['total_pageviews'],
                'last_hit_at' => $liveWeb['last_hit_at'],
            ];
        } else {
            $conn['has_credentials'] = $hasCustomCreds || $usesDefaultYt || $usesDefaultIg;
            $conn['uses_default_key'] = $usesDefaultYt || $usesDefaultIg;
        }
        $conn['masked_credentials'] = $masked;
        $out[] = $conn;
    }
    return $out;
};

if ($action === 'overview') {
    $state = $scopeListsToPeriod($loadState());
    mfp_json(200, [
        'success' => true,
        'db_ready' => $dbTablesReady,
        'can_edit' => $canEdit,
        'server_defaults' => [
            'youtube_api_key' => ($defaultYouTubeKey !== ''),
            'instagram_discovery' => $hasServerIgDiscovery,
            'instagram_oauth' => $hasServerIgOAuth,
        ],
        'connections' => $decorateConnections($state['connections']),
        'metrics' => $state['metrics'],
        'mentions' => $state['mentions'],
        'logs' => $state['logs'],
        'period_days' => $state['period_days'],
        'totals' => $state['totals'],
    ]);
}

// One page of published posts (read-only, any workspace member). The overview no longer needs to ship
// every row to the table: the browser asks for the page the user opened.
if ($action === 'list_posts') {
    if (!$hasAdminDb || !$dbTablesReady) {
        mfp_json(200, ['success' => true, 'fallback' => true, 'rows' => [], 'total' => 0]);
    }
    $built = mfp_social_posts_query($workspaceId, $request);
    $total = null;
    $ch = curl_init($supabaseBase . '/rest/v1/social_post_metrics?' . $built['query']);
    curl_setopt_array($ch, [
        CURLOPT_HTTPHEADER => array_merge($adminHeaders, ['Prefer: count=exact']),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 12,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_HEADERFUNCTION => static function ($curl, string $line) use (&$total): int {
            if (stripos($line, 'content-range:') === 0 && preg_match('#/(\d+)\s*$#', trim($line), $m)) {
                $total = (int) $m[1];
            }
            return strlen($line);
        },
    ]);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    $rows = is_string($body) ? json_decode($body, true) : null;
    if ($status === 416) {
        $rows = []; // page beyond the last row (filters shrank the list): an empty page, total from Content-Range
    } elseif (!in_array($status, [200, 206], true) || !is_array($rows)) {
        mfp_json(502, ['error' => 'Gagal memuat daftar konten']);
    }
    $rows = $normalizeStatePlatforms(['metrics' => $rows])['metrics'];
    mfp_json(200, [
        'success' => true,
        'rows' => $rows,
        'total' => $total ?? count($rows),
        'page' => $built['page'],
        'page_size' => $built['page_size'],
    ]);
}

if (!$canEdit) {
    mfp_json(403, ['error' => 'Only workspace owners, admins, or editors can modify social integrations']);
}

if ($action === 'save_connection') {
    $platform = strtolower(trim((string) ($request['platform'] ?? '')));
    if (!in_array($platform, ['youtube', 'instagram', 'tiktok', 'website'], true)) {
        mfp_json(400, ['error' => 'Unsupported platform']);
    }

    $displayName = trim((string) ($request['display_name'] ?? ucfirst($platform)));
    $handle = trim((string) ($request['handle'] ?? ''));
    $followers = max(0, (int) ($request['followers_count'] ?? 0));
    $publicConfig = is_array($request['config'] ?? null) ? $request['config'] : [];
    $newSecrets = is_array($request['secrets'] ?? null) ? $request['secrets'] : [];

    $probeError = null;
    $statusOverride = null;
    $syncedAt = null;
    if ($platform === 'website') {
        $rawSiteUrl = trim((string) ($publicConfig['site_url'] ?? $handle));
        $safeUrl = $validateSafeExternalUrl($rawSiteUrl);
        if ($safeUrl === null) {
            mfp_json(400, ['error' => 'Masukkan URL website publik yang valid (contoh: https://namadomain.com)']);
        }
        $publicConfig['site_url'] = $safeUrl;
        $publicConfig['site_token'] = $siteToken;
        $publicConfig['tracker_script'] = '<script defer src="' . $trackerScriptUrl . '" data-site="' . $siteToken . '"></script>';
        $parsedHost = (string) (parse_url($safeUrl, PHP_URL_HOST) ?? $safeUrl);
        if ($handle === '' || str_contains($handle, 'http')) {
            $handle = $parsedHost;
        }
        if ($displayName === '' || strtolower($displayName) === 'website') {
            $displayName = $parsedHost;
        }
        mfp_social_write_site_reg($storeDir, $siteToken, $workspaceId, $safeUrl, $displayName);
        $liveStats = mfp_social_read_live_web_stats($storeDir, $safeWsKey);
        $probe = mfp_social_probe_website($safeUrl, $siteToken, true);
        if (!$probe['script_detected'] && ($liveStats['total_pageviews'] > 0 || !empty($liveStats['last_hit_at']))) {
            $probe['script_detected'] = true;
        }
        mfp_social_write_live_web_probe($storeDir, $safeWsKey, $probe);
        $publicConfig['probe'] = $probe;
        $followers = max($followers, $liveStats['unique_visitors']);
        $statusOverride = $probe['online'] ? 'connected' : 'error';
        $probeError = $probe['online'] ? null : ($probe['error'] ?? ('HTTP ' . $probe['http_status']));
        $syncedAt = gmdate('c');
    }

    $allSecrets = $readJsonFile($secretsFile, []);
    $existingPlatformSecrets = is_array($allSecrets[$platform] ?? null) ? $allSecrets[$platform] : [];
    foreach ($newSecrets as $k => $v) {
        $trimmed = trim((string) $v);
        if ($trimmed !== '') {
            $existingPlatformSecrets[(string) $k] = $trimmed;
        }
    }
    $allSecrets[$platform] = $existingPlatformSecrets;
    $writeJsonFile($secretsFile, $allSecrets);

    $hasToken = count(array_filter($existingPlatformSecrets, fn($v) => trim((string) $v) !== '')) > 0
        || ($platform === 'youtube' && $defaultYouTubeKey !== '')
        || ($platform === 'instagram' && $hasServerIgDiscovery && $handle !== '');
    $status = $statusOverride ?? ($hasToken ? 'connected' : ($platform === 'tiktok' ? 'csv_only' : 'pending'));

    $conn = [
        'platform' => $platform,
        'display_name' => $displayName !== '' ? $displayName : ucfirst($platform),
        'handle' => $handle !== '' ? $handle : null,
        'status' => $status,
        'followers_count' => $followers,
        'config' => $publicConfig,
        'last_synced_at' => $syncedAt,
        'last_error' => $probeError,
        'created_by' => $user['id'],
    ];
    $persistConnection($conn);
    $logMsg = $platform === 'website'
        ? ("Monitoring {$publicConfig['site_url']} (" . ($probe['online'] ? "Online {$probe['http_status']} • {$probe['latency_ms']}ms" : ($probeError ?? 'Down')) . ')')
        : "Saved {$conn['display_name']} configuration";
    $appendLog($platform, $probeError !== null ? 'warning' : 'success', $logMsg, 0);

    $state = $loadSummaryState();
    mfp_json(200, [
        'success' => true,
        'db_ready' => $dbTablesReady,
        'connections' => $decorateConnections($state['connections']),
        'logs' => $state['logs'],
    ]);
}

if ($action === 'disconnect') {
    $platform = strtolower(trim((string) ($request['platform'] ?? '')));
    if (!in_array($platform, ['youtube', 'instagram', 'tiktok', 'website'], true)) {
        mfp_json(400, ['error' => 'Unsupported platform']);
    }

    $allSecrets = $readJsonFile($secretsFile, []);
    unset($allSecrets[$platform]);
    $writeJsonFile($secretsFile, $allSecrets);

    if ($platform === 'website') {
        foreach ([
            $storeDir . '/site_' . strtolower($siteToken) . '.json',
            $storeDir . '/web_stats_' . $safeWsKey . '.json',
            $storeDir . '/web_probe_' . $safeWsKey . '.json',
        ] as $cleanPath) {
            if (is_file($cleanPath)) {
                @unlink($cleanPath);
            }
        }
    }

    if ($dbTablesReady && $hasAdminDb) {
        mfp_curl('DELETE', $supabaseBase . '/rest/v1/social_connections?workspace_id=eq.' . rawurlencode($workspaceId) . '&platform=eq.' . rawurlencode($toDbPlatform($platform)), $adminHeaders);
    }
    $snap = $readJsonFile($snapshotFile, ['connections' => [], 'metrics' => [], 'mentions' => [], 'logs' => []]);
    $snap['connections'] = array_values(array_filter($snap['connections'], fn($c) => ($c['platform'] ?? '') !== $platform));
    $writeJsonFile($snapshotFile, $snap);

    $appendLog($platform, 'warning', "Disconnected {$platform} integration", 0);
    $state = $loadSummaryState();
    mfp_json(200, ['success' => true, 'connections' => $decorateConnections($state['connections']), 'logs' => $state['logs']]);
}


if ($action === 'test_connection' || $action === 'sync_platform' || $action === 'sync_all') {
    $syncLockHandle = null;
    if ($action !== 'test_connection') {
        $lockPath = $storeDir . '/sync_' . $safeWsKey . '.lock';
        $syncLockHandle = @fopen($lockPath, 'c+');
        if ($syncLockHandle !== false && !flock($syncLockHandle, LOCK_EX | LOCK_NB)) {
            fclose($syncLockHandle);
            mfp_json(429, ['error' => 'Sinkronisasi untuk workspace ini sedang berjalan. Tunggu beberapa detik lalu muat ulang.']);
        }
    }

    $state = $loadSummaryState();
    $secrets = $readJsonFile($secretsFile, []);
    $targetPlatforms = $action === 'sync_all'
        ? array_values(array_unique(array_filter(array_map(fn($c) => (string) ($c['platform'] ?? ''), $state['connections']))))
        : [strtolower(trim((string) ($request['platform'] ?? '')))];

    if (empty($targetPlatforms)) {
        mfp_json(400, ['error' => 'Belum ada platform yang dikonfigurasi untuk disinkronkan.']);
    }

    $needsTaskLinks = count(array_intersect($targetPlatforms, ['youtube', 'instagram', 'tiktok'])) > 0;
    $sharedTaskLinks = $needsTaskLinks ? $fetchWorkspaceTaskLinks() : [];

    $results = [];
    foreach ($targetPlatforms as $plat) {
        if (!in_array($plat, ['youtube', 'instagram', 'tiktok', 'website'], true)) continue;
        $conn = null;
        foreach ($state['connections'] as $c) {
            if (($c['platform'] ?? '') === $plat) { $conn = $c; break; }
        }
        $conn = $conn ?? ['platform' => $plat, 'display_name' => ucfirst($plat), 'config' => []];
        if (!empty($request['config']) && is_array($request['config']) && $action === 'test_connection') {
            $conn['config'] = array_merge(is_array($conn['config'] ?? null) ? $conn['config'] : [], $request['config']);
        }
        if (!empty($request['handle']) && $action === 'test_connection') {
            $conn['handle'] = (string) $request['handle'];
        }
        $sec = is_array($secrets[$plat] ?? null) ? $secrets[$plat] : [];
        if (!empty($request['secrets']) && is_array($request['secrets']) && $action === 'test_connection') {
            foreach ($request['secrets'] as $sk => $sv) {
                if (trim((string) $sv) !== '') $sec[(string) $sk] = trim((string) $sv);
            }
        }

        try {
            @set_time_limit(115);
            $GLOBALS['MFP_SYNC_BUDGET'] = 75; // fastcgi_read_timeout is 120 s; unfinished comments continue on the next sync
            $isTestOnly = ($action === 'test_connection');
            $taskLinks = in_array($plat, ['youtube', 'instagram', 'tiktok'], true) ? $sharedTaskLinks : [];
            $syncOut = match ($plat) {
                'youtube' => mfp_social_sync_youtube($conn, $sec, $defaultYouTubeKey, $taskLinks, $isTestOnly, $storeDir . '/igstate_' . $safeWsKey . '.json'),
                'instagram' => mfp_social_sync_instagram($conn, $sec, $taskLinks, [
                    'ig_token' => $defaultIgToken,
                    'ig_user_id' => $defaultIgUserId,
                    'state_file' => $storeDir . '/igstate_' . $safeWsKey . '.json',
                ]),
                'tiktok' => mfp_social_sync_tiktok($conn, $sec, $taskLinks),
                'website' => mfp_social_sync_website($conn, $storeDir, $safeWsKey, $workspaceId, $siteToken, $isTestOnly),
            };
            if ($action !== 'test_connection') {
                mfp_social_persist_bundle([
                    'db_ready' => ($dbTablesReady && $hasAdminDb),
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
                        'summary' => $syncOut['summary'],
                        'items_synced' => count($syncOut['metrics']),
                        'created_by' => $user['id'],
                    ],
                    'delta_only' => true,
                    'push_conn_to_db' => true,
                    'push_log_to_db' => true,
                ]);
            }
            $results[$plat] = ['ok' => true, 'summary' => $syncOut['summary'], 'connection' => $syncOut['connection']];
        } catch (Throwable $e) {
            $errMsg = $e->getMessage();
            if ($action !== 'test_connection') {
                $conn['status'] = ($plat === 'tiktok' && empty($sec['access_token'])) ? 'csv_only' : 'error';
                $conn['last_error'] = $errMsg;
                $persistConnection($conn);
                $appendLog($plat, 'error', $errMsg, 0);
            }
            $results[$plat] = ['ok' => false, 'error' => $errMsg];
        }
    }

    $freshState = $scopeListsToPeriod($loadState());
    if (isset($syncLockHandle) && is_resource($syncLockHandle)) {
        flock($syncLockHandle, LOCK_UN);
        fclose($syncLockHandle);
    }
    mfp_json(200, [
        'success' => true,
        'results' => $results,
        'connections' => $decorateConnections($freshState['connections']),
        'metrics' => $freshState['metrics'],
        'mentions' => $freshState['mentions'],
        'logs' => $freshState['logs'],
        'period_days' => $freshState['period_days'],
        'totals' => $freshState['totals'],
    ]);
}

if ($action === 'import_csv') {
    $platform = strtolower(trim((string) ($request['platform'] ?? 'instagram')));
    if (!in_array($platform, ['youtube', 'instagram', 'tiktok', 'website', 'facebook'], true)) {
        mfp_json(400, ['error' => 'Invalid platform']);
    }
    $rows = is_array($request['rows'] ?? null) ? $request['rows'] : [];
    if (empty($rows) || count($rows) > 200) {
        mfp_json(400, ['error' => 'Provide between 1 and 200 metric rows']);
    }

    $taskLinks = $fetchWorkspaceTaskLinks();
    $linkByUrl = [];
    foreach ($taskLinks as $tl) {
        $u = rtrim(strtolower((string) ($tl['url'] ?? '')), '/');
        if ($u !== '') $linkByUrl[$u] = $tl;
    }

    $campaignIdOverride = trim((string) ($request['campaign_id'] ?? ''));
    $validCampaignId = preg_match('/^[0-9a-f-]{36}$/i', $campaignIdOverride) ? $campaignIdOverride : null;

    $metrics = [];
    foreach ($rows as $idx => $r) {
        if (!is_array($r)) continue;
        $title = trim((string) ($r['title'] ?? ''));
        if ($title === '') $title = ucfirst($platform) . ' Post #' . ($idx + 1);
        $postUrl = trim((string) ($r['post_url'] ?? ''));
        $extId = trim((string) ($r['external_post_id'] ?? ''));
        if ($extId === '') {
            $extId = $postUrl !== '' ? 'csv_' . md5($postUrl) : 'csv_' . md5($title . '_' . ($r['published_at'] ?? $idx));
        }
        $views = max(0, (int) ($r['views'] ?? 0));
        $reach = max($views, (int) ($r['reach'] ?? 0));
        $likes = max(0, (int) ($r['likes'] ?? 0));
        $comments = max(0, (int) ($r['comments'] ?? 0));
        $shares = max(0, (int) ($r['shares'] ?? 0));
        $saves = max(0, (int) ($r['saves'] ?? 0));
        $clicks = max(0, (int) ($r['clicks'] ?? 0));
        $inter = $likes + $comments + $shares + $saves;
        $denom = mfp_social_er_denominator($inter, $reach, $views, 0);
        $er = isset($r['engagement_rate']) && is_numeric($r['engagement_rate'])
            ? round((float) $r['engagement_rate'], 2)
            : ($denom > 0 ? round(($inter / $denom) * 100, 2) : 0.0);

        $linked = $postUrl !== '' ? ($linkByUrl[rtrim(strtolower($postUrl), '/')] ?? null) : null;
        $metrics[] = [
            'platform' => $platform,
            'external_post_id' => mfp_substr($extId, 0, 120),
            'post_url' => $postUrl !== '' ? $postUrl : null,
            'title' => mfp_substr($title, 0, 180),
            'format' => mfp_substr(trim((string) ($r['format'] ?? 'Post')) ?: 'Post', 0, 40),
            'published_at' => !empty($r['published_at']) ? (string) $r['published_at'] : gmdate('c'),
            'views' => $views,
            'reach' => $reach,
            'likes' => $likes,
            'comments' => $comments,
            'shares' => $shares,
            'saves' => $saves,
            'clicks' => $clicks,
            'engagement_rate' => $er,
            'campaign_id' => $linked['content_tasks']['campaign_id'] ?? $validCampaignId,
            'task_id' => $linked['task_id'] ?? null,
            'media_link_id' => $linked['id'] ?? null,
            'source' => 'csv',
        ];
    }

    $persistMetrics($metrics);
    @unlink(mfp_social_cache_path($snapshotFile, 'metrics')); // CSV rows may overwrite existing rows: re-read once
    @unlink(dirname($snapshotFile) . '/reconcile_' . basename($snapshotFile)); // let the next sync tidy duplicates
    // A CSV row for a post the API already tracks is the same post: keep the API row, drop the CSV copy.
    $apiDup = mfp_social_reconcile_posts([
        'platform' => $platform,
        'keep_ids' => null,
        'db_ready' => ($dbTablesReady && $hasAdminDb), 'supabase_base' => $supabaseBase, 'json_admin_headers' => $jsonAdminHeaders,
        'workspace_id' => $workspaceId, 'snapshot_file' => $snapshotFile,
    ]);

    $state = $loadSummaryState();
    $existingConn = null;
    foreach ($state['connections'] as $c) {
        if (($c['platform'] ?? '') === $platform) { $existingConn = $c; break; }
    }
    if ($existingConn === null) {
        $persistConnection([
            'platform' => $platform,
            'display_name' => ucfirst($platform) . ' (CSV)',
            'handle' => 'CSV Snapshot',
            'status' => 'csv_only',
            'followers_count' => 0,
            'config' => [],
            'last_synced_at' => gmdate('c'),
            'last_error' => null,
            'created_by' => $user['id'],
        ]);
    } else {
        $existingConn['last_synced_at'] = gmdate('c');
        $persistConnection($existingConn);
    }

    $appendLog($platform, 'success', "Imported " . count($metrics) . " {$platform} rows from CSV", count($metrics));
    $freshState = $loadState();
    if (isset($syncLockHandle) && is_resource($syncLockHandle)) {
        flock($syncLockHandle, LOCK_UN);
        fclose($syncLockHandle);
    }
    mfp_json(200, [
        'success' => true,
        'imported' => count($metrics),
        'connections' => $decorateConnections($freshState['connections']),
        'logs' => $freshState['logs'],
    ]);
}

if ($action === 'link_mention_task') {
    $mentionId = trim((string) ($request['mention_id'] ?? ''));
    $taskId = trim((string) ($request['task_id'] ?? ''));
    if ($mentionId === '' || !preg_match('/^[0-9a-f-]{36}$/i', $taskId)) {
        mfp_json(400, ['error' => 'Invalid mention or task identifier']);
    }

    if ($dbTablesReady && $hasAdminDb) {
        mfp_curl('PATCH', $supabaseBase . '/rest/v1/social_mentions?id=eq.' . rawurlencode($mentionId) . '&workspace_id=eq.' . rawurlencode($workspaceId), $jsonAdminHeaders, json_encode(['linked_task_id' => $taskId]));
    }
    mfp_social_cache_patch_row(mfp_social_cache_path($snapshotFile, 'mentions'), $mentionId, ['linked_task_id' => $taskId]);
    $snap = $readJsonFile($snapshotFile, ['connections' => [], 'metrics' => [], 'mentions' => [], 'logs' => []]);
    foreach ($snap['mentions'] as $i => $m) {
        if (($m['id'] ?? '') === $mentionId || ($m['external_comment_id'] ?? '') === $mentionId) {
            $snap['mentions'][$i]['linked_task_id'] = $taskId;
        }
    }
    $writeJsonFile($snapshotFile, $snap);
    mfp_json(200, ['success' => true]);
}

mfp_json(400, ['error' => 'Unknown action']);
