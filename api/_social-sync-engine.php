<?php
declare(strict_types=1);

/**
 * Shared social monitoring sync & probe engine used by both HTTP (api/social-sync.php)
 * and CLI background cron (api/social-auto-sync.php).
 *
 * Designed for minimal Supabase egress:
 * - Uses Prefer: return=minimal on upserts
 * - Compares against local JSON snapshot and pushes ONLY changed/new rows
 * - Stores live 5-minute website probes & visitor stats in local NVMe JSON files
 */

function mfp_social_store_dir(): string {
    return mfp_ensure_cache_dir('social-monitoring');
}

function mfp_social_read_json(string $path, array $default = []): array {
    if (!is_file($path)) return $default;
    $raw = @file_get_contents($path);
    $parsed = is_string($raw) ? json_decode($raw, true) : null;
    return is_array($parsed) ? $parsed : $default;
}

/**
 * JSON for storage and Supabase bodies. A single broken character (or NaN) in one comment must not make the whole
 * batch fail: json_encode() would return false, the sync would abort and the local cache would never be written
 * (so every page view re-downloaded everything from Supabase).
 */
function mfp_social_json(mixed $data, int $flags = 0): string {
    $encoded = json_encode($data, $flags | JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR);
    return is_string($encoded) ? $encoded : '[]';
}

function mfp_social_write_json(string $path, array $data): void {
    $tmp = $path . '.tmp.' . bin2hex(random_bytes(4));
    $encoded = mfp_social_json($data, JSON_UNESCAPED_SLASHES);
    if ($encoded !== false && @file_put_contents($tmp, $encoded) !== false) {
        @chmod($tmp, 0640);
        @rename($tmp, $path);
    }
}

function mfp_social_to_db_platform(string $p): string {
    return $p === 'website' ? 'umami' : $p;
}

function mfp_social_from_db_platform(string $p): string {
    return $p === 'umami' ? 'website' : $p;
}

function mfp_social_normalize_state_platforms(array $state): array {
    foreach (['connections', 'metrics', 'mentions', 'logs'] as $bucket) {
        if (!isset($state[$bucket]) || !is_array($state[$bucket])) {
            $state[$bucket] = [];
            continue;
        }
        foreach ($state[$bucket] as $i => $row) {
            if (is_array($row) && isset($row['platform'])) {
                $state[$bucket][$i]['platform'] = mfp_social_from_db_platform((string) $row['platform']);
            }
        }
    }
    return $state;
}

/**
 * Builds the PostgREST query string for ONE page of social_post_metrics (pure: no I/O).
 * Only the page the user opened is fetched; filters are applied in the database.
 * Every client value is whitelisted or percent-encoded, so nothing can alter the query structure.
 *
 * Request keys: page, page_size (1-200), platform, format, since (ISO date), q, campaign_ids[] (UUIDs).
 */
function mfp_social_posts_query(string $workspaceId, array $req): array {
    $pageSize = max(1, min(200, (int) ($req['page_size'] ?? 10)));
    $page = max(1, min(100000, (int) ($req['page'] ?? 1)));
    $offset = ($page - 1) * $pageSize;
    $uuid = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';

    $select = 'id,campaign_id,task_id,platform,post_url,title,format,published_at,views,reach,likes,comments,shares,saves,clicks,engagement_rate,source';
    $q = ['select=' . $select, 'workspace_id=eq.' . rawurlencode($workspaceId)];

    $platform = strtolower(trim((string) ($req['platform'] ?? 'all')));
    if (in_array($platform, ['youtube', 'instagram', 'tiktok', 'website', 'facebook'], true)) {
        $q[] = 'platform=eq.' . rawurlencode(mfp_social_to_db_platform($platform));
    }

    $orGroups = [];

    $format = trim((string) ($req['format'] ?? 'all'));
    if ($format !== '' && strtolower($format) !== 'all') {
        $format = mb_substr($format, 0, 40);
        if (strtolower($format) === 'post') {
            $orGroups[] = 'or(format.is.null,format.ilike.post)';
        } else {
            $q[] = 'format=ilike.' . rawurlencode(str_replace(['*', '%', '_'], ['', '', '\\_'], $format));
        }
    }

    $since = trim((string) ($req['since'] ?? ''));
    if ($since !== '' && ($ts = strtotime($since)) !== false) {
        // posts without a published_at date are kept, same as the dashboard's own date filter
        $orGroups[] = 'or(published_at.gte.' . gmdate('Y-m-d\TH:i:s\Z', $ts) . ',published_at.is.null)';
    }

    $search = trim((string) ($req['q'] ?? ''));
    if ($search !== '') {
        $search = trim(preg_replace('/[,()*%\\\\:"\'\x00-\x1f]+/u', ' ', mb_substr($search, 0, 80)) ?? '');
        if ($search !== '') {
            $conds = ['title.ilike.*' . $search . '*', 'format.ilike.*' . $search . '*'];
            $ids = [];
            foreach ((array) ($req['campaign_ids'] ?? []) as $cid) {
                if (is_string($cid) && preg_match($uuid, $cid) && count($ids) < 25) $ids[] = strtolower($cid);
            }
            if ($ids) $conds[] = 'campaign_id.in.(' . implode(',', $ids) . ')';
            $orGroups[] = 'or(' . implode(',', $conds) . ')';
        }
    }

    if (count($orGroups) === 1) {
        // Strip leading "or" since top-level PostgREST parameter is `or=(...)`
        $q[] = 'or=' . rawurlencode(substr($orGroups[0], 2));
    } elseif (count($orGroups) > 1) {
        // Combine multiple OR groups with top-level `and=(or(...),or(...))` so PostgREST never drops earlier OR filters
        $q[] = 'and=' . rawurlencode('(' . implode(',', $orGroups) . ')');
    }

    $q[] = 'order=published_at.desc.nullslast,id.asc';
    $q[] = 'limit=' . $pageSize;
    $q[] = 'offset=' . $offset;
    return ['query' => implode('&', $q), 'page' => $page, 'page_size' => $pageSize];
}

function mfp_social_site_token(string $workspaceId, string $serviceKey = ''): string {
    $secret = $serviceKey !== '' ? $serviceKey : __DIR__;
    return 'mfp_' . substr(hash_hmac('sha256', strtolower($workspaceId), $secret), 0, 24);
}

function mfp_social_tracker_script(string $siteToken): string {
    $src = mfp_public_origin() . '/api/web-tracker.js';
    return '<script defer src="' . htmlspecialchars($src, ENT_QUOTES, 'UTF-8') . '" data-site="' . htmlspecialchars($siteToken, ENT_QUOTES, 'UTF-8') . '"></script>';
}

function mfp_social_validate_external_url(string $url): ?string {
    $trimmed = trim($url);
    if ($trimmed === '') return null;
    if (!preg_match('#^https?://#i', $trimmed)) {
        $trimmed = 'https://' . $trimmed;
    }
    $parts = parse_url($trimmed);
    if (!is_array($parts)) return null;
    $scheme = strtolower((string) ($parts['scheme'] ?? ''));
    $host = strtolower((string) ($parts['host'] ?? ''));
    if (!in_array($scheme, ['https', 'http'], true) || $host === '' || !str_contains($host, '.')) return null;
    if ($host === 'localhost' || str_ends_with($host, '.local') || str_ends_with($host, '.internal')) {
        return null;
    }
    if (filter_var($host, FILTER_VALIDATE_IP)) {
        if (!filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            return null;
        }
    } else {
        $resolvedIps = @gethostbynamel($host);
        if (is_array($resolvedIps) && $resolvedIps !== []) {
            foreach ($resolvedIps as $ip) {
                if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                    return null;
                }
            }
        }
    }
    return rtrim($trimmed, '/');
}

function mfp_social_write_site_reg(string $storeDir, string $siteToken, string $workspaceId, string $siteUrl, string $displayName): void {
    $host = strtolower((string) (parse_url($siteUrl, PHP_URL_HOST) ?? ''));
    $siteFile = $storeDir . '/site_' . strtolower($siteToken) . '.json';
    mfp_social_write_json($siteFile, [
        'site_token' => $siteToken,
        'workspace_id' => strtolower($workspaceId),
        'site_url' => rtrim($siteUrl, '/'),
        'allowed_host' => $host,
        'display_name' => $displayName,
        'updated_at' => gmdate('c'),
    ]);
}

function mfp_social_read_live_web_stats(string $storeDir, string $wsKey): array {
    $statsFile = $storeDir . '/web_stats_' . strtolower($wsKey) . '.json';
    $stats = mfp_social_read_json($statsFile, []);
    $now = time();
    $activeRaw = is_array($stats['active_sessions'] ?? null) ? $stats['active_sessions'] : [];
    $activeCount = 0;
    foreach ($activeRaw as $ts) {
        if ((int) $ts >= ($now - 300)) {
            $activeCount++;
        }
    }
    $visitorsRaw = is_array($stats['visitors'] ?? null) ? $stats['visitors'] : [];
    $cutoff30d = $now - (30 * 86400);
    $uniqueCount = 0;
    foreach ($visitorsRaw as $ts) {
        if ((int) $ts >= $cutoff30d) {
            $uniqueCount++;
        }
    }
    return [
        'active_visitors' => $activeCount,
        'unique_visitors' => $uniqueCount,
        'total_pageviews' => max(0, (int) ($stats['total_pageviews'] ?? 0)),
        'last_hit_at' => $stats['last_hit_at'] ?? null,
        'paths' => is_array($stats['paths'] ?? null) ? $stats['paths'] : [],
    ];
}

function mfp_social_write_live_web_probe(string $storeDir, string $wsKey, array $probe): void {
    $path = $storeDir . '/web_probe_' . strtolower($wsKey) . '.json';
    mfp_social_write_json($path, $probe);
}

function mfp_social_read_live_web_probe(string $storeDir, string $wsKey): ?array {
    $path = $storeDir . '/web_probe_' . strtolower($wsKey) . '.json';
    if (!is_file($path)) return null;
    $data = mfp_social_read_json($path, []);
    return !empty($data['checked_at']) ? $data : null;
}

function mfp_social_safe_fetch_url(string $startUrl, array $headers, int $connectTimeout = 5, int $timeout = 8, int $maxRedirects = 4): array {
    $currentUrl = mfp_social_validate_external_url($startUrl);
    if ($currentUrl === null) {
        return ['body' => '', 'errno' => 1, 'error' => 'URL tidak valid atau mengarah ke jaringan internal', 'http_status' => 0, 'total_time' => 0.0, 'effective_url' => $startUrl];
    }

    $totalTime = 0.0;
    for ($hop = 0; $hop <= $maxRedirects; $hop++) {
        $redirectLocation = '';
        $ch = curl_init($currentUrl);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_ENCODING => '',
            CURLOPT_CONNECTTIMEOUT => $connectTimeout,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_USERAGENT => 'MediaFlowPro-Monitor/1.0',
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_HEADERFUNCTION => static function ($ch, string $headerLine) use (&$redirectLocation): int {
                if (stripos($headerLine, 'Location:') === 0) {
                    $redirectLocation = trim(substr($headerLine, 9));
                }
                return strlen($headerLine);
            },
        ]);
        $body = curl_exec($ch);
        $errno = curl_errno($ch);
        $err = curl_error($ch);
        $httpStatus = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $totalTime += (float) curl_getinfo($ch, CURLINFO_TOTAL_TIME);
        curl_close($ch);

        if ($errno === 0 && in_array($httpStatus, [301, 302, 303, 307, 308], true) && $redirectLocation !== '' && $hop < $maxRedirects) {
            if (str_starts_with($redirectLocation, '//')) {
                $scheme = parse_url($currentUrl, PHP_URL_SCHEME) ?: 'https';
                $nextRaw = $scheme . ':' . $redirectLocation;
            } elseif (!preg_match('#^https?://#i', $redirectLocation)) {
                $parts = parse_url($currentUrl);
                $base = ($parts['scheme'] ?? 'https') . '://' . ($parts['host'] ?? '') . (isset($parts['port']) ? ':' . $parts['port'] : '');
                $nextRaw = $base . '/' . ltrim($redirectLocation, '/');
            } else {
                $nextRaw = $redirectLocation;
            }
            $validatedNext = mfp_social_validate_external_url($nextRaw);
            if ($validatedNext === null) {
                return ['body' => '', 'errno' => 1, 'error' => 'Redirect ke alamat internal diblokir', 'http_status' => 0, 'total_time' => $totalTime, 'effective_url' => $currentUrl];
            }
            $currentUrl = $validatedNext;
            continue;
        }

        return [
            'body' => is_string($body) ? $body : '',
            'errno' => $errno,
            'error' => $err,
            'http_status' => $httpStatus,
            'total_time' => $totalTime,
            'effective_url' => $currentUrl,
        ];
    }

    return ['body' => '', 'errno' => 1, 'error' => 'Terlalu banyak redirect', 'http_status' => 0, 'total_time' => $totalTime, 'effective_url' => $currentUrl];
}

