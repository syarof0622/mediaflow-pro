<?php
declare(strict_types=1);

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Max-Age: 86400');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    exit;
}

$ua = strtolower((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''));
if ($ua === '' || preg_match('/bot|crawl|spider|slurp|wget|curl|python-requests|go-http-client|headlesschrome|pingdom|uptime/i', $ua)) {
    http_response_code(204);
    exit;
}

$raw = (string) file_get_contents('php://input');
if ($raw === '' || strlen($raw) > 8192) {
    http_response_code(400);
    exit;
}

$data = json_decode($raw, true);
if (!is_array($data)) {
    http_response_code(400);
    exit;
}

$siteToken = trim((string) ($data['site'] ?? ''));
if (!preg_match('/^mfp_[a-f0-9]{24}$/i', $siteToken)) {
    http_response_code(400);
    exit;
}

$storeDir = dirname(__DIR__) . '/cache/social-monitoring';
$siteFile = $storeDir . '/site_' . strtolower($siteToken) . '.json';
if (!is_file($siteFile)) {
    http_response_code(404);
    exit;
}

$siteMeta = json_decode((string) @file_get_contents($siteFile), true);
if (!is_array($siteMeta) || empty($siteMeta['workspace_id'])) {
    http_response_code(404);
    exit;
}

$workspaceId = strtolower(trim((string) $siteMeta['workspace_id']));
$allowedHost = strtolower(trim((string) ($siteMeta['allowed_host'] ?? '')));
$siteUrl = rtrim((string) ($siteMeta['site_url'] ?? ''), '/');

// Validate request Origin/Referer matches the configured monitored website host
$sourceUrl = trim((string) ($_SERVER['HTTP_ORIGIN'] ?? ($_SERVER['HTTP_REFERER'] ?? '')));
if ($allowedHost !== '') {
    if ($sourceUrl === '') {
        http_response_code(403);
        exit;
    }
    $reqHost = strtolower((string) (parse_url($sourceUrl, PHP_URL_HOST) ?? ''));
    $reqBare = preg_replace('/^www\./', '', $reqHost);
    $allowedBare = preg_replace('/^www\./', '', $allowedHost);
    $hostMatches = (
        $reqHost === $allowedHost ||
        $reqBare === $allowedBare ||
        ($reqBare !== '' && $allowedBare !== '' && str_ends_with($reqBare, '.' . $allowedBare))
    );
    if (!$hostMatches) {
        http_response_code(403);
        exit;
    }
}

// Lightweight per-IP per-site rate limit (max 120 events/min) to block tracker flooding
$ip = (string) ($_SERVER['HTTP_CF_CONNECTING_IP'] ?? ($_SERVER['REMOTE_ADDR'] ?? 'unknown'));
$rlDir = $storeDir . '/rl';
if (!is_dir($rlDir)) {
    @mkdir($rlDir, 0750, true);
}
$rlKey = hash('sha256', strtolower($siteToken) . '|' . $ip);
$rlFile = $rlDir . '/' . $rlKey . '.json';
$rlHandle = @fopen($rlFile, 'c+');
if ($rlHandle !== false && flock($rlHandle, LOCK_EX)) {
    $rlNow = time();
    $rlRaw = stream_get_contents($rlHandle);
    $rlData = is_string($rlRaw) ? json_decode($rlRaw, true) : null;
    if (!is_array($rlData) || (int) ($rlData['reset_at'] ?? 0) <= $rlNow) {
        $rlData = ['count' => 1, 'reset_at' => $rlNow + 60];
    } else {
        $rlData['count'] = (int) ($rlData['count'] ?? 0) + 1;
    }
    ftruncate($rlHandle, 0);
    rewind($rlHandle);
    fwrite($rlHandle, json_encode($rlData));
    fflush($rlHandle);
    flock($rlHandle, LOCK_UN);
    fclose($rlHandle);
    if ((int) $rlData['count'] > 120) {
        http_response_code(429);
        exit;
    }
} elseif ($rlHandle !== false) {
    fclose($rlHandle);
}

$event = strtolower(trim((string) ($data['event'] ?? 'pageview')));
if (!in_array($event, ['pageview', 'ping'], true)) {
    $event = 'pageview';
}

$rawPath = trim((string) ($data['path'] ?? '/'));
$parsedPath = parse_url($rawPath, PHP_URL_PATH);
$cleanPath = is_string($parsedPath) && $parsedPath !== '' ? $parsedPath : '/';
$cleanPath = '/' . ltrim($cleanPath, '/');
if (strlen($cleanPath) > 200) {
    $cleanPath = substr($cleanPath, 0, 200);
}