function mfp_social_probe_website(string $siteUrl, string $token, bool $checkUncached = true): array {
    $res = mfp_social_safe_fetch_url(
        $siteUrl,
        ['Accept: text/html,application/xhtml+xml;q=0.9,*/*;q=0.8'],
        5,
        8,
        4
    );
    $html = (string) $res['body'];
    $errno = (int) $res['errno'];
    $err = (string) $res['error'];
    $httpStatus = (int) $res['http_status'];
    $totalTime = (float) $res['total_time'];
    $effectiveUrl = (string) $res['effective_url'];

    $latencyMs = max(1, (int) round($totalTime * 1000));
    $title = '';
    if ($html !== '' && preg_match('/<title[^>]*>(.*?)<\/title>/is', $html, $tm)) {
        $title = html_entity_decode(trim(preg_replace('/\s+/', ' ', strip_tags($tm[1]))), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $title = function_exists('mb_substr') ? mb_substr($title, 0, 120) : substr($title, 0, 120);
    }
    $online = ($errno === 0 && $httpStatus >= 200 && $httpStatus < 500);
    $scriptDetected = ($html !== '' && (str_contains($html, $token) || str_contains($html, 'web-tracker.js')));
    $scriptBehindCache = false;
    if ($checkUncached && $online && !$scriptDetected) {
        $nocacheUrl = $effectiveUrl . (str_contains($effectiveUrl, '?') ? '&' : '?') . 'mfp_nocache=' . time();
        $ncRes = mfp_social_safe_fetch_url(
            $nocacheUrl,
            ['Accept: text/html', 'Cache-Control: no-cache'],
            4,
            6,
            4
        );
        $ncBody = (string) $ncRes['body'];
        if ($ncBody !== '' && (str_contains($ncBody, $token) || str_contains($ncBody, 'web-tracker.js'))) {
            $scriptBehindCache = true;
        }
    }

    return [
        'online' => $online,
        'http_status' => $httpStatus,
        'latency_ms' => $latencyMs,
        'ssl' => str_starts_with(strtolower($effectiveUrl !== '' ? $effectiveUrl : $siteUrl), 'https://'),
        'effective_url' => $effectiveUrl !== '' ? rtrim($effectiveUrl, '/') : $siteUrl,
        'page_title' => $title,
        'script_detected' => $scriptDetected,
        'script_behind_cache' => $scriptBehindCache,
        'checked_at' => gmdate('c'),
        'error' => !$online ? ($err !== '' ? $err : ('HTTP ' . $httpStatus)) : null,
    ];
}

function mfp_social_classify_sentiment(string $text): string {
    $lower = strtolower($text);
    if (preg_match('/\b(error|broken|gagal|rusak|tidak bisa|belum bisa|hilang|bug|issue|problem|keluhan|kecewa)\b/i', $lower)) {
        return 'needs_action';
    }
    if (str_contains($text, '?') || preg_match('/\b(kapan|dimana|berapa|gimana|bagaimana|link|cara|daftar|open|harga|info|where|when|how)\b/i', $lower)) {
        return 'question';
    }
    return 'positive';
}

function mfp_social_extract_yt_id(string $url): ?string {
    if (preg_match('/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i', $url, $m)) {
        return $m[1];
    }
    return null;
}

function mfp_social_substr(string $str, int $start, int $len): string {
    if (function_exists('mb_substr')) return mb_substr($str, $start, $len);
    // No mbstring: cut on character boundaries (a byte cut would split an emoji and break JSON encoding).
    $chars = preg_split('//u', $str, -1, PREG_SPLIT_NO_EMPTY);
    return is_array($chars) ? implode('', array_slice($chars, $start, $len)) : substr($str, $start, $len);
}

function mfp_social_fetch_task_links(bool $hasAdminDb, string $supabaseBase, array $adminHeaders, string $workspaceId): array {
    if (!$hasAdminDb || $supabaseBase === '') return [];
    $q = '/rest/v1/task_media_links?select=id,task_id,url,platform,title,content_tasks(id,campaign_id,title)&workspace_id=eq.'
        . rawurlencode($workspaceId) . '&limit=200';
    [$st, $rows] = mfp_curl('GET', $supabaseBase . $q, $adminHeaders);
    if ($st === 200 && is_array($rows)) return $rows;

    $qSimple = '/rest/v1/task_media_links?select=id,task_id,url,platform,title&workspace_id=eq.' . rawurlencode($workspaceId) . '&limit=200';
    [$st2, $rows2] = mfp_curl('GET', $supabaseBase . $qSimple, $adminHeaders);
    return ($st2 === 200 && is_array($rows2)) ? $rows2 : [];
}

const MFP_YT_COMMENT_VIDEOS = 40;        // newest videos (with comments) read per sync
const MFP_YT_COMMENT_RECHECK = 5;         // newest videos re-read even if their count did not change
const MFP_YT_THREADS_PER_VIDEO = 300;     // top-level threads read per video per sync (3 pages of 100)

/**
 * Read comment threads (and the replies YouTube embeds in each thread) of the given videos, newest first.
 *
 * @param string[] $videoIds
 * @param string[] $completeIds out: videos read to their end (or up to MFP_YT_THREADS_PER_VIDEO threads)
 * @param int $pendingCount out: videos not finished (not started, failed, or past the deadline)
 * @return array<string, array<int, array{id:string,author:string,text:string,at:string}>>
 */
function mfp_social_yt_read_comments(string $apiKey, array $videoIds, float $deadline, ?array &$completeIds = null, ?int &$pendingCount = null): array {
    $videoIds = array_map('strval', $videoIds);
    $out = [];
    $done = [];
    $failed = [];
    $state = [];
    foreach ($videoIds as $vid) $state[$vid] = ['token' => '', 'threads' => 0];
    $active = $videoIds;
    while ($active !== [] && microtime(true) < $deadline) {
        $batch = array_splice($active, 0, MFP_IG_COMMENT_BATCH);
        $reqs = [];
        foreach ($batch as $vid) {
            $reqs[$vid] = [
                'url' => 'https://www.googleapis.com/youtube/v3/commentThreads?part=snippet,replies&maxResults=100&textFormat=plainText&videoId='
                    . rawurlencode($vid) . '&key=' . rawurlencode($apiKey) . ($state[$vid]['token'] !== '' ? '&pageToken=' . rawurlencode($state[$vid]['token']) : ''),
                'timeout' => 15,
            ];
        }
        $results = mfp_curl_multi($reqs);
        $again = [];
        foreach ($batch as $vid) {
            [$st, $res] = $results[$vid] ?? [0, null];
            if ($st !== 200 || !is_array($res)) {
                // Comments switched off (403/404) have nothing to read; only transient errors stay pending.
                if ($st >= 400 && $st < 500 && $st !== 429) { $done[$vid] = true; } else { $failed[$vid] = true; }
                continue;
            }
            foreach ((is_array($res['items'] ?? null) ? $res['items'] : []) as $thread) {
                $state[$vid]['threads']++;
                $comments = [];
                $top = $thread['snippet']['topLevelComment'] ?? null;
                if (is_array($top)) $comments[] = ['id' => (string) ($thread['id'] ?? ''), 'sn' => $top['snippet'] ?? []];
                foreach ((is_array($thread['replies']['comments'] ?? null) ? $thread['replies']['comments'] : []) as $rep) {
                    $comments[] = ['id' => (string) ($rep['id'] ?? ''), 'sn' => $rep['snippet'] ?? []];
                }
                foreach ($comments as $c) {
                    $text = trim(strip_tags((string) ($c['sn']['textDisplay'] ?? $c['sn']['textOriginal'] ?? '')));
                    if ($c['id'] === '' || $text === '') continue;
                    $out[$vid][] = [
                        'id' => $c['id'],
                        'author' => (string) ($c['sn']['authorDisplayName'] ?? 'YouTube Viewer'),
                        'text' => $text,
                        'at' => (string) ($c['sn']['publishedAt'] ?? gmdate('c')),
                    ];
                }
            }
            $next = trim((string) ($res['nextPageToken'] ?? ''));
            if ($next !== '' && $state[$vid]['threads'] < MFP_YT_THREADS_PER_VIDEO) {
                $state[$vid]['token'] = $next;
                $again[] = $vid;
            } else {
                $done[$vid] = true;
            }
        }
        $active = array_merge($again, $active); // finish a video before moving on
    }
    $completeIds = [];
    $pendingCount = 0;
    foreach ($videoIds as $vid) {
        if (!empty($done[$vid])) { $completeIds[] = $vid; } else { $pendingCount++; }
    }
    return $out;
}

function mfp_social_sync_youtube(array $conn, array $sec, string $defaultYouTubeKey, array $taskLinks, bool $isTestOnly = false, string $stateFile = ''): array {
    $apiKey = trim((string) ($sec['api_key'] ?? ''));
    if ($apiKey === '') $apiKey = $defaultYouTubeKey;
    if ($apiKey === '') {
        throw new RuntimeException('YouTube API Key belum tersedia di server maupun workspace.');
    }

    $cfg = is_array($conn['config'] ?? null) ? $conn['config'] : [];
    $rawChannelId = trim((string) ($cfg['channel_id'] ?? ''));
    if (preg_match('/youtube\.com\/channel\/(UC[A-Za-z0-9_-]+)/i', $rawChannelId, $cm)) {
        $rawChannelId = $cm[1];
    }
    $channelId = $rawChannelId;

    $rawHandle = trim((string) ($conn['handle'] ?? ''));
    if (preg_match('/youtube\.com\/(@[A-Za-z0-9._-]+)/i', $rawHandle, $hm)) {
        $rawHandle = $hm[1];
    } elseif (preg_match('/youtube\.com\/channel\/(UC[A-Za-z0-9_-]+)/i', $rawHandle, $cm2) && $channelId === '') {
        $channelId = $cm2[1];
        $rawHandle = '';
    }
    $handle = $rawHandle;

    if ($channelId === '' && $handle === '') {
        throw new RuntimeException('Masukkan Channel ID (UC...) atau @handle YouTube channel (contoh: @Pendidikan_Madrasah).');
    }

    $followers = (int) ($conn['followers_count'] ?? 0);
    $channelTitle = (string) ($conn['display_name'] ?? 'YouTube Channel');

    $queryParam = $channelId !== ''
        ? 'id=' . rawurlencode($channelId)
        : 'forHandle=' . rawurlencode(ltrim($handle, '@'));
    $chUrl = 'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&' . $queryParam . '&key=' . rawurlencode($apiKey);
    [$st, $res] = mfp_curl('GET', $chUrl, []);

    if ($st === 200 && is_array($res) && empty($res['items']) && $channelId === '' && $handle !== '') {
        $fallbackUrl = 'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&forUsername='
            . rawurlencode(ltrim($handle, '@')) . '&key=' . rawurlencode($apiKey);
        [$st2, $res2] = mfp_curl('GET', $fallbackUrl, []);
        if ($st2 === 200 && !empty($res2['items'][0])) {
            $st = $st2;
            $res = $res2;
        }
    }

    if ($st !== 200 || !is_array($res) || empty($res['items'][0])) {
        $errMsg = $res['error']['message'] ?? 'Channel YouTube tidak ditemukan atau API key tidak valid.';
        throw new RuntimeException((string) $errMsg);
    }
    $ch = $res['items'][0];
    $channelId = (string) ($ch['id'] ?? $channelId);
    $channelTitle = (string) ($ch['snippet']['title'] ?? $channelTitle);
    $handle = (string) ($ch['snippet']['customUrl'] ?? $handle);
    $followers = (int) ($ch['statistics']['subscriberCount'] ?? $followers);
    $uploadsPlaylistId = (string) ($ch['contentDetails']['relatedPlaylists']['uploads'] ?? '');

    $linkByYtId = [];
    foreach ($taskLinks as $tl) {
        $ytId = mfp_social_extract_yt_id((string) ($tl['url'] ?? ''));
        if ($ytId !== null) $linkByYtId[$ytId] = $tl;
    }

    $videoIdSet = [];
    foreach (array_keys($linkByYtId) as $ytKey) {
        $videoIdSet[$ytKey] = true;
    }
    $ytStarted = microtime(true);
    $ytBudget = mfp_social_sync_budget();
    $videosComplete = true;
    if ($uploadsPlaylistId !== '') {
        // Every upload, page by page, until the playlist ends (a test only needs the first page).
        $pageToken = '';
        for ($page = 0; $page < 400; $page++) {
            $plUrl = 'https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId='
                . rawurlencode($uploadsPlaylistId) . '&key=' . rawurlencode($apiKey)
                . ($pageToken !== '' ? '&pageToken=' . rawurlencode($pageToken) : '');
            [$plSt, $plRes] = mfp_curl('GET', $plUrl, [], null, 10);
            if ($plSt !== 200 || empty($plRes['items']) || !is_array($plRes['items'])) { if ($page > 0) $videosComplete = false; break; }
            foreach ($plRes['items'] as $item) {
                $vid = (string) ($item['contentDetails']['videoId'] ?? '');
                if ($vid !== '') $videoIdSet[$vid] = true;
            }
            $pageToken = trim((string) ($plRes['nextPageToken'] ?? ''));
            if ($pageToken === '') break;
            if ($isTestOnly) break;
            if ((microtime(true) - $ytStarted) > $ytBudget * 0.3) { $videosComplete = false; break; }
        }
    }

    $metrics = [];
    $mentions = [];
    $videoIds = array_keys($videoIdSet);
    $commentTargets = [];
    $ytIgState = $stateFile !== '' ? mfp_social_read_json($stateFile, []) : [];
    $ytCommentCounts = is_array($ytIgState['yt_comment_sync'] ?? null) ? $ytIgState['yt_comment_sync'] : [];
    $videoRows = [];
    if (!empty($videoIds)) {
        foreach (array_chunk(array_chunk($videoIds, 50), 6) as $group) {
            $reqs = [];
            foreach ($group as $gi => $idChunk) {
                $reqs['g' . $gi] = [
                    'url' => 'https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=' . rawurlencode(implode(',', $idChunk)) . '&key=' . rawurlencode($apiKey),
                    'timeout' => 15,
                ];
            }
            foreach (mfp_curl_multi($reqs) as [$vSt, $vRes]) {
                if ($vSt !== 200 || empty($vRes['items']) || !is_array($vRes['items'])) { $videosComplete = false; continue; }
                foreach ($vRes['items'] as $v) $videoRows[] = $v;
            }
        }
        foreach ($videoRows as $v) {
            {
                $vid = (string) ($v['id'] ?? '');
                if ($vid === '') continue;
                $snip = $v['snippet'] ?? [];
                $stat = $v['statistics'] ?? [];
                $views = (int) ($stat['viewCount'] ?? 0);
                $likes = (int) ($stat['likeCount'] ?? 0);
                $comments = (int) ($stat['commentCount'] ?? 0);
                $er = $views > 0 ? round((($likes + $comments) / $views) * 100, 2) : 0.0;
                $linked = $linkByYtId[$vid] ?? null;
                $thumb = $snip['thumbnails']['high']['url'] ?? ($snip['thumbnails']['medium']['url'] ?? null);
                $videoTitle = mfp_social_substr((string) ($snip['title'] ?? 'YouTube Video'), 0, 180);

                $metrics[] = [
                    'platform' => 'youtube',
                    'external_post_id' => $vid,
                    'post_url' => 'https://www.youtube.com/watch?v=' . $vid,
                    'title' => $videoTitle,
                    'format' => 'Video',
                    'thumbnail_url' => $thumb,
                    'published_at' => (string) ($snip['publishedAt'] ?? gmdate('c')),
                    'views' => $views,
                    'reach' => $views,
                    'likes' => $likes,
                    'comments' => $comments,
                    'shares' => 0,
                    'saves' => 0,
                    'clicks' => 0,
                    'engagement_rate' => $er,
                    'campaign_id' => $linked['content_tasks']['campaign_id'] ?? null,
                    'task_id' => $linked['task_id'] ?? null,
                    'media_link_id' => $linked['id'] ?? null,
                    'source' => 'api',
                ];

                if (!$isTestOnly && $comments > 0) {
                    $commentTargets[$vid] = [
                        'count' => $comments,
                        'published' => (string) ($snip['publishedAt'] ?? ''),
                        'title' => mfp_social_substr((string) ($snip['title'] ?? ''), 0, 120),
                    ];
                }
            }
        }
    }

    $ytPending = 0;
    $ytCompleteIds = [];
    if (!empty($commentTargets)) {
        // Newest videos first; a video is re-read only when its comment count moved (or it is among the 5 newest).
        uasort($commentTargets, static fn($a, $b) => strcmp($b['published'], $a['published']));
        $todo = [];
        $rank = 0;
        foreach ($commentTargets as $vid => $meta) {
            $vid = (string) $vid;
            if ($rank < MFP_YT_COMMENT_RECHECK || !isset($ytCommentCounts[$vid]) || (int) $ytCommentCounts[$vid] !== $meta['count']) $todo[] = $vid;
            $rank++;
            if (count($todo) >= MFP_YT_COMMENT_VIDEOS) break;
        }
        $threadsByVid = mfp_social_yt_read_comments($apiKey, $todo, $ytStarted + $ytBudget, $ytCompleteIds, $ytPending);
        foreach ($ytCompleteIds as $okId) $ytCommentCounts[$okId] = $commentTargets[$okId]['count'];
        foreach ($threadsByVid as $vid => $comments) {
            $postTitle = $commentTargets[$vid]['title'] ?? '';
            foreach ($comments as $c) {
                $mentions[] = [
                    'platform' => 'youtube',
                    'external_comment_id' => $c['id'],
                    'author_handle' => $c['author'],
                    'post_title' => $postTitle,
                    'post_url' => 'https://www.youtube.com/watch?v=' . $vid,
                    'comment_text' => mfp_social_substr($c['text'], 0, MFP_IG_COMMENT_MAX_CHARS),
                    'sentiment' => mfp_social_classify_sentiment($c['text']),
                    'commented_at' => $c['at'],
                ];
            }
        }
    }

    return [
        'connection' => [
            'platform' => 'youtube',
            'display_name' => $channelTitle,
            'handle' => $handle,
            'status' => 'connected',
            'followers_count' => $followers,
            'config' => array_merge($cfg, [
                'channel_id' => $channelId, 'posts_read' => count($metrics), 'media_complete' => $videosComplete,
                'comments_pending' => $ytPending, 'comments_read' => count($mentions),
            ]),
            'last_synced_at' => gmdate('c'),
            'last_error' => null,
        ],
        'metrics' => $metrics,
        'mentions' => $mentions,
        'post_persist' => $stateFile !== '' ? ['file' => $stateFile, 'data' => array_merge($ytIgState, ['yt_comment_sync' => $ytCommentCounts])] : null,
        'summary' => "Synced " . count($metrics) . " YouTube videos, " . count($mentions) . " komentar ({$followers} subscribers)"
            . ($videosComplete ? '' : ' • daftar video belum selesai dibaca, dilanjutkan di sinkronisasi berikutnya')
            . ($ytPending > 0 ? " • {$ytPending} video masih menunggu pembacaan komentar" : ''),
    ];
}

function mfp_social_extract_ig_username(string $raw): string {
    $trimmed = trim($raw);
    if ($trimmed === '') return '';
    if (preg_match('/instagram\.com\/([A-Za-z0-9._]+)/i', $trimmed, $m)) {
        $cand = $m[1];
        if (!in_array(strtolower($cand), ['p', 'reel', 'reels', 'stories', 'explore'], true)) {
            return ltrim($cand, '@');
        }
    }
    return ltrim($trimmed, '@');
}

/**
 * Instagram collection is exhaustive: every post is paged through and every comment (and reply) of every post is read.
 * One request has a time budget (see mfp_social_sync_budget); whatever does not fit is finished by the next sync
 * (comments already read completely are remembered per post and skipped until the post's comment count changes).
 */
const MFP_IG_MAX_MEDIA = 20000;            // safety ceiling only, far above any real account
const MFP_IG_MAX_MEDIA_PAGES = 400;
const MFP_IG_INSIGHT_HEAD = 60;            // newest posts whose insights are refreshed on every sync
const MFP_IG_COMMENT_RECHECK = 10;         // newest posts whose comments are re-read even if the count did not change
const MFP_IG_COMMENTS_PAGE = 100;
const MFP_IG_COMMENT_BATCH = 12;           // parallel Graph requests per round
const MFP_IG_COMMENT_MAX_CHARS = 1000;

/** Local cache file (next to the workspace snapshot) for a list that is expensive to read from Supabase. */
function mfp_social_cache_path(string $snapshotFile, string $kind): string {
    return dirname($snapshotFile) . '/cache_' . $kind . '_' . preg_replace('/^data_/', '', basename($snapshotFile));
}

/**
 * Supabase egress guard. Mentions/metrics are served from a local cache file; Supabase is asked only for
 * what changed since the cache was last filled (rows created/updated after it), and for a complete re-read at most
 * once per $fullTtl seconds as a safety net (e.g. rows deleted directly in the database).
 * A request with nothing new costs a few bytes; an unchanged cache younger than $minGap seconds costs nothing.
 *
 * @param string[] $deltaColumns timestamp columns that move when a row is created or changed
 * @param callable|null $fetch fn(string $url): array{0:int,1:mixed} - injectable for tests
 * @return array<int,array<string,mixed>>
 */
function mfp_social_cached_rows(string $cacheFile, string $table, string $select, string $workspaceId, string $order, array $deltaColumns, array $headers, string $supabaseBase, ?callable $fetch = null, int $fullTtl = 21600, int $minGap = 45, int $pageSize = 1000, int $maxRows = 50000, ?int $now = null): array {
    $now = $now ?? time();
    $fetch = $fetch ?? static fn(string $url): array => mfp_curl('GET', $url, $headers, null, 25);
    $base = $supabaseBase . '/rest/v1/' . $table . '?select=' . $select . '&workspace_id=eq.' . rawurlencode($workspaceId);
    $cache = mfp_social_read_json($cacheFile, []);
    $rows = is_array($cache['rows'] ?? null) ? $cache['rows'] : null;
    $fullAt = (int) ($cache['full_at'] ?? 0);
    $sortKey = $table === 'social_mentions' ? 'commented_at' : 'published_at';
    $sorter = static function (array $list) use ($sortKey): array {
        usort($list, static fn($a, $b) => strcmp((string) ($b[$sortKey] ?? ''), (string) ($a[$sortKey] ?? '')));
        return $list;
    };

    if ($rows !== null && $fullAt > 0 && ($now - $fullAt) < $fullTtl) {
        if (($now - (int) ($cache['at'] ?? 0)) < $minGap) return $rows;
        $since = gmdate('Y-m-d\TH:i:s\Z', max(0, (int) ($cache['at'] ?? 0) - 120));
        $conds = implode(',', array_map(static fn($c) => $c . '.gt.' . $since, $deltaColumns));
        $byId = [];
        foreach ($rows as $r) $byId[(string) ($r['id'] ?? '')] = $r;
        $fresh = 0;
        $offset = 0;
        while ($offset < $maxRows) {
            [$st, $page] = $fetch($base . '&or=(' . $conds . ')&order=' . $order . '&limit=' . $pageSize . '&offset=' . $offset);
            if ($st !== 200 || !is_array($page)) return $rows; // keep serving the cache; try again later
            foreach ($page as $r) { $byId[(string) ($r['id'] ?? '')] = $r; $fresh++; }
            if (count($page) < $pageSize) break;
            $offset += $pageSize;
        }
        $rows = $sorter(array_values($byId));
        mfp_social_write_json($cacheFile, ['at' => $now, 'full_at' => $fullAt, 'rows' => $rows]);
        return $rows;
    }

    // Complete read (first time, or the safety-net interval passed).
    $all = [];
    $offset = 0;
    while ($offset < $maxRows) {
        [$st, $page] = $fetch($base . '&order=' . $order . '&limit=' . $pageSize . '&offset=' . $offset);
        if ($st !== 200 || !is_array($page)) {
            return $rows ?? $all; // an error must not wipe a usable cache
        }
        foreach ($page as $r) $all[] = $r;
        if (count($page) < $pageSize) break;
        $offset += $pageSize;
    }
    mfp_social_write_json($cacheFile, ['at' => $now, 'full_at' => $now, 'rows' => $all]);
    return $all;
}

/** Patch one cached row in place (e.g. a mention linked to a task) so the cache never needs a re-read for it. */
function mfp_social_cache_patch_row(string $cacheFile, string $id, array $patch): void {
    $cache = mfp_social_read_json($cacheFile, []);
    if (!is_array($cache['rows'] ?? null)) return;
    foreach ($cache['rows'] as $i => $r) {
        if ((string) ($r['id'] ?? '') === $id) $cache['rows'][$i] = array_merge($r, $patch);
    }
    mfp_social_write_json($cacheFile, $cache);
}

/** Seconds one sync call may spend talking to Meta; callers raise it for the background (CLI) sync. */
function mfp_social_sync_budget(): float {
    $b = $GLOBALS['MFP_SYNC_BUDGET'] ?? 45;
    return max(15.0, (float) $b);
}

/**
 * Read every remaining page of a PostgREST list so nothing is cut off at the 1000-row server limit.
 *
 * @param array<int,mixed> $firstRows rows of the first request (made with limit=$pageSize)
 */
function mfp_social_page_rest_rows(string $url, array $headers, array $firstRows, int $pageSize = 1000, int $maxRows = 100000): array {
    $rows = $firstRows;
    if (count($firstRows) < $pageSize) return $rows;
    $base = preg_replace('/([?&])limit=\d+/', '$1limit=' . $pageSize, $url) ?? $url;
    while (count($rows) < $maxRows) {
        [$st, $page] = mfp_curl('GET', $base . '&offset=' . count($rows), $headers, null, 20);
        if ($st !== 200 || !is_array($page) || $page === []) break;
        foreach ($page as $r) $rows[] = $r;
        if (count($page) < $pageSize) break;
    }
    return $rows;
}

/** Meta Graph API version used for every Instagram call (older versions expire after about two years). */
const MFP_META_GRAPH_VERSION = 'v25.0';

/** Instagram API with Instagram Login tokens start with "IG" (IGAA..., IGQV...); Facebook-login tokens start with "EAA". */
function mfp_social_ig_is_login_token(string $token): bool {
    return (bool) preg_match('/^IG[A-Za-z]{1,3}[A-Za-z0-9_-]{20,}$/', trim($token));
}

/**
 * Choose the Instagram Business/Creator account from a /me/accounts payload.
 * Prefers the account whose @username matches $targetUsername, otherwise the first connected one.
 */
function mfp_social_ig_pick_account(array $pages, string $targetUsername = ''): ?array {
    $found = [];
    foreach ($pages as $page) {
        $ig = is_array($page) ? ($page['instagram_business_account'] ?? null) : null;
        if (!is_array($ig) || empty($ig['id'])) continue;
        $found[] = [
            'id' => (string) $ig['id'],
            'username' => (string) ($ig['username'] ?? ''),
            'name' => (string) ($ig['name'] ?? ''),
            'followers_count' => (int) ($ig['followers_count'] ?? 0),
            'media_count' => (int) ($ig['media_count'] ?? 0),
            'page_token' => (string) ($page['access_token'] ?? ''),
        ];
    }
    if ($found === []) return null;
    if ($targetUsername !== '') {
        foreach ($found as $f) {
            if (strcasecmp($f['username'], ltrim($targetUsername, '@')) === 0) return $f;
        }
    }
    return $found[0];
}

/**
 * Read an Instagram account profile one field at a time. Different token types expose different fields on the
 * same node (e.g. some reject followers_count), and Graph fails the whole request when any single field is
 * rejected, so each field is asked separately and rejected ones are skipped.
 *
 * @return array{profile: array<string,mixed>, errors: string[]}
 */
function mfp_social_ig_probe_profile(string $host, string $node, string $token): array {
    $fields = ['id', 'username', 'name', 'followers_count', 'media_count'];
    $reqs = [];
    foreach ($fields as $f) {
        $reqs[$f] = [
            'url' => $host . '/' . rawurlencode($node) . '?fields=' . $f . '&access_token=' . rawurlencode($token),
            'timeout' => 8,
        ];
    }
    $results = mfp_curl_multi($reqs);
    $profile = [];
    $errors = [];
    foreach ($fields as $f) {
        [$st, $res] = $results[$f] ?? [0, null];
        if ($st === 200 && is_array($res) && empty($res['error'])) {
            foreach ($fields as $k) {
                if (array_key_exists($k, $res)) $profile[$k] = $res[$k];
            }
        } elseif (is_array($res) && !empty($res['error']['message'])) {
            $errors[] = (string) $res['error']['message'];
        }
    }
    return ['profile' => $profile, 'errors' => array_values(array_unique($errors))];
}

/** True when a probed profile is an Instagram professional account (has a username, or an IG-style id). */
function mfp_social_ig_profile_is_account(array $profile): bool {
    if (!empty($profile['username'])) return true;
    return isset($profile['id']) && preg_match('/^1784\d{10,}$/', (string) $profile['id']) === 1;
}

/**
 * Instagram account IDs a Facebook-Login-for-Business token was granted, read from a debug_token response
 * (granular_scopes[].target_ids of the instagram_* permissions).
 *
 * @return string[]
 */
function mfp_social_ig_ids_from_debug_token(array $debug): array {
    $ids = [];
    $scopes = $debug['data']['granular_scopes'] ?? [];
    if (!is_array($scopes)) return [];
    foreach ($scopes as $gs) {
        if (!is_array($gs) || strncmp((string) ($gs['scope'] ?? ''), 'instagram', 9) !== 0) continue;
        foreach ((array) ($gs['target_ids'] ?? []) as $id) {
            $id = (string) $id;
            if (preg_match('/^\d{5,25}$/', $id)) $ids[$id] = true;
        }
    }
    // PHP turns numeric-string array keys into ints, so cast back to strings.
    return array_map('strval', array_keys($ids));
}

/**
 * Turn any pasted Meta token into a usable Instagram account: the IG Business Account ID is looked up
 * automatically, so the user only has to paste a token.
 * Returns host, token to use, node (path segment for the account), ig_user_id and profile fields.
 */
function mfp_social_ig_resolve_account(string $token, string $targetUsername = ''): array {
    $token = trim($token);

    if (mfp_social_ig_is_login_token($token)) {
        $url = 'https://graph.instagram.com/' . MFP_META_GRAPH_VERSION . '/me?fields=' . rawurlencode('user_id,username,name,followers_count,media_count')
            . '&access_token=' . rawurlencode($token);
        [$st, $res] = mfp_curl('GET', $url, []);
        if ($st !== 200 || !is_array($res) || !empty($res['error'])) {
            throw new RuntimeException((string) ($res['error']['message'] ?? 'Token Instagram tidak valid atau sudah kedaluwarsa. Buat token baru lalu tempel lagi.'));
        }
        return [
            'host' => 'https://graph.instagram.com/' . MFP_META_GRAPH_VERSION,
            'token' => $token,
            'node' => 'me',
            'ig_user_id' => (string) ($res['user_id'] ?? $res['id'] ?? ''),
            'api' => 'instagram_login',
            'profile' => $res,
        ];
    }

    $fbHost = 'https://graph.facebook.com/' . MFP_META_GRAPH_VERSION;
    $igFields = 'instagram_business_account{id,username,name,followers_count,media_count}';

    $accountsUrl = $fbHost . '/me/accounts?fields=' . rawurlencode('id,name,access_token,' . $igFields)
        . '&limit=100&access_token=' . rawurlencode($token);
    [$aSt, $aRes] = mfp_curl('GET', $accountsUrl, []);
    $apiError = (is_array($aRes) && !empty($aRes['error']['message'])) ? (string) $aRes['error']['message'] : '';
    if ($aSt === 200 && is_array($aRes) && is_array($aRes['data'] ?? null)) {
        $picked = mfp_social_ig_pick_account($aRes['data'], $targetUsername);
        if ($picked !== null) {
            return [
                'host' => $fbHost,
                'token' => $picked['page_token'] !== '' ? $picked['page_token'] : $token,
                'node' => $picked['id'],
                'ig_user_id' => $picked['id'],
                'api' => 'facebook',
                'profile' => $picked,
            ];
        }
    }

    // The pasted token may itself be a Facebook Page token: /me is then the Page.
    $pageUrl = $fbHost . '/me?fields=' . rawurlencode('id,name,' . $igFields) . '&access_token=' . rawurlencode($token);
    [$pSt, $pRes] = mfp_curl('GET', $pageUrl, []);
    if ($pSt === 200 && is_array($pRes) && !empty($pRes['instagram_business_account']['id'])) {
        $ig = $pRes['instagram_business_account'];
        return [
            'host' => $fbHost,
            'token' => $token,
            'node' => (string) $ig['id'],
            'ig_user_id' => (string) $ig['id'],
            'api' => 'facebook',
            'profile' => $ig,
        ];
    }

    // Facebook Login for Business: the token is a Facebook *user* token and /me is that user, so the Instagram
    // account is only listed inside the token's granular scopes. A token may inspect itself with debug_token.
    $dbgUrl = $fbHost . '/debug_token?input_token=' . rawurlencode($token) . '&access_token=' . rawurlencode($token);
    [$dSt, $dRes] = mfp_curl('GET', $dbgUrl, []);
    $granted = $dSt === 200 && is_array($dRes) ? mfp_social_ig_ids_from_debug_token($dRes) : [];
    $diag = [
        'halaman_fb=' . (isset($aRes['data']) && is_array($aRes['data']) ? count($aRes['data']) : 'error'),
        'debug_token=' . ($dSt === 200 ? 'ok' : ('HTTP ' . $dSt . (is_array($dRes) && !empty($dRes['error']['message']) ? ' ' . $dRes['error']['message'] : ''))),
        'akun_ig_di_token=' . count($granted),
    ];
    $grantedAccounts = [];
    foreach (array_slice($granted, 0, 10) as $gid) {
        $gProbe = mfp_social_ig_probe_profile($fbHost, $gid, $token);
        if (mfp_social_ig_profile_is_account($gProbe['profile'])) {
            $gProbe['profile']['id'] = (string) ($gProbe['profile']['id'] ?? $gid);
            $grantedAccounts[] = $gProbe['profile'];
        } elseif ($gProbe['errors'] !== []) {
            $diag[] = 'profil_' . $gid . '=' . $gProbe['errors'][0];
        }
    }
    if ($grantedAccounts !== []) {
        $chosen = $grantedAccounts[0];
        if ($targetUsername !== '') {
            foreach ($grantedAccounts as $ga) {
                if (strcasecmp((string) $ga['username'], ltrim($targetUsername, '@')) === 0) { $chosen = $ga; break; }
            }
        }
        return [
            'host' => $fbHost,
            'token' => $token,
            'node' => (string) $chosen['id'],
            'ig_user_id' => (string) $chosen['id'],
            'api' => 'facebook',
            'profile' => $chosen,
        ];
    }

    // Instagram-only tokens (Instagram API "Login Terpadu" / Business Login): /me is the Instagram account itself,
    // with no Facebook Page involved. Try the Facebook host first, then the Instagram host.
    // Instagram-only token: /me is the Instagram account itself. Probe it field by field on both hosts.
    $errors = [];
    foreach ([
        ['host' => $fbHost, 'api' => 'facebook'],
        ['host' => 'https://graph.instagram.com/' . MFP_META_GRAPH_VERSION, 'api' => 'instagram_login'],
    ] as $cand) {
        $probe = mfp_social_ig_probe_profile($cand['host'], 'me', $token);
        $prof = $probe['profile'];
        if (mfp_social_ig_profile_is_account($prof)) {
            $igId = (string) ($prof['id'] ?? '');
            if ($cand['api'] === 'instagram_login') {
                // graph.instagram.com reports the professional account ID as user_id
                [$uSt, $uRes] = mfp_curl('GET', $cand['host'] . '/me?fields=user_id&access_token=' . rawurlencode($token), []);
                if ($uSt === 200 && is_array($uRes) && !empty($uRes['user_id'])) $igId = (string) $uRes['user_id'];
            }
            return [
                'host' => $cand['host'],
                'token' => $token,
                'node' => $cand['api'] === 'instagram_login' ? 'me' : $igId,
                'ig_user_id' => $igId,
                'api' => $cand['api'],
                'profile' => $prof,
            ];
        }
        foreach ($probe['errors'] as $pe) $errors[] = $pe;
        $diag[] = $cand['api'] . '/me=' . ($prof === [] ? 'ditolak' : 'bukan akun IG (' . implode(',', array_keys($prof)) . ')');
    }
    if ($apiError === '' && $errors !== []) {
        $apiError = implode(' | ', array_unique($errors));
    }

    $diagText = ' [diagnosa: ' . implode('; ', $diag) . ']';
    if ($apiError !== '') {
        throw new RuntimeException($apiError . ' — token mungkin salah atau kedaluwarsa, atau akun IG belum diberi akses. Isi ID akun di bagian Lanjutan atau buat token baru.' . $diagText);
    }
    throw new RuntimeException(
        'Token ini tidak mengarah ke akun Instagram Business/Creator. '
        . 'Pastikan akun IG berjenis Professional dan sudah ditambahkan di app (peran Penguji Instagram). Bila deteksi otomatis tetap gagal, isi ID akun Instagram di bagian Lanjutan.'
        . $diagText
    );
}

/**
 * Read every comment and reply of the given media, following every "next" page, until $deadline.
 *
 * @param string[] $mediaIds newest first
 * @param string[] $completeIds out: media whose comments were read to the very end
 * @param int $pendingCount out: media still waiting (not read, or read only partly)
 * @return array<string, array<int, array<string,mixed>>> media id => comments (top-level and replies)
 */
function mfp_social_ig_read_comments(string $host, string $token, array $mediaIds, float $deadline, ?array &$completeIds = null, ?int &$pendingCount = null): array {
    $fields = 'id,text,timestamp,username,replies.limit(' . MFP_IG_COMMENTS_PAGE . '){id,text,timestamp,username}';
    $replyFields = 'id,text,timestamp,username';
    // Numeric media ids turn into int array keys upstream; the Graph URL and bookkeeping need strings.
    $mediaIds = array_map('strval', $mediaIds);
    $jobs = [];
    foreach ($mediaIds as $mid) {
        $jobs[] = ['mid' => $mid, 'url' => $host . '/' . rawurlencode($mid) . '/comments?fields=' . rawurlencode($fields) . '&limit=' . MFP_IG_COMMENTS_PAGE . '&access_token=' . rawurlencode($token)];
    }
    $out = [];
    $started = [];
    $open = [];   // media id => number of jobs not finished yet
    $failed = [];
    $retried = [];
    while ($jobs !== [] && microtime(true) < $deadline) {
        $batch = array_splice($jobs, 0, MFP_IG_COMMENT_BATCH);
        $reqs = [];
        foreach ($batch as $i => $job) {
            $started[$job['mid']] = true;
            $open[$job['mid']] = ($open[$job['mid']] ?? 0) + 1;
            $reqs['j' . $i] = ['url' => $job['url'], 'timeout' => 15];
        }
        $results = mfp_curl_multi($reqs);
        $follow = [];
        foreach ($batch as $i => $job) {
            $mid = $job['mid'];
            $open[$mid]--;
            [$st, $res] = $results['j' . $i] ?? [0, null];
            if ($st !== 200 || !is_array($res)) {
                // One retry for transient failures (timeouts, rate hiccups); a media whose comments are switched off or restricted stays "failed".
                $key = md5($job['url']);
                if (empty($retried[$key]) && ($st === 0 || $st === 429 || $st >= 500)) {
                    $retried[$key] = true;
                    $follow[] = $job;
                    continue;
                }
                // A permanent 4xx (comments switched off, media type without comments) has nothing to read: do not retry forever.
                if (!($st >= 400 && $st < 500 && $st !== 429)) $failed[$mid] = true;
                continue;
            }
            foreach ((is_array($res['data'] ?? null) ? $res['data'] : []) as $cm) {
                if (!is_array($cm)) continue;
                $out[$mid][] = $cm;
                $rp = $cm['replies'] ?? null;
                if (is_array($rp)) {
                    foreach ((is_array($rp['data'] ?? null) ? $rp['data'] : []) as $rep) {
                        if (is_array($rep)) $out[$mid][] = $rep;
                    }
                    $rAfter = (string) ($rp['paging']['cursors']['after'] ?? '');
                    if (!empty($rp['paging']['next']) && $rAfter !== '' && !empty($cm['id'])) {
                        $follow[] = ['mid' => $mid, 'url' => $host . '/' . rawurlencode((string) $cm['id']) . '/replies?fields=' . rawurlencode($replyFields)
                            . '&limit=' . MFP_IG_COMMENTS_PAGE . '&after=' . rawurlencode($rAfter) . '&access_token=' . rawurlencode($token)];
                    }
                }
            }
            $after = (string) ($res['paging']['cursors']['after'] ?? '');
            if (!empty($res['paging']['next']) && $after !== '') {
                $base = preg_replace('/([?&])after=[^&]*/', '', $job['url']) ?? $job['url'];
                $follow[] = ['mid' => $mid, 'url' => $base . '&after=' . rawurlencode($after)];
            }
        }
        // Next pages go to the front so one post is finished before the queue moves on.
        $jobs = array_merge($follow, $jobs);
    }

    $completeIds = [];
    $pendingCount = 0;
    foreach ($mediaIds as $mid) {
        $unfinished = !isset($started[$mid]) || ($open[$mid] ?? 0) > 0 || !empty($failed[$mid]);
        // Jobs still queued for this media also mean it is not finished.
        if (!$unfinished) {
            foreach ($jobs as $j) {
                if ($j['mid'] === $mid) { $unfinished = true; break; }
            }
        }
        if ($unfinished) { $pendingCount++; } else { $completeIds[] = $mid; }
    }
    // Deduplicate by comment id (a reply can appear both nested and in a replies page).
    foreach ($out as $mid => $list) {
        $seen = [];
        $uniq = [];
        foreach ($list as $c) {
            $id = (string) ($c['id'] ?? '');
            if ($id === '' || isset($seen[$id])) continue;
            $seen[$id] = true;
            $uniq[] = $c;
        }
        $out[$mid] = $uniq;
    }
    return $out;
}

/**
 * Fetch per-post insights, stepping down to fewer metrics when Meta rejects a metric for a media type
 * (e.g. "shares"/"views" are not offered for every format), so reach and saves still arrive.
 *
 * @param string[] $mediaIds
 * @return array<string, array<string,int>> media id => metric name => value
 */
function mfp_social_ig_fetch_insights(string $host, string $token, array $mediaIds, ?string &$lastError = null): array {
    $out = [];
    $lastError = null;
    $pending = array_values(array_unique(array_filter($mediaIds, fn($m) => $m !== '')));
    foreach (['reach,saved,shares,views', 'reach,saved,shares', 'reach,saved'] as $metricSet) {
        if ($pending === []) break;
        $results = [];
        foreach (array_chunk($pending, 25) as $chunk) {
            $reqs = [];
            foreach ($chunk as $mid) {
                $reqs[$mid] = [
                    'url' => $host . '/' . rawurlencode($mid) . '/insights?metric=' . $metricSet . '&access_token=' . rawurlencode($token),
                    'timeout' => 8,
                ];
            }
            $results += mfp_curl_multi($reqs);
        }
        $failed = [];
        foreach ($pending as $mid) {
            [$st, $res] = $results[$mid] ?? [0, null];
            if ($st === 200 && is_array($res) && !empty($res['data']) && is_array($res['data'])) {
                foreach ($res['data'] as $metric) {
                    $name = (string) ($metric['name'] ?? '');
                    if ($name === '') continue;
                    $out[$mid][$name] = (int) ($metric['values'][0]['value'] ?? $metric['total_value']['value'] ?? 0);
                }
            } else {
                $failed[] = $mid;
                $lastError = (is_array($res) && !empty($res['error']['message']))
                    ? (string) $res['error']['message']
                    : ('HTTP ' . $st . ' tanpa data insights');
            }
        }
        $pending = $failed;
    }
    return $out;
}

/** Permissions this token really carries (ground truth for "(#10) no permission" errors). Never throws. */
function mfp_social_ig_token_permissions(string $host, string $token): array {
    $res = mfp_curl_multi(['p' => ['url' => $host . '/me/permissions?access_token=' . rawurlencode($token), 'timeout' => 8]]);
    [$st, $body] = $res['p'] ?? [0, null];
    $granted = [];
    $declined = [];
    if ($st === 200 && is_array($body) && is_array($body['data'] ?? null)) {
        foreach ($body['data'] as $row) {
            $name = (string) ($row['permission'] ?? '');
            if ($name === '') continue;
            if (($row['status'] ?? '') === 'granted') $granted[] = $name; else $declined[] = $name;
        }
    }
    return ['ok' => ($st === 200 && $granted !== []), 'granted' => $granted, 'declined' => $declined];
}

function mfp_social_ig_permission_note(array $perm): string {
    if (empty($perm['ok'])) return '';
    $needed = ['instagram_basic', 'instagram_manage_insights', 'pages_read_engagement', 'pages_show_list'];
    $missing = array_values(array_diff($needed, $perm['granted']));
    $note = ' • izin token: ' . implode(', ', $perm['granted']);
    if ($missing !== []) $note .= ' • belum ada: ' . implode(', ', $missing);
    return $note;
}

/** What a complete API read tells us about the account, used to drop posts that no longer exist. */
function mfp_social_build_reconcile(string $platform, array $metrics): ?array {
    if ($metrics === []) return null; // an empty read is never proof that the account is empty
    $oldest = null;
    $ids = [];
    $urls = [];
    foreach ($metrics as $m) {
        $ids[] = (string) ($m['external_post_id'] ?? '');
        if (!empty($m['post_url'])) $urls[] = (string) $m['post_url'];
        $ts = strtotime((string) ($m['published_at'] ?? ''));
        if ($ts && ($oldest === null || $ts < $oldest)) $oldest = $ts;
    }
    return ['platform' => $platform, 'keep_ids' => $ids, 'api_urls' => $urls, 'since' => $oldest !== null ? gmdate('c', $oldest) : ''];
}

/** Stable identity of a post URL so an API row and a CSV row of the same post can be recognised as one. */
function mfp_social_post_url_key(?string $url): string {
    $url = trim((string) $url);
    if ($url === '') return '';
    if (preg_match('#instagram\.com/(?:[A-Za-z0-9._]+/)?(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)#i', $url, $m)) {
        return 'ig:' . $m[1];
    }
    $parts = parse_url($url);
    if (!is_array($parts) || empty($parts['host'])) return strtolower(rtrim($url, '/'));
    $host = preg_replace('/^www\./', '', strtolower((string) $parts['host']));
    return $host . rtrim((string) ($parts['path'] ?? ''), '/');
}

/**
 * Keeps the stored posts equal to what really exists on the account:
 *  - $keepIds !== null (a complete API read): API-sourced rows inside the read window that are no longer returned
 *    (deleted / archived on the platform) are removed.
 *  - CSV/manual rows that are the same post (same URL) as an API row are removed, so a post is never counted twice.
 * A mass removal (more than half of the window) is treated as a suspicious read and skipped.
 * Works on the local snapshot and, when ready, on the database. Returns counts and a short note for the sync log.
 */
function mfp_social_reconcile_posts(array $opts): array {
    $platform = (string) ($opts['platform'] ?? '');
    $keepIds = is_array($opts['keep_ids'] ?? null) ? array_map('strval', $opts['keep_ids']) : null;
    $sinceTs = ($opts['since'] ?? '') !== '' ? (int) strtotime((string) $opts['since']) : 0;
    $apiUrlKeys = [];
    foreach ((array) ($opts['api_urls'] ?? []) as $u) {
        $k = mfp_social_post_url_key((string) $u);
        if ($k !== '') $apiUrlKeys[$k] = true;
    }
    $result = ['removed_missing' => 0, 'removed_duplicates' => 0, 'skipped' => false, 'note' => ''];
    if ($platform === '') return $result;

    $snapshotFile = (string) ($opts['snapshot_file'] ?? '');
    $supabaseBase = (string) ($opts['supabase_base'] ?? '');
    $headers = (array) ($opts['json_admin_headers'] ?? []);
    $workspaceId = (string) ($opts['workspace_id'] ?? '');
    $dbReady = (bool) ($opts['db_ready'] ?? false) && $supabaseBase !== '' && !empty($headers) && $workspaceId !== '';

    // Rows to judge: the database is the source of truth when available, otherwise the local snapshot.
    $rows = [];
    if ($dbReady) {
        $q = $supabaseBase . '/rest/v1/social_post_metrics?select=id,external_post_id,post_url,source,published_at&workspace_id=eq.'
            . rawurlencode($workspaceId) . '&platform=eq.' . rawurlencode(mfp_social_to_db_platform($platform)) . '&limit=1000';
        [$st, $res] = mfp_curl('GET', $q, $headers);
        if ($st === 200 && is_array($res)) $rows = $res;
        else $dbReady = false;
    }
    $snap = $snapshotFile !== '' ? mfp_social_read_json($snapshotFile, ['connections' => [], 'metrics' => [], 'mentions' => [], 'logs' => []]) : ['metrics' => []];
    if (!$dbReady) {
        foreach ($snap['metrics'] as $m) {
            if (($m['platform'] ?? '') === $platform) $rows[] = $m;
        }
    }

    foreach ($rows as $r) { // posts the API already tracks, as seen in storage
        if ((string) ($r['source'] ?? '') === 'api') {
            $k = mfp_social_post_url_key($r['post_url'] ?? '');
            if ($k !== '') $apiUrlKeys[$k] = true;
        }
    }
    $missing = [];
    $dups = [];
    $inWindow = 0;
    $keepSet = $keepIds !== null ? array_flip($keepIds) : [];
    foreach ($rows as $r) {
        $ext = (string) ($r['external_post_id'] ?? '');
        $source = (string) ($r['source'] ?? '');
        $uk = mfp_social_post_url_key($r['post_url'] ?? '');
        if (($source === 'csv' || $source === 'manual') && $uk !== '' && isset($apiUrlKeys[$uk])) {
            $dups[] = $r;
            continue;
        }
        if ($keepIds !== null && $source === 'api' && $sinceTs > 0 && (int) strtotime((string) ($r['published_at'] ?? '')) >= $sinceTs) {
            $inWindow++;
            if (!isset($keepSet[$ext])) $missing[] = $r;
        }
    }
    if ($missing !== [] && count($missing) > max(5, (int) floor($inWindow / 2))) {
        $result['skipped'] = true;
        $result['note'] = 'rekonsiliasi ditunda: ' . count($missing) . ' dari ' . $inWindow . ' postingan tampak hilang sekaligus (dicek ulang di sync berikutnya)';
        $missing = [];
    }

    $drop = array_merge($missing, $dups);
    if ($drop === []) return $result;

    if ($dbReady) {
        $ids = array_values(array_filter(array_map(static fn($r) => (string) ($r['id'] ?? ''), $drop), static fn($id) => preg_match('/^[0-9a-f-]{36}$/i', $id) === 1));
        foreach (array_chunk($ids, 50) as $chunk) {
            mfp_curl('DELETE', $supabaseBase . '/rest/v1/social_post_metrics?workspace_id=eq.' . rawurlencode($workspaceId) . '&id=in.(' . implode(',', $chunk) . ')', $headers);
        }
        if ($snapshotFile !== '') @unlink(mfp_social_cache_path($snapshotFile, 'metrics'));
    }
    if ($snapshotFile !== '') {
        $dropKeys = [];
        foreach ($drop as $r) $dropKeys[$platform . '::' . (string) ($r['external_post_id'] ?? '')] = true;
        $snap['metrics'] = array_values(array_filter(
            $snap['metrics'],
            static fn($m) => !isset($dropKeys[($m['platform'] ?? '') . '::' . ($m['external_post_id'] ?? '')]),
        ));
        mfp_social_write_json($snapshotFile, $snap);
    }

    $result['removed_missing'] = count($missing);
    $result['removed_duplicates'] = count($dups);
    $parts = [];
    if ($missing !== []) $parts[] = count($missing) . ' postingan yang sudah tidak ada di akun dibuang';
    if ($dups !== []) $parts[] = count($dups) . ' duplikat (CSV/manual) digabung';
    $result['note'] = implode(', ', $parts);
    return $result;
}

function mfp_social_sync_instagram(array $conn, array $sec, array $taskLinks, array $serverDefaults = []): array {
    $token = trim((string) ($sec['access_token'] ?? ''));
    $cfg = is_array($conn['config'] ?? null) ? $conn['config'] : [];
    $igUserId = trim((string) ($cfg['ig_user_id'] ?? ''));
    $targetUsername = mfp_social_extract_ig_username((string) ($conn['handle'] ?? ''));

    $defaultToken = trim((string) ($serverDefaults['ig_token'] ?? ''));
    $defaultIgUserId = trim((string) ($serverDefaults['ig_user_id'] ?? ''));

    // Mode 1: Direct Graph API — the workspace's own token. The IG Business Account ID is found automatically
    //         from the token (Facebook-login token or Instagram-login token), so only a token is required.
    // Mode 2: Server Business Discovery (@username only using server token + default IG Business ID)
    $useDiscovery = false;
    $host = 'https://graph.facebook.com/' . MFP_META_GRAPH_VERSION;
    $nodeId = '';
    $pRes = null;
    $apiKind = 'facebook';
    if ($token !== '' && ($igUserId === '' || mfp_social_ig_is_login_token($token) || (string) ($cfg['api'] ?? '') === 'instagram_login')) {
        $acct = mfp_social_ig_resolve_account($token, $targetUsername);
        $token = $acct['token'];
        $igUserId = $acct['ig_user_id'];
        $host = $acct['host'];
        $nodeId = $acct['node'];
        $apiKind = $acct['api'];
        $pRes = $acct['profile'];
    } elseif ($token === '' || $igUserId === '') {
        if ($defaultToken !== '' && $defaultIgUserId !== '' && $targetUsername !== '') {
            $token = $defaultToken;
            $igUserId = $defaultIgUserId;
            $useDiscovery = true;
        } else {
            throw new RuntimeException(
                'Tempel Token Instagram/Meta (ID akun dicari otomatis), atau gunakan Connect with Instagram.'
            );
        }
    }
    if ($nodeId === '') $nodeId = $igUserId;

    $linkByUrl = [];
    foreach ($taskLinks as $tl) {
        $u = rtrim(strtolower((string) ($tl['url'] ?? '')), '/');
        if ($u !== '') $linkByUrl[$u] = $tl;
    }

    if (!$useDiscovery) {
        if ($pRes === null) {
            $probe = mfp_social_ig_probe_profile($host, $nodeId, $token);
            $pRes = $probe['profile'];
            if ($pRes === []) {
                throw new RuntimeException((string) ($probe['errors'][0] ?? 'Gagal terhubung ke Meta Graph API.'));
            }
        }

        // A different @username on a Facebook-login token is read through Business Discovery.
        $ownUsername = strtolower((string) ($pRes['username'] ?? ''));
        if ($apiKind === 'facebook' && $targetUsername !== '' && $ownUsername !== '' && strtolower($targetUsername) !== $ownUsername) {
            $useDiscovery = true;
        }
    }

    if ($useDiscovery) {
        if (!preg_match('/^[A-Za-z0-9._]{1,40}$/', $targetUsername)) {
            throw new RuntimeException('Format @username Instagram tidak valid.');
        }
        $bdFields = 'business_discovery.username(' . $targetUsername . '){username,name,followers_count,media_count,media.limit(20){id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,thumbnail_url,media_url}}';
        $bdUrl = 'https://graph.facebook.com/' . MFP_META_GRAPH_VERSION . '/' . rawurlencode($igUserId)
            . '?fields=' . rawurlencode($bdFields)
            . '&access_token=' . rawurlencode($token);
        [$bSt, $bRes] = mfp_curl('GET', $bdUrl, []);
        if ($bSt !== 200 || !is_array($bRes) || !empty($bRes['error']) || empty($bRes['business_discovery'])) {
            $errMsg = $bRes['error']['message'] ?? "Akun @{$targetUsername} bukan Instagram Business/Creator publik atau tidak ditemukan.";
            throw new RuntimeException((string) $errMsg);
        }

        $bd = $bRes['business_discovery'];
        $username = (string) ($bd['username'] ?? $targetUsername);
        $displayName = (string) ($bd['name'] ?? ('@' . $username));
        $followers = (int) ($bd['followers_count'] ?? $conn['followers_count'] ?? 0);
        $items = is_array($bd['media']['data'] ?? null) ? $bd['media']['data'] : [];

        $metrics = [];
        foreach ($items as $item) {
            $mid = (string) ($item['id'] ?? '');
            if ($mid === '') continue;
            $likes = (int) ($item['like_count'] ?? 0);
            $comments = (int) ($item['comments_count'] ?? 0);
            $er = $followers > 0 ? round((($likes + $comments) / $followers) * 100, 2) : 0.0;
            $permalink = (string) ($item['permalink'] ?? '');
            $linked = $linkByUrl[rtrim(strtolower($permalink), '/')] ?? null;
            $mType = strtoupper((string) ($item['media_product_type'] ?? $item['media_type'] ?? 'IMAGE'));
            $format = str_contains($mType, 'REEL') ? 'Reels' : (str_contains($mType, 'CAROUSEL') ? 'Carousel' : ($mType === 'VIDEO' ? 'Video' : 'Feed Post'));
            $caption = trim((string) ($item['caption'] ?? ''));
            $title = $caption !== '' ? mfp_social_substr(strtok($caption, "\n") ?: $caption, 0, 120) : "Instagram {$format}";

            $metrics[] = [
                'platform' => 'instagram',
                'external_post_id' => $mid,
                'post_url' => $permalink,
                'title' => $title,
                'format' => $format,
                'thumbnail_url' => $item['thumbnail_url'] ?? $item['media_url'] ?? null,
                'published_at' => (string) ($item['timestamp'] ?? gmdate('c')),
                'views' => 0,
                'reach' => 0,
                'likes' => $likes,
                'comments' => $comments,
                'shares' => 0,
                'saves' => 0,
                'clicks' => 0,
                'engagement_rate' => $er,
                'campaign_id' => $linked['content_tasks']['campaign_id'] ?? null,
                'task_id' => $linked['task_id'] ?? null,
                'media_link_id' => $linked['id'] ?? null,
                'source' => 'api',
            ];
        }

        return [
            'connection' => [
                'platform' => 'instagram',
                'display_name' => $displayName,
                'handle' => '@' . ltrim($username, '@'),
                'status' => 'connected',
                'followers_count' => $followers,
                'config' => array_merge($cfg, ['mode' => 'discovery']),
                'last_synced_at' => gmdate('c'),
                'last_error' => null,
            ],
            'metrics' => $metrics,
            'mentions' => [],
            'summary' => "Synced " . count($metrics) . " Instagram posts (@" . ltrim($username, '@') . " • Discovery)",
        ];
    }

    $username = (string) ($pRes['username'] ?? $conn['handle'] ?? 'instagram');
    $displayName = (string) ($pRes['name'] ?? ('@' . $username));
    $followers = (int) ($pRes['followers_count'] ?? $conn['followers_count'] ?? 0);

    // Page through ALL of the account's media (newest first), not only the latest few.
    $mediaFields = 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,thumbnail_url,media_url';
    $items = [];
    $after = '';
    $mediaPages = 0;
    $mediaComplete = true;
    $syncStartedAt = microtime(true);
    $budget = mfp_social_sync_budget();
    while (true) {
        $mediaUrl = $host . '/' . rawurlencode($nodeId) . '/media?fields=' . $mediaFields . '&limit=50'
            . ($after !== '' ? '&after=' . rawurlencode($after) : '')
            . '&access_token=' . rawurlencode($token);
        [$mSt, $mRes] = mfp_curl('GET', $mediaUrl, []);
        if ($mSt !== 200 || !is_array($mRes)) {
            if ($mediaPages === 0) {
                throw new RuntimeException((string) ($mRes['error']['message'] ?? 'Gagal membaca daftar media Instagram.'));
            }
            $mediaComplete = false;
            break; // keep what we already have rather than failing the whole sync
        }
        foreach ((is_array($mRes['data'] ?? null) ? $mRes['data'] : []) as $mediaItem) {
            $items[] = $mediaItem;
        }
        $mediaPages++;
        $after = (string) ($mRes['paging']['cursors']['after'] ?? '');
        if (empty($mRes['paging']['next']) || $after === '') break; // reached the oldest post
        if ($mediaPages >= MFP_IG_MAX_MEDIA_PAGES || count($items) >= MFP_IG_MAX_MEDIA || (microtime(true) - $syncStartedAt) > $budget * 0.4) {
            $mediaComplete = false;
            break;
        }
    }

    $metrics = [];
    $mentions = [];
    $allIds = [];
    $commentTargets = [];
    // Per-post bookkeeping lives in a local file, not in the connection row, so it is never re-downloaded from Supabase.
    $stateFile = (string) ($serverDefaults['state_file'] ?? '');
    $igState = $stateFile !== '' ? mfp_social_read_json($stateFile, []) : [];
    $syncedCounts = is_array($igState['comment_sync'] ?? null) ? $igState['comment_sync'] : [];
    foreach ($items as $idx => $item) {
        $mid = (string) ($item['id'] ?? '');
        if ($mid === '') continue;
        $allIds[] = $mid;
        $cnt = (int) ($item['comments_count'] ?? 0);
        // Re-read a post's comments when its count moved (or it is among the newest); otherwise what we have is complete.
        if ($cnt > 0 && ($idx < MFP_IG_COMMENT_RECHECK || !isset($syncedCounts[$mid]) || (int) $syncedCounts[$mid] !== $cnt)) {
            $commentTargets[$mid] = ['count' => $cnt, 'title' => '', 'permalink' => (string) ($item['permalink'] ?? '')];
        }
    }

    // Insights: the newest posts every time, the rest in a rotating window so older posts are refreshed over time.
    $insightIds = array_slice($allIds, 0, MFP_IG_INSIGHT_HEAD);
    $rest = array_slice($allIds, MFP_IG_INSIGHT_HEAD);
    $restCount = count($rest);
    $insightOffset = $restCount > 0 ? ((int) ($igState['insight_offset'] ?? 0)) % $restCount : 0;
    $rotated = $restCount > 0 ? array_merge(array_slice($rest, $insightOffset), array_slice($rest, 0, $insightOffset)) : [];
    $insightsByMid = [];
    $insightFailure = null;
    $insightDeadline = $syncStartedAt + $budget * 0.55;
    $insightQueue = array_merge($insightIds, $rotated);
    $insightsDone = 0;
    foreach (array_chunk($insightQueue, 100) as $ci => $slice) {
        if ($ci > 0 && microtime(true) > $insightDeadline) break;
        $part = mfp_social_ig_fetch_insights($host, $token, $slice, $insightFailure);
        $insightsByMid += $part;
        $insightsDone += count($slice);
    }
    $nextInsightOffset = $restCount > 0 ? ($insightOffset + max(0, $insightsDone - count($insightIds))) % $restCount : 0;
    // Reach/views need insights permission; say why when none came back instead of silently showing zeros.
    $insightError = null;
    if ($insightQueue !== [] && $insightsByMid === []) {
        $insightError = mfp_social_substr((string) ($insightFailure ?? 'Meta tidak mengembalikan data insights'), 0, 220);
        $insightError .= mfp_social_substr(mfp_social_ig_permission_note(mfp_social_ig_token_permissions($host, $token)), 0, 260);
    }

    // Comments + replies of every post that needs it, paged to the end, until the time budget is spent.
    $commentDeadline = $syncStartedAt + $budget;
    $commentsByMid = mfp_social_ig_read_comments($host, $token, array_keys($commentTargets), $commentDeadline, $commentsOk, $commentsPending);
    foreach ($commentsOk as $okMid) {
        $syncedCounts[$okMid] = $commentTargets[$okMid]['count'];
    }
    // Forget posts that no longer exist so the map cannot grow without bound.
    if ($mediaComplete) {
        $syncedCounts = array_intersect_key($syncedCounts, array_flip($allIds));
    }

    foreach ($items as $item) {
        $mid = (string) ($item['id'] ?? '');
        if ($mid === '') continue;
        $likes = (int) ($item['like_count'] ?? 0);
        $comments = (int) ($item['comments_count'] ?? 0);
        $reach = 0;
        $saves = 0;
        $shares = 0;

        $viewsInsight = 0;
        if (isset($insightsByMid[$mid])) {
            $ins = $insightsByMid[$mid];
            $reach = (int) ($ins['reach'] ?? 0);
            $saves = (int) ($ins['saved'] ?? 0);
            $shares = (int) ($ins['shares'] ?? 0);
            $viewsInsight = (int) ($ins['views'] ?? 0);
        }

        $views = $viewsInsight > 0 ? $viewsInsight : $reach;
        $inter = $likes + $comments + $saves + $shares;
        $denom = mfp_social_er_denominator($inter, $reach, $views, $followers);
        $er = $denom > 0 ? round(($inter / $denom) * 100, 2) : 0.0;
        $permalink = (string) ($item['permalink'] ?? '');
        $linked = $linkByUrl[rtrim(strtolower($permalink), '/')] ?? null;
        $mType = strtoupper((string) ($item['media_product_type'] ?? $item['media_type'] ?? 'IMAGE'));
        $format = str_contains($mType, 'REEL') ? 'Reels' : (str_contains($mType, 'CAROUSEL') ? 'Carousel' : ($mType === 'VIDEO' ? 'Video' : 'Feed Post'));
        $caption = trim((string) ($item['caption'] ?? ''));
        $title = $caption !== '' ? mfp_social_substr(strtok($caption, "\n") ?: $caption, 0, 120) : "Instagram {$format}";

        $metrics[] = [
            'platform' => 'instagram',
            'external_post_id' => $mid,
            'post_url' => $permalink,
            'title' => $title,
            'format' => $format,
            'thumbnail_url' => $item['thumbnail_url'] ?? $item['media_url'] ?? null,
            'published_at' => (string) ($item['timestamp'] ?? gmdate('c')),
            'views' => $views,
            'reach' => $reach,
            'likes' => $likes,
            'comments' => $comments,
            'shares' => $shares,
            'saves' => $saves,
            'clicks' => 0,
            'engagement_rate' => $er,
            'campaign_id' => $linked['content_tasks']['campaign_id'] ?? null,
            'task_id' => $linked['task_id'] ?? null,
            'media_link_id' => $linked['id'] ?? null,
            'source' => 'api',
        ];
        if (!isset($insightsByMid[$mid])) {
            // No fresh insights this round (outside the time window): the saver keeps the earlier reach/views/saves/shares.
            $metrics[count($metrics) - 1]['_no_insights'] = true;
        }

        foreach ($commentsByMid[$mid] ?? [] as $cm) {
            $cid = (string) ($cm['id'] ?? '');
            $cTxt = trim((string) ($cm['text'] ?? ''));
            if ($cid === '' || $cTxt === '') continue;
            $mentions[] = [
                'platform' => 'instagram',
                'external_comment_id' => $cid,
                'author_handle' => '@' . ltrim((string) ($cm['username'] ?? 'user'), '@'),
                'post_title' => $title,
                'post_url' => $permalink,
                'comment_text' => mfp_social_substr($cTxt, 0, MFP_IG_COMMENT_MAX_CHARS),
                'sentiment' => mfp_social_classify_sentiment($cTxt),
                'commented_at' => (string) ($cm['timestamp'] ?? gmdate('c')),
            ];
        }
    }

    return [
        'connection' => [
            'platform' => 'instagram',
            'display_name' => $displayName,
            'handle' => '@' . ltrim($username, '@'),
            'status' => 'connected',
            'followers_count' => $followers,
            'config' => array_merge($cfg, [
                'ig_user_id' => $igUserId, 'mode' => 'graph', 'api' => $apiKind, 'insights_error' => $insightError,
                'media_count' => (int) ($pRes['media_count'] ?? 0), 'posts_read' => count($metrics),
                'media_complete' => $mediaComplete, 'comments_pending' => $commentsPending, 'comments_read' => count($mentions),
            ]),
            'last_synced_at' => gmdate('c'),
            'last_error' => null,
        ],
        'metrics' => $metrics,
        'mentions' => $mentions,
        // Written only after the rows were saved, so a failed save is simply retried by the next sync.
        'post_persist' => $stateFile !== '' ? ['file' => $stateFile, 'data' => ['comment_sync' => $syncedCounts, 'insight_offset' => $nextInsightOffset]] : null,
        // Never judge "missing" posts from a list that was cut short by the time budget.
        'reconcile' => $mediaComplete ? mfp_social_build_reconcile('instagram', $metrics) : null,
        'summary' => "Synced " . count($metrics) . " Instagram posts, " . count($mentions) . " komentar (@" . ltrim($username, '@') . ")"
            . ($mediaComplete ? '' : ' • daftar postingan belum selesai dibaca, dilanjutkan di sinkronisasi berikutnya')
            . ($commentsPending > 0 ? " • {$commentsPending} postingan masih menunggu pembacaan komentar (dilanjutkan otomatis)" : '')
            . ($insightError !== null ? " • reach/views kosong: {$insightError}" : ''),
    ];
}

function mfp_social_sync_tiktok(array $conn, array $sec, array $taskLinks): array {
    $token = trim((string) ($sec['access_token'] ?? ''));
    if ($token === '') {
        throw new RuntimeException('TikTok Access Token belum diisi (gunakan Import TikTok CSV untuk sinkronisasi tanpa OAuth).');
    }

    [$uSt, $uRes] = mfp_curl('GET', 'https://open.tiktokapis.com/v2/user/info/?fields=display_name,username,follower_count', [
        'Authorization: Bearer ' . $token,
    ]);
    if ($uSt !== 200 || !is_array($uRes) || !empty($uRes['error']['code']) && $uRes['error']['code'] !== 'ok') {
        $msg = $uRes['error']['message'] ?? 'TikTok token tidak valid atau expired.';
        throw new RuntimeException((string) $msg);
    }

    $uData = $uRes['data']['user'] ?? [];
    $username = (string) ($uData['username'] ?? $conn['handle'] ?? 'tiktok');
    $followers = (int) ($uData['follower_count'] ?? $conn['followers_count'] ?? 0);

    [$vSt, $vRes] = mfp_curl('POST', 'https://open.tiktokapis.com/v2/video/list/?fields=id,title,video_description,share_url,create_time,cover_image_url,view_count,like_count,comment_count,share_count', [
        'Authorization: Bearer ' . $token,
        'Content-Type: application/json',
    ], mfp_social_json(['max_count' => 20]));

    $linkByUrl = [];
    foreach ($taskLinks as $tl) {
        $u = rtrim(strtolower((string) ($tl['url'] ?? '')), '/');
        if ($u !== '') $linkByUrl[$u] = $tl;
    }

    $metrics = [];
    $videos = $vRes['data']['videos'] ?? [];
    if ($vSt === 200 && is_array($videos)) {
        foreach ($videos as $v) {
            $vid = (string) ($v['id'] ?? '');
            if ($vid === '') continue;
            $views = (int) ($v['view_count'] ?? 0);
            $likes = (int) ($v['like_count'] ?? 0);
            $comments = (int) ($v['comment_count'] ?? 0);
            $shares = (int) ($v['share_count'] ?? 0);
            $er = $views > 0 ? round((($likes + $comments + $shares) / $views) * 100, 2) : 0.0;
            $url = (string) ($v['share_url'] ?? '');
            $linked = $linkByUrl[rtrim(strtolower($url), '/')] ?? null;
            $title = trim((string) ($v['title'] ?? $v['video_description'] ?? 'TikTok Video'));

            $metrics[] = [
                'platform' => 'tiktok',
                'external_post_id' => $vid,
                'post_url' => $url,
                'title' => mfp_social_substr($title !== '' ? $title : 'TikTok Video', 0, 140),
                'format' => 'Short Video',
                'thumbnail_url' => $v['cover_image_url'] ?? null,
                'published_at' => !empty($v['create_time']) ? gmdate('c', (int) $v['create_time']) : gmdate('c'),
                'views' => $views,
                'reach' => $views,
                'likes' => $likes,
                'comments' => $comments,
                'shares' => $shares,
                'saves' => 0,
                'clicks' => 0,
                'engagement_rate' => $er,
                'campaign_id' => $linked['content_tasks']['campaign_id'] ?? null,
                'task_id' => $linked['task_id'] ?? null,
                'media_link_id' => $linked['id'] ?? null,
                'source' => 'api',
            ];
        }
    }

    return [
        'connection' => [
            'platform' => 'tiktok',
            'display_name' => (string) ($uData['display_name'] ?? 'TikTok Creator'),
            'handle' => '@' . ltrim($username, '@'),
            'status' => 'connected',
            'followers_count' => $followers,
            'config' => is_array($conn['config'] ?? null) ? $conn['config'] : [],
            'last_synced_at' => gmdate('c'),
            'last_error' => null,
        ],
        'metrics' => $metrics,
        'mentions' => [],
        'summary' => "Synced " . count($metrics) . " TikTok videos",
    ];
}

function mfp_social_sync_website(
    array $conn,
    string $storeDir,
    string $wsKey,
    string $workspaceId,
    string $siteToken,
    bool $isTestOnly = false
): array {
    $cfg = is_array($conn['config'] ?? null) ? $conn['config'] : [];
    $rawSiteUrl = trim((string) ($cfg['site_url'] ?? ($conn['handle'] ?? '')));
    $siteUrl = mfp_social_validate_external_url($rawSiteUrl);
    if ($siteUrl === null) {
        throw new RuntimeException('Masukkan URL website yang valid (contoh: https://namadomain.com).');
    }

    $probe = mfp_social_probe_website($siteUrl, $siteToken, true);
    $liveStats = mfp_social_read_live_web_stats($storeDir, $wsKey);
    if (!$probe['script_detected'] && ($liveStats['total_pageviews'] > 0 || !empty($liveStats['last_hit_at']))) {
        $probe['script_detected'] = true;
    }

    $parsedHost = (string) (parse_url($siteUrl, PHP_URL_HOST) ?? $siteUrl);
    $displayName = trim((string) ($conn['display_name'] ?? ''));
    if ($displayName === '' || strtolower($displayName) === 'website') {
        $displayName = $probe['page_title'] !== '' ? $probe['page_title'] : $parsedHost;
    }

    if (!$isTestOnly) {
        mfp_social_write_site_reg($storeDir, $siteToken, $workspaceId, $siteUrl, $displayName);
        mfp_social_write_live_web_probe($storeDir, $wsKey, $probe);
    }

    $uniqueVisitors = $liveStats['unique_visitors'];
    $activeVisitors = $liveStats['active_visitors'];
    $totalPageviews = $liveStats['total_pageviews'];
    $rawPaths = is_array($liveStats['paths'] ?? null) ? $liveStats['paths'] : [];
    uasort($rawPaths, static fn($a, $b) => ((int) ($b['views'] ?? 0)) <=> ((int) ($a['views'] ?? 0)));
    $topPaths = array_slice($rawPaths, 0, 25, true);

    $metrics = [];
    foreach ($topPaths as $pathKey => $entry) {
        if (!is_array($entry)) continue;
        $views = max(0, (int) ($entry['views'] ?? 0));
        if ($views <= 0) continue;
        $cleanPath = (string) ($entry['clean_path'] ?? $pathKey);
        $pathVisitors = count(is_array($entry['visitor_hashes'] ?? null) ? $entry['visitor_hashes'] : []);
        $reach = max($pathVisitors, 1);
        $shareRate = $uniqueVisitors > 0 ? round(min(100, ($reach / $uniqueVisitors) * 100), 2) : 0.0;
        $pageTitle = trim((string) ($entry['title'] ?? ''));
        $utmSource = trim((string) ($entry['utm_source'] ?? ''));
        $metrics[] = [
            'platform' => 'website',
            'external_post_id' => 'web_' . md5((string) $pathKey),
            'post_url' => $siteUrl . (str_starts_with((string) $pathKey, '/') ? (string) $pathKey : '/' . (string) $pathKey),
            'title' => $pageTitle !== '' && $pageTitle !== $cleanPath ? ($cleanPath . ' — ' . $pageTitle) : $cleanPath,
            'format' => $utmSource !== '' ? ('UTM: ' . $utmSource) : 'Web Page',
            'published_at' => (string) ($entry['last_hit_at'] ?? gmdate('c')),
            'views' => $views,
            'reach' => $reach,
            'likes' => 0,
            'comments' => 0,
            'shares' => 0,
            'saves' => 0,
            'clicks' => $views,
            'engagement_rate' => $shareRate,
            'source' => 'api',
        ];
    }

    if (empty($metrics) && $probe['online']) {
        $metrics[] = [
            'platform' => 'website',
            'external_post_id' => 'web_' . md5('/'),
            'post_url' => $siteUrl . '/',
            'title' => '/ — ' . ($probe['page_title'] !== '' ? $probe['page_title'] : $parsedHost),
            'format' => 'Homepage Monitor',
            'published_at' => gmdate('c'),
            'views' => $totalPageviews,
            'reach' => $uniqueVisitors,
            'likes' => 0,
            'comments' => 0,
            'shares' => 0,
            'saves' => 0,
            'clicks' => $totalPageviews,
            'engagement_rate' => 0,
            'source' => 'api',
        ];
    }

    $cfg['site_url'] = $siteUrl;
    $cfg['site_token'] = $siteToken;
    $cfg['tracker_script'] = mfp_social_tracker_script($siteToken);
    $cfg['probe'] = $probe;

    $statusStr = $probe['online']
        ? "Online (HTTP {$probe['http_status']} • {$probe['latency_ms']}ms) • {$activeVisitors} active / {$uniqueVisitors} visitors / {$totalPageviews} views"
        : ("Down (" . ($probe['error'] ?? ('HTTP ' . $probe['http_status'])) . ")");

    return [
        'connection' => [
            'platform' => 'website',
            'display_name' => $displayName,
            'handle' => $parsedHost,
            'status' => $probe['online'] ? 'connected' : 'error',
            'followers_count' => $uniqueVisitors,
            'config' => $cfg,
            'last_synced_at' => gmdate('c'),
            'last_error' => $probe['online'] ? null : ($probe['error'] ?? ('HTTP ' . $probe['http_status'])),
        ],
        'metrics' => $metrics,
        'mentions' => [],
        'summary' => $statusStr,
    ];
}

/**
 * Denominator of an engagement rate. Reach is only trusted when it can hold the interactions of the people it reached
 * (Meta returns a tiny reach for some older posts: 6 accounts "reached" but 96 likes would give 1600%). Otherwise views,
 * then followers; 0 when nothing credible is left.
 */
function mfp_social_er_denominator(int $interactions, int $reach, int $views, int $followers = 0): int {
    if ($reach > 0 && $reach >= $interactions) return $reach;
    if ($views > 0 && $views >= $interactions) return $views;
    return $followers > 0 ? $followers : 0;
}

/**
 * Keeps one metrics row inside the column limits of social_post_metrics (counters are int4, engagement_rate is numeric(6,2)):
 * a post with tiny reach and many likes would otherwise abort the whole batch with "numeric field overflow".
 */
function mfp_social_clamp_metrics_row(array $row): array {
    foreach (['views', 'reach', 'likes', 'comments', 'shares', 'saves', 'clicks'] as $k) {
        if (isset($row[$k])) $row[$k] = (int) min(2147483647, max(0, (float) $row[$k]));
    }
    if (isset($row['engagement_rate'])) {
        $er = (float) $row['engagement_rate'];
        $row['engagement_rate'] = is_finite($er) ? round(min(9999.99, max(0.0, $er)), 2) : 0.0;
    }
    return $row;
}

/**
 * Persist connection, metrics & mentions to local snapshot AND only delta-changed rows to Supabase
 * with Prefer: return=minimal so background/manual syncs consume minimal Supabase egress.
 */
function mfp_social_persist_bundle(array $opts): array {
    $dbReady = (bool) ($opts['db_ready'] ?? false);
    $supabaseBase = (string) ($opts['supabase_base'] ?? '');
    $jsonAdminHeaders = (array) ($opts['json_admin_headers'] ?? []);
    $workspaceId = (string) ($opts['workspace_id'] ?? '');
    $snapshotFile = (string) ($opts['snapshot_file'] ?? '');
    $conn = $opts['connection'] ?? null;
    $metrics = is_array($opts['metrics'] ?? null) ? $opts['metrics'] : [];
    $mentions = is_array($opts['mentions'] ?? null) ? $opts['mentions'] : [];
    $logEntry = is_array($opts['log_entry'] ?? null) ? $opts['log_entry'] : null;
    $deltaOnly = (bool) ($opts['delta_only'] ?? true);
    $pushConnToDb = (bool) ($opts['push_conn_to_db'] ?? true);
    $pushLogToDb = (bool) ($opts['push_log_to_db'] ?? true);

    $snap = mfp_social_read_json($snapshotFile, ['connections' => [], 'metrics' => [], 'mentions' => [], 'logs' => []]);
    $dbRowsSent = 0;

    if (is_array($conn)) {
        $conn['workspace_id'] = $workspaceId;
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

        if ($dbReady && $pushConnToDb && $supabaseBase !== '' && !empty($jsonAdminHeaders)) {
            $allowedKeys = ['workspace_id', 'platform', 'display_name', 'handle', 'status', 'followers_count', 'config', 'last_synced_at', 'last_error', 'created_by'];
            $dbConn = [];
            foreach ($allowedKeys as $ak) {
                if (array_key_exists($ak, $conn)) {
                    $dbConn[$ak] = $conn[$ak];
                }
            }
            $dbConn['platform'] = mfp_social_to_db_platform((string) ($conn['platform'] ?? ''));
            $dbConn['updated_at'] = gmdate('c');
            $headers = array_merge($jsonAdminHeaders, ['Prefer: resolution=merge-duplicates,return=minimal']);
            [$dbSt, $dbRes] = mfp_curl('POST', $supabaseBase . '/rest/v1/social_connections?on_conflict=workspace_id,platform', $headers, mfp_social_json($dbConn));
            if ($dbSt >= 400) {
                $dbMsg = is_array($dbRes) ? ($dbRes['message'] ?? json_encode($dbRes)) : 'HTTP ' . $dbSt;
                throw new RuntimeException('Gagal menyimpan koneksi ke Supabase: ' . $dbMsg);
            }
            $dbRowsSent += 1;
        }
    }

    if (!empty($metrics)) {
        $byKey = [];
        foreach ($snap['metrics'] as $existing) {
            $key = ($existing['platform'] ?? '') . '::' . ($existing['external_post_id'] ?? '');
            $byKey[$key] = $existing;
        }

        $changedDbRows = [];
        foreach ($metrics as $row) {
            $row['workspace_id'] = $workspaceId;
            $row['synced_at'] = gmdate('c');
            $key = ($row['platform'] ?? '') . '::' . ($row['external_post_id'] ?? '');
            $prev = $byKey[$key] ?? null;
            $row['id'] = $prev['id'] ?? bin2hex(random_bytes(8));
            if (!empty($row['_no_insights'])) {
                if ($prev) {
                    foreach (['views', 'reach', 'shares', 'saves'] as $keep) {
                        if (isset($prev[$keep])) $row[$keep] = $prev[$keep];
                    }
                    // Likes/comments are fresh, so the rate is recomputed on the kept reach/views (without followers: keep this round's own rate if nothing credible).
                    $keptInter = (int) ($row['likes'] ?? 0) + (int) ($row['comments'] ?? 0) + (int) ($row['saves'] ?? 0) + (int) ($row['shares'] ?? 0);
                    $keptDenom = mfp_social_er_denominator($keptInter, (int) ($row['reach'] ?? 0), (int) ($row['views'] ?? 0), 0);
                    if ($keptDenom > 0) $row['engagement_rate'] = round(($keptInter / $keptDenom) * 100, 2);
                }
            }
            unset($row['_no_insights']);
            $row = mfp_social_clamp_metrics_row($row);

            $isChanged = !$prev
                || (int) ($prev['views'] ?? -1) !== (int) ($row['views'] ?? 0)
                || (int) ($prev['reach'] ?? -1) !== (int) ($row['reach'] ?? 0)
                || (int) ($prev['likes'] ?? -1) !== (int) ($row['likes'] ?? 0)
                || (int) ($prev['comments'] ?? -1) !== (int) ($row['comments'] ?? 0)
                || (int) ($prev['shares'] ?? -1) !== (int) ($row['shares'] ?? 0)
                || (int) ($prev['saves'] ?? -1) !== (int) ($row['saves'] ?? 0)
                || (int) ($prev['clicks'] ?? -1) !== (int) ($row['clicks'] ?? 0)
                || abs((float) ($prev['engagement_rate'] ?? -1) - (float) ($row['engagement_rate'] ?? 0)) > 0.005
                || (string) ($prev['title'] ?? '') !== (string) ($row['title'] ?? '')
                || (string) ($prev['task_id'] ?? '') !== (string) ($row['task_id'] ?? '');

            $byKey[$key] = array_merge($prev ?? [], $row);
            if (!$deltaOnly || $isChanged) {
                $dbRow = $row;
                unset($dbRow['id']);
                $dbRow['platform'] = mfp_social_to_db_platform((string) ($row['platform'] ?? ''));
                $changedDbRows[] = $dbRow;
            }
        }

        $list = array_values($byKey);
        usort($list, static fn($a, $b) => strcmp((string) ($b['published_at'] ?? ''), (string) ($a['published_at'] ?? '')));
        $snap['metrics'] = array_slice($list, 0, 5000);

        if ($dbReady && !empty($changedDbRows) && $supabaseBase !== '' && !empty($jsonAdminHeaders)) {
            $headers = array_merge($jsonAdminHeaders, ['Prefer: resolution=merge-duplicates,return=minimal']);
            foreach (array_chunk($changedDbRows, 100) as $batch) {
                [$dbSt, $dbRes] = mfp_curl('POST', $supabaseBase . '/rest/v1/social_post_metrics?on_conflict=workspace_id,platform,external_post_id', $headers, mfp_social_json($batch));
                if ($dbSt >= 400) {
                    $dbMsg = is_array($dbRes) ? ($dbRes['message'] ?? json_encode($dbRes)) : 'HTTP ' . $dbSt;
                    throw new RuntimeException('Gagal menyimpan metrik ke Supabase: ' . $dbMsg);
                }
                $dbRowsSent += count($batch);
            }
        }
    }

    if (!empty($mentions)) {
        $byKey = [];
        foreach ($snap['mentions'] as $existing) {
            $key = ($existing['platform'] ?? '') . '::' . ($existing['external_comment_id'] ?? '');
            $byKey[$key] = $existing;
        }
        $newDbMentions = [];
        foreach ($mentions as $row) {
            $row['workspace_id'] = $workspaceId;
            $key = ($row['platform'] ?? '') . '::' . ($row['external_comment_id'] ?? '');
            $prev = $byKey[$key] ?? null;
            $row['id'] = $prev['id'] ?? bin2hex(random_bytes(8));
            $byKey[$key] = array_merge($prev ?? [], $row);
            if (!$deltaOnly || !$prev) {
                $dbRow = $row;
                unset($dbRow['id']);
                $dbRow['platform'] = mfp_social_to_db_platform((string) ($row['platform'] ?? ''));
                $newDbMentions[] = $dbRow;
            }
        }
        $list = array_values($byKey);
        usort($list, static fn($a, $b) => strcmp((string) ($b['commented_at'] ?? ''), (string) ($a['commented_at'] ?? '')));
        $snap['mentions'] = array_slice($list, 0, 20000);

        if ($dbReady && !empty($newDbMentions) && $supabaseBase !== '' && !empty($jsonAdminHeaders)) {
            $headers = array_merge($jsonAdminHeaders, ['Prefer: resolution=merge-duplicates,return=minimal']);
            foreach (array_chunk($newDbMentions, 200) as $mBatch) {
                [$mSt, $mRes] = mfp_curl('POST', $supabaseBase . '/rest/v1/social_mentions?on_conflict=workspace_id,platform,external_comment_id', $headers, mfp_social_json($mBatch));
                if ($mSt >= 400) {
                    $mMsg = is_array($mRes) ? ($mRes['message'] ?? json_encode($mRes)) : 'HTTP ' . $mSt;
                    throw new RuntimeException('Gagal menyimpan komentar ke Supabase: ' . $mMsg);
                }
                $dbRowsSent += count($mBatch);
            }
        }
    }

    $reconcileOpt = is_array($opts['reconcile'] ?? null) ? $opts['reconcile'] : null;
    if ($reconcileOpt !== null) {
        // Reconcile reads the stored posts back from Supabase (~100-200 KB). Run it when the list of posts the
        // platform returns changed (new / deleted post) or at most every 6 hours; a backfill that syncs every few
        // minutes would otherwise download them every time.
        $stampFile = dirname($snapshotFile) . '/reconcile_' . basename($snapshotFile);
        $recPlatform = (string) ($reconcileOpt['platform'] ?? '');
        $keep = array_map('strval', (array) ($reconcileOpt['keep_ids'] ?? []));
        sort($keep);
        $sig = md5(implode(',', $keep));
        $stamp = mfp_social_read_json($stampFile, []);
        $last = is_array($stamp[$recPlatform] ?? null) ? $stamp[$recPlatform] : [];
        $recentSame = (($last['sig'] ?? '') === $sig) && (time() - (int) ($last['at'] ?? 0)) < 21600;
        if (!$recentSame) {
            mfp_social_write_json($snapshotFile, $snap); // reconcile re-reads the snapshot
            $rec = mfp_social_reconcile_posts($reconcileOpt + [
                'db_ready' => $dbReady, 'supabase_base' => $supabaseBase, 'json_admin_headers' => $jsonAdminHeaders,
                'workspace_id' => $workspaceId, 'snapshot_file' => $snapshotFile,
            ]);
            $snap = mfp_social_read_json($snapshotFile, ['connections' => [], 'metrics' => [], 'mentions' => [], 'logs' => []]);
            if ($rec['note'] !== '' && $logEntry !== null) {
                $logEntry['summary'] = (string) ($logEntry['summary'] ?? '') . ' • rapikan data: ' . $rec['note'];
            }
            if (empty($rec['skipped']) && $recPlatform !== '') {
                $stamp[$recPlatform] = ['sig' => $sig, 'at' => time()];
                mfp_social_write_json($stampFile, $stamp);
            }
        }
        $dbRowsSent += 0;
    }

    if ($logEntry !== null) {
        $logEntry['workspace_id'] = $workspaceId;
        $logEntry['created_at'] = $logEntry['created_at'] ?? gmdate('c');
        $localEntry = $logEntry;
        $localEntry['id'] = bin2hex(random_bytes(8));
        array_unshift($snap['logs'], $localEntry);
        $snap['logs'] = array_slice($snap['logs'], 0, 30);

        if ($dbReady && $pushLogToDb && $supabaseBase !== '' && !empty($jsonAdminHeaders)) {
            $dbEntry = $logEntry;
            $dbEntry['platform'] = mfp_social_to_db_platform((string) ($logEntry['platform'] ?? ''));
            $headers = array_merge($jsonAdminHeaders, ['Prefer: return=minimal']);
            mfp_curl('POST', $supabaseBase . '/rest/v1/social_sync_logs', $headers, mfp_social_json($dbEntry));
        }
    }

    mfp_social_write_json($snapshotFile, $snap);
    $post = is_array($opts['post_persist'] ?? null) ? $opts['post_persist'] : null;
    if ($post !== null && !empty($post['file']) && is_array($post['data'] ?? null)) {
        mfp_social_write_json((string) $post['file'], $post['data']);
    }
    return ['db_rows_sent' => $dbRowsSent];
}