$utmSource = preg_replace('/[^a-zA-Z0-9._-]/', '', substr(trim((string) ($data['utm_source'] ?? '')), 0, 60));
$utmCampaign = preg_replace('/[^a-zA-Z0-9._-]/', '', substr(trim((string) ($data['utm_campaign'] ?? '')), 0, 80));
$title = trim((string) ($data['title'] ?? ''));
if (strlen($title) > 120) {
    $title = substr($title, 0, 120);
}

$sidRaw = preg_replace('/[^a-zA-Z0-9_-]/', '', trim((string) ($data['sid'] ?? '')));
$ipSalt = gmdate('Y-m-d');
$ip = (string) ($_SERVER['HTTP_CF_CONNECTING_IP'] ?? ($_SERVER['REMOTE_ADDR'] ?? ''));
$visitorHash = substr(hash('sha256', $workspaceId . '|' . $ipSalt . '|' . $ip . '|' . $sidRaw), 0, 16);
$sessionKey = $sidRaw !== '' ? $sidRaw : $visitorHash;

$now = time();
$statsFile = $storeDir . '/web_stats_' . $workspaceId . '.json';
$handle = @fopen($statsFile, 'c+');
if ($handle === false || !flock($handle, LOCK_EX)) {
    http_response_code(204);
    exit;
}

$existingRaw = stream_get_contents($handle);
$stats = is_string($existingRaw) ? json_decode($existingRaw, true) : null;
if (!is_array($stats)) {
    $stats = [
        'total_pageviews' => 0,
        'visitors' => [],
        'active_sessions' => [],
        'paths' => [],
        'last_hit_at' => null,
        'last_db_push_at' => 0,
    ];
}

// Prune active sessions older than 5 minutes (real-time window)
$active = is_array($stats['active_sessions'] ?? null) ? $stats['active_sessions'] : [];
foreach ($active as $k => $ts) {
    if ((int) $ts < ($now - 300)) {
        unset($active[$k]);
    }
}
$active[$sessionKey] = $now;
$stats['active_sessions'] = $active;

// Prune visitor hashes older than 30 days
$visitors = is_array($stats['visitors'] ?? null) ? $stats['visitors'] : [];
$cutoff30d = $now - (30 * 86400);
foreach ($visitors as $vh => $ts) {
    if ((int) $ts < $cutoff30d) {
        unset($visitors[$vh]);
    }
}
$visitors[$visitorHash] = $now;
if (count($visitors) > 5000) {
    arsort($visitors);
    $visitors = array_slice($visitors, 0, 5000, true);
}
$stats['visitors'] = $visitors;
$stats['last_hit_at'] = gmdate('c', $now);

$pathKey = $cleanPath . ($utmCampaign !== '' ? '?utm_campaign=' . $utmCampaign : '');
if ($event === 'pageview') {
    $stats['total_pageviews'] = (int) ($stats['total_pageviews'] ?? 0) + 1;
    $paths = is_array($stats['paths'] ?? null) ? $stats['paths'] : [];
    $entry = is_array($paths[$pathKey] ?? null) ? $paths[$pathKey] : [
        'path' => $pathKey,
        'clean_path' => $cleanPath,
        'title' => $title !== '' ? $title : $cleanPath,
        'views' => 0,
        'visitor_hashes' => [],
        'utm_source' => $utmSource,
        'utm_campaign' => $utmCampaign,
        'last_hit_at' => gmdate('c', $now),
    ];
    $entry['views'] = (int) ($entry['views'] ?? 0) + 1;
    if ($title !== '') {
        $entry['title'] = $title;
    }
    if ($utmSource !== '') {
        $entry['utm_source'] = $utmSource;
    }
    if ($utmCampaign !== '') {
        $entry['utm_campaign'] = $utmCampaign;
    }
    $entry['last_hit_at'] = gmdate('c', $now);
    $vhMap = is_array($entry['visitor_hashes'] ?? null) ? $entry['visitor_hashes'] : [];
    $vhMap[$visitorHash] = $now;
    if (count($vhMap) > 2000) {
        arsort($vhMap);
        $vhMap = array_slice($vhMap, 0, 2000, true);
    }
    $entry['visitor_hashes'] = $vhMap;
    $paths[$pathKey] = $entry;

    if (count($paths) > 80) {
        uasort($paths, static fn($a, $b) => ((int) ($b['views'] ?? 0)) <=> ((int) ($a['views'] ?? 0)));
        $paths = array_slice($paths, 0, 80, true);
    }
    $stats['paths'] = $paths;
}

$shouldPushDb = ($now - (int) ($stats['last_db_push_at'] ?? 0)) >= 15;
if ($shouldPushDb) {
    $stats['last_db_push_at'] = $now;
}

ftruncate($handle, 0);
rewind($handle);
fwrite($handle, json_encode($stats, JSON_UNESCAPED_SLASHES));
fflush($handle);
flock($handle, LOCK_UN);
fclose($handle);

// Flush 204 response to browser immediately if supported before background Supabase sync
http_response_code(204);
if (function_exists('fastcgi_finish_request')) {
    fastcgi_finish_request();
}

// Throttled background sync to Supabase (max once every 15s per workspace)
if ($shouldPushDb && ($event === 'pageview' || count($active) > 0)) {
    $runtimePath = dirname(__DIR__) . '/config/runtime-config.json';
    $privatePath = dirname(__DIR__) . '/config/storage-config.php';
    $runtime = is_file($runtimePath) ? json_decode((string) file_get_contents($runtimePath), true) : null;
    if (!defined('MFP_INTERNAL')) define('MFP_INTERNAL', true);
    $private = is_file($privatePath) ? require $privatePath : [];
    $supabaseBase = is_array($runtime) ? rtrim((string) ($runtime['SUPABASE_URL'] ?? ''), '/') : '';
    $serviceKey = is_array($private) ? (string) ($private['SUPABASE_SERVICE_ROLE_KEY'] ?? '') : '';

    if ($supabaseBase !== '' && $serviceKey !== '' && function_exists('curl_init')) {
        $headers = [
            'apikey: ' . $serviceKey,
            'Authorization: Bearer ' . $serviceKey,
            'Accept: application/json',
            'Content-Type: application/json',
            'Prefer: resolution=merge-duplicates,return=minimal',
        ];
        $visitorTotal = count($stats['visitors']);
        $activeCount = count($stats['active_sessions']);
        $pathsList = is_array($stats['paths'] ?? null) ? array_values($stats['paths']) : [];
        usort($pathsList, static fn($a, $b) => ((int) ($b['views'] ?? 0)) <=> ((int) ($a['views'] ?? 0)));
        $topPaths = array_slice($pathsList, 0, 25);

        $dbMetrics = [];
        foreach ($topPaths as $row) {
            $views = max(0, (int) ($row['views'] ?? 0));
            $uniq = max(0, count(is_array($row['visitor_hashes'] ?? null) ? $row['visitor_hashes'] : []));
            $pathStr = (string) ($row['path'] ?? '/');
            $fullUrl = $siteUrl !== '' ? $siteUrl . $pathStr : $pathStr;
            $labelTitle = trim((string) ($row['title'] ?? '')) ?: $pathStr;
            if (!empty($row['utm_campaign'])) {
                $labelTitle = '[' . $row['utm_campaign'] . '] ' . $labelTitle;
            }
            $dbMetrics[] = [
                'workspace_id' => $workspaceId,
                'platform' => 'umami', // DB slot compatibility while UI/API present Website Tracker
                'external_post_id' => 'web_' . md5($pathStr),
                'post_url' => $fullUrl,
                'title' => substr($labelTitle, 0, 140),
                'format' => !empty($row['utm_campaign']) || !empty($row['utm_source']) ? 'UTM Link' : 'Web Page',
                'published_at' => (string) ($row['last_hit_at'] ?? gmdate('c', $now)),
                'views' => $views,
                'reach' => max($uniq, $views),
                'likes' => 0,
                'comments' => 0,
                'shares' => 0,
                'saves' => 0,
                'clicks' => $views,
                'engagement_rate' => $visitorTotal > 0 ? round(min(100, ($views / $visitorTotal) * 100), 2) : 0.0,
                'source' => 'api',
                'synced_at' => gmdate('c', $now),
            ];
        }

        if ($dbMetrics !== []) {
            $ch = curl_init($supabaseBase . '/rest/v1/social_post_metrics?on_conflict=workspace_id,platform,external_post_id');
            curl_setopt_array($ch, [
                CURLOPT_CUSTOMREQUEST => 'POST',
                CURLOPT_HTTPHEADER => $headers,
                CURLOPT_POSTFIELDS => json_encode($dbMetrics, JSON_UNESCAPED_SLASHES),
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 5,
            ]);
            @curl_exec($ch);
            @curl_close($ch);
        }

        // Update visitors count on social_connections row
        $connPatch = json_encode([
            'followers_count' => $visitorTotal,
            'last_synced_at' => gmdate('c', $now),
            'updated_at' => gmdate('c', $now),
        ]);
        $ch2 = curl_init(
            $supabaseBase . '/rest/v1/social_connections?workspace_id=eq.' . rawurlencode($workspaceId) . '&platform=eq.umami'
        );
        curl_setopt_array($ch2, [
            CURLOPT_CUSTOMREQUEST => 'PATCH',
            CURLOPT_HTTPHEADER => [
                'apikey: ' . $serviceKey,
                'Authorization: Bearer ' . $serviceKey,
                'Content-Type: application/json',
                'Prefer: return=minimal',
            ],
            CURLOPT_POSTFIELDS => $connPatch,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 4,
        ]);
        @curl_exec($ch2);
        @curl_close($ch2);
    }
}
