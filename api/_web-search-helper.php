<?php
declare(strict_types=1);

/**
 * Live Internet Search & SSRF-Safe Webpage Reader for MediaFlow Pro AI Assistant.
 * Uses pure PHP + cURL + regex/PCRE parsing (no php-xml / DOMDocument extension required).
 */

function mfp_web_is_blocked_ip(string $ip): bool {
    if ($ip === '') return true;
    $valid = filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE);
    if ($valid === false) {
        return true;
    }
    if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
        $long = ip2long($ip);
        if ($long !== false) {
            $cgnatStart = ip2long('100.64.0.0');
            $cgnatEnd = ip2long('100.127.255.255');
            if ($long >= $cgnatStart && $long <= $cgnatEnd) {
                return true;
            }
        }
    }
    return false;
}

function mfp_web_validate_public_url(string $url): array {
    $url = trim($url);
    if ($url === '' || strlen($url) > 2048) {
        return ['ok' => false, 'error' => 'Invalid URL length'];
    }
    $parts = @parse_url($url);
    if (!is_array($parts)) {
        return ['ok' => false, 'error' => 'Malformed URL'];
    }
    $scheme = strtolower((string) ($parts['scheme'] ?? ''));
    if (!in_array($scheme, ['http', 'https'], true)) {
        return ['ok' => false, 'error' => 'Only http and https URLs are supported'];
    }
    if (!empty($parts['user']) || !empty($parts['pass'])) {
        return ['ok' => false, 'error' => 'Authenticated URLs are blocked'];
    }
    $host = strtolower(trim((string) ($parts['host'] ?? ''), '.[]'));
    if ($host === '' || $host === 'localhost' || str_ends_with($host, '.local') || str_ends_with($host, '.internal') || str_ends_with($host, '.localhost')) {
        return ['ok' => false, 'error' => 'Private or local hostnames are blocked'];
    }

    if (filter_var($host, FILTER_VALIDATE_IP)) {
        if (mfp_web_is_blocked_ip($host)) {
            return ['ok' => false, 'error' => 'Private or reserved IP addresses are blocked'];
        }
        return ['ok' => true, 'url' => $url, 'host' => $host, 'ips' => [$host]];
    }

    $ips = @gethostbynamel($host);
    if (!is_array($ips) || empty($ips)) {
        return ['ok' => false, 'error' => "Could not resolve host: $host"];
    }
    foreach ($ips as $ip) {
        if (mfp_web_is_blocked_ip((string) $ip)) {
            return ['ok' => false, 'error' => 'Resolved host points to a private or reserved network'];
        }
    }
    return ['ok' => true, 'url' => $url, 'host' => $host, 'ips' => $ips];
}

function mfp_web_resolve_redirect(string $baseUrl, string $location): string {
    $location = trim($location);
    if ($location === '') return '';
    if (preg_match('#^https?://#i', $location)) {
        return $location;
    }
    $base = @parse_url($baseUrl);
    if (!is_array($base) || empty($base['scheme']) || empty($base['host'])) return '';
    $scheme = $base['scheme'];
    $host = $base['host'];
    $port = isset($base['port']) ? ':' . $base['port'] : '';
    if (str_starts_with($location, '//')) {
        return $scheme . ':' . $location;
    }
    if (str_starts_with($location, '/')) {
        return $scheme . '://' . $host . $port . $location;
    }
    $basePath = (string) ($base['path'] ?? '/');
    $dir = preg_replace('#/[^/]*$#', '/', $basePath) ?: '/';
    return $scheme . '://' . $host . $port . $dir . $location;
}

function mfp_web_clean_text(string $raw): string {
    $decoded = html_entity_decode($raw, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $decoded = preg_replace('/\s+/u', ' ', $decoded) ?? $decoded;
    return trim($decoded);
}

function mfp_web_curl_get_raw(string $url, int $timeoutSec = 8, int $maxBytes = 524288): array {
    $ch = curl_init($url);
    $body = '';
    $truncated = false;
    $respHeaders = [];

    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => 'GET',
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_RETURNTRANSFER => false,
        CURLOPT_TIMEOUT => $timeoutSec,
        CURLOPT_CONNECTTIMEOUT => 4,
        CURLOPT_ENCODING => '',
        CURLOPT_USERAGENT => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        CURLOPT_HTTPHEADER => [
            'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7',
            'Accept-Language: id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
        ],
        CURLOPT_HEADERFUNCTION => static function ($curl, string $headerLine) use (&$respHeaders): int {
            $len = strlen($headerLine);
            $parts = explode(':', $headerLine, 2);
            if (count($parts) === 2) {
                $respHeaders[strtolower(trim($parts[0]))] = trim($parts[1]);
            }
            return $len;
        },
        CURLOPT_WRITEFUNCTION => static function ($curl, string $chunk) use (&$body, &$truncated, $maxBytes): int {
            $len = strlen($chunk);
            $remaining = $maxBytes - strlen($body);
            if ($remaining <= 0) {
                $truncated = true;
                return 0;
            }
            if ($len > $remaining) {
                $body .= substr($chunk, 0, $remaining);
                $truncated = true;
                return 0;
            }
            $body .= $chunk;
            return $len;
        },
    ]);

    curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $contentType = (string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
    $err = curl_error($ch);
    curl_close($ch);

    return [
        'status' => $status,
        'content_type' => $contentType,
        'headers' => $respHeaders,
        'body' => $body,
        'truncated' => $truncated,
        'error' => $err,
    ];
}

function mfp_web_fetch_url(string $url, int $maxChars = 6500): array {
    $currentUrl = trim($url);
    $hops = 0;
    $maxHops = 3;

    while (true) {
        $check = mfp_web_validate_public_url($currentUrl);
        if (empty($check['ok'])) {
            return ['ok' => false, 'url' => $currentUrl, 'error' => (string) ($check['error'] ?? 'Blocked URL')];
        }

        $res = mfp_web_curl_get_raw($currentUrl, 9, 524288);
        $status = (int) $res['status'];

        if (in_array($status, [301, 302, 303, 307, 308], true) && !empty($res['headers']['location']) && $hops < $maxHops) {
            $nextUrl = mfp_web_resolve_redirect($currentUrl, (string) $res['headers']['location']);
            if ($nextUrl === '') {
                return ['ok' => false, 'url' => $currentUrl, 'error' => 'Invalid redirect location'];
            }
            $currentUrl = $nextUrl;
            $hops++;
            continue;
        }

        if ($status < 200 || $status >= 400) {
            return [
                'ok' => false,
                'url' => $currentUrl,
                'status' => $status,
                'error' => $res['error'] !== '' ? $res['error'] : "HTTP $status",
            ];
        }

        $ct = strtolower((string) $res['content_type']);
        $allowedType = $ct === ''
            || str_contains($ct, 'text/')
            || str_contains($ct, 'html')
            || str_contains($ct, 'xml')
            || str_contains($ct, 'json');
        if (!$allowedType) {
            return ['ok' => false, 'url' => $currentUrl, 'status' => $status, 'error' => "Unsupported content type: $ct"];
        }

        $rawBody = (string) $res['body'];
        $title = '';
        if (preg_match('/<title[^>]*>(.*?)<\/title>/is', $rawBody, $tm)) {
            $title = mfp_web_clean_text(strip_tags($tm[1]));
        }

        $metaDesc = '';
        if (preg_match('/<meta[^>]+(?:name|property)=["\'](?:description|og:description)["\'][^>]+content=["\']([^"\']+)["\']/is', $rawBody, $dm)) {
            $metaDesc = mfp_web_clean_text($dm[1]);
        }

        $text = $rawBody;
        if (str_contains($ct, 'json') && !str_contains($ct, 'html')) {
            $text = mfp_web_clean_text($rawBody);
        } else {
            $text = preg_replace('#<(script|style|noscript|svg|nav|footer|aside|iframe)[^>]*>.*?</\1>#is', ' ', $text) ?? $text;
            $text = preg_replace('#<(br|p|div|li|tr|h[1-6]|section|article)[^>]*>#i', "\n", $text) ?? $text;
            $text = strip_tags($text);
            $text = html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
            $text = preg_replace('/[ \t]+/', ' ', $text) ?? $text;
            $text = preg_replace('/\n\s*\n+/', "\n", $text) ?? $text;
            $text = trim($text);
        }

        if (function_exists('mb_substr')) {
            $text = mb_substr($text, 0, $maxChars, 'UTF-8');
        } else {
            $text = substr($text, 0, $maxChars);
        }

        return [
            'ok' => true,
            'url' => $currentUrl,
            'status' => $status,
            'title' => $title !== '' ? $title : ($check['host'] ?? $currentUrl),
            'description' => $metaDesc,
            'content' => $text,
        ];
    }
}

function mfp_web_extract_query_terms(string $query): array {
    $stopwords = [
        'yang', 'dan', 'atau', 'dari', 'untuk', 'dengan', 'pada', 'dalam', 'ke', 'di', 'ini', 'itu',
        'cari', 'internet', 'web', 'apa', 'siapa', 'bagaimana', 'tentang', 'apakah', 'bisa', 'cek',
        'tolong', 'mohon', 'data', 'info', 'terbaru', 'sekarang', 'hari', 'the', 'and', 'for', 'with',
        'about', 'what', 'who', 'how', 'search', 'find', 'latest', 'today', 'news', 'from',
    ];
    $clean = strtolower(preg_replace('/[^\p{L}\p{N}._-]+/u', ' ', $query) ?? $query);
    $words = array_filter(explode(' ', $clean), static function ($w) use ($stopwords) {
        return strlen($w) >= 3 && !in_array($w, $stopwords, true);
    });
    return array_values(array_unique($words));
}

function mfp_web_is_relevant_result(string $query, array $item): bool {
    $terms = mfp_web_extract_query_terms($query);
    $title = (string) ($item['title'] ?? '');
    $snippet = (string) ($item['snippet'] ?? '');
    $url = (string) ($item['url'] ?? '');

    // Reject CJK/Cyrillic/non-Latin results unless the query itself contains non-Latin script
    $queryHasCjk = (bool) preg_match('/[\x{4E00}-\x{9FFF}\x{3040}-\x{30FF}\x{AC00}-\x{D7AF}]/u', $query);
    $titleHasCjk = (bool) preg_match('/[\x{4E00}-\x{9FFF}\x{3040}-\x{30FF}\x{AC00}-\x{D7AF}]/u', $title);
    if ($titleHasCjk && !$queryHasCjk) {
        return false;
    }

    if (empty($terms)) {
        return false;
    }

    $haystack = strtolower($title . ' ' . $snippet . ' ' . $url);
    foreach ($terms as $t) {
        if (str_contains($haystack, $t)) {
            return true;
        }
    }
    return false;
}

function mfp_web_parse_google_news_rss(string $xml, int $limit = 6): array {
    if ($xml === '') return [];
    preg_match_all('/<item>(.*?)<\/item>/is', $xml, $matches);
    $items = [];
    foreach (array_slice($matches[1] ?? [], 0, $limit) as $rawItem) {
        preg_match('/<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/title>/is', $rawItem, $tm);
        preg_match('/<link>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/link>/is', $rawItem, $lm);
        preg_match('/<pubDate>(.*?)<\/pubDate>/is', $rawItem, $dm);
        preg_match('/<source[^>]*>(.*?)<\/source>/is', $rawItem, $sm);
        preg_match('/<description>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/description>/is', $rawItem, $descM);

        $title = mfp_web_clean_text(strip_tags($tm[1] ?? ''));
        $url = trim(html_entity_decode($lm[1] ?? '', ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        $pubDate = trim($dm[1] ?? '');
        $source = mfp_web_clean_text(strip_tags($sm[1] ?? ''));
        $snippet = mfp_web_clean_text(strip_tags(html_entity_decode($descM[1] ?? '', ENT_QUOTES | ENT_HTML5, 'UTF-8')));

        if ($title === '' || $url === '') continue;
        $items[] = [
            'title' => $title,
            'url' => $url,
            'source' => $source !== '' ? $source : 'Google News',
            'published_at' => $pubDate,
            'snippet' => $snippet !== '' && $snippet !== $title ? $snippet : $title,
            'engine' => 'google_news',
        ];
    }
    return $items;
}

function mfp_web_parse_wikipedia_json(string $jsonStr, string $lang = 'id', int $limit = 3): array {
    $data = json_decode($jsonStr, true);
    $rows = $data['query']['search'] ?? null;
    if (!is_array($rows)) return [];
    $items = [];
    foreach (array_slice($rows, 0, $limit) as $row) {
        if (!is_array($row) || empty($row['title'])) continue;
        $title = (string) $row['title'];
        $snippet = mfp_web_clean_text(strip_tags((string) ($row['snippet'] ?? '')));
        $url = 'https://' . $lang . '.wikipedia.org/wiki/' . rawurlencode(str_replace(' ', '_', $title));
        $items[] = [
            'title' => $title . ' — Wikipedia',
            'url' => $url,
            'source' => "$lang.wikipedia.org",
            'published_at' => (string) ($row['timestamp'] ?? ''),
            'snippet' => $snippet,
            'engine' => 'wikipedia',
        ];
    }
    return $items;
}

/**
 * Use Google Gemini's native Google Search grounding as a genuine live search engine
 * when a Gemini API key is configured in the workspace.
 */
function mfp_web_gemini_google_search(string $query, array $geminiKeys, string $focus = 'general'): ?array {
    if (empty($geminiKeys) || trim($query) === '') return null;

    $today = gmdate('Y-m-d');
    $prompt = $focus === 'news'
        ? "Search Google for the latest news and live updates as of {$today} about: {$query}\nReturn factual findings with exact dates, numbers, and source references in concise Indonesian or matching language. If nothing public exists, say clearly that no public records were found."
        : "Search Google for accurate, up-to-date public web information about: {$query}\nSummarize key factual findings with dates/numbers and real source attributions. If no matching public webpage exists, state that honestly.";

    $body = json_encode([
        'contents' => [['role' => 'user', 'parts' => [['text' => $prompt]]]],
        'tools' => [['google_search' => new \stdClass()]],
        'generationConfig' => ['temperature' => 0.2, 'maxOutputTokens' => 1536],
    ]);

    $models = ['gemini-2.5-flash', 'gemini-3.5-flash-lite'];
    foreach ($models as $searchModel) {
        foreach ($geminiKeys as $key) {
            if (!is_string($key) || trim($key) === '') continue;
            $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($searchModel) . ':generateContent?key=' . rawurlencode($key);
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_CUSTOMREQUEST => 'POST',
                CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
                CURLOPT_POSTFIELDS => $body,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 20,
                CURLOPT_CONNECTTIMEOUT => 5,
            ]);
            $raw = (string) curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);

            if ($status >= 200 && $status < 300) {
                $data = json_decode($raw, true);
                if (!is_array($data)) continue;
                $summary = '';
                foreach (($data['candidates'][0]['content']['parts'] ?? []) as $p) {
                    if (is_array($p) && isset($p['text']) && is_string($p['text'])) {
                        $summary .= $p['text'];
                    }
                }
                $chunks = $data['candidates'][0]['groundingMetadata']['groundingChunks'] ?? [];
                $results = [];
                if (is_array($chunks)) {
                    foreach (array_slice($chunks, 0, 7) as $c) {
                        $web = $c['web'] ?? null;
                        if (is_array($web) && !empty($web['uri'])) {
                            $title = trim((string) ($web['title'] ?? $web['uri']));
                            $uri = trim((string) $web['uri']);
                            $results[] = [
                                'title' => $title,
                                'url' => $uri,
                                'source' => $title,
                                'published_at' => $today,
                                'snippet' => '',
                                'engine' => 'google_search',
                            ];
                        }
                    }
                }
                if (trim($summary) !== '' || !empty($results)) {
                    return [
                        'query' => $query,
                        'focus' => $focus,
                        'engine' => 'google_search',
                        'fetched_at' => gmdate('c'),
                        'summary' => trim($summary),
                        'count' => count($results),
                        'results' => $results,
                    ];
                }
            }
            if (!in_array($status, [429, 500, 503], true)) {
                break;
            }
        }
    }
    return null;
}

function mfp_web_search(string $query, string $focus = 'general', int $limit = 6, array $secrets = []): array {
    $query = trim($query);
    if ($query === '') {
        return ['query' => '', 'fetched_at' => gmdate('c'), 'count' => 0, 'results' => []];
    }

    $collected = [];

    // 1) If user mentioned an explicit domain name (e.g., goodnewsfrompesantren.id), inspect that domain directly
    if (preg_match('/\b([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:id|com|org|net|co\.id|go\.id|ac\.id|sch\.id|io|ai|dev))\b/i', $query, $domMatch)) {
        $domainUrl = 'https://' . strtolower($domMatch[1]);
        $directSite = mfp_web_fetch_url($domainUrl, 3500);
        if (!empty($directSite['ok'])) {
            $collected[] = [
                'title' => (string) ($directSite['title'] ?? $domainUrl),
                'url' => (string) ($directSite['url'] ?? $domainUrl),
                'source' => strtolower($domMatch[1]),
                'published_at' => gmdate('Y-m-d'),
                'snippet' => substr((string) ($directSite['content'] ?? $directSite['description'] ?? ''), 0, 500),
                'engine' => 'direct_site',
            ];
        }
    }

    // 2) Try real Google Search grounding via Gemini API key if configured
    $geminiKeys = $secrets['gemini_keys'] ?? [];
    if (!empty($geminiKeys)) {
        $googleGrounded = mfp_web_gemini_google_search($query, $geminiKeys, $focus);
        if (is_array($googleGrounded) && (trim((string) ($googleGrounded['summary'] ?? '')) !== '' || !empty($googleGrounded['results']))) {
            if (!empty($collected)) {
                $googleGrounded['results'] = array_merge($collected, $googleGrounded['results'] ?? []);
                $googleGrounded['count'] = count($googleGrounded['results']);
            }
            return $googleGrounded;
        }
    }

    // 3) Fallback (no Gemini key / quota): Google News RSS (ID + EN) & Wikipedia API (NO poisoned Bing!)
    $qEnc = rawurlencode($query);
    $urls = [
        'gnews_id' => "https://news.google.com/rss/search?q={$qEnc}&hl=id&gl=ID&ceid=ID:id",
        'gnews_en' => "https://news.google.com/rss/search?q={$qEnc}&hl=en-US&gl=US&ceid=US:en",
        'wiki_id' => "https://id.wikipedia.org/w/api.php?action=query&list=search&srsearch={$qEnc}&format=json",
        'wiki_en' => "https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch={$qEnc}&format=json",
    ];

    $mh = curl_multi_init();
    $handles = [];
    foreach ($urls as $key => $u) {
        $ch = curl_init($u);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_TIMEOUT => 8,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_ENCODING => '',
            CURLOPT_USERAGENT => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        ]);
        curl_multi_add_handle($mh, $ch);
        $handles[$key] = $ch;
    }

    $running = null;
    do {
        $mrc = curl_multi_exec($mh, $running);
        if ($running) curl_multi_select($mh, 1);
    } while ($running > 0 && $mrc === CURLM_OK);

    $rawResponses = [];
    foreach ($handles as $key => $ch) {
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $content = (string) curl_multi_getcontent($ch);
        $rawResponses[$key] = ($code >= 200 && $code < 400) ? $content : '';
        curl_multi_remove_handle($mh, $ch);
        curl_close($ch);
    }
    curl_multi_close($mh);

    $candidates = array_merge(
        $collected,
        mfp_web_parse_google_news_rss($rawResponses['gnews_id'] ?? '', 5),
        mfp_web_parse_google_news_rss($rawResponses['gnews_en'] ?? '', 4),
        mfp_web_parse_wikipedia_json($rawResponses['wiki_id'] ?? '', 'id', 2),
        mfp_web_parse_wikipedia_json($rawResponses['wiki_en'] ?? '', 'en', 2)
    );

    $filtered = [];
    $seen = [];
    foreach ($candidates as $item) {
        $u = strtolower(trim((string) ($item['url'] ?? '')));
        if ($u === '' || isset($seen[$u])) continue;
        if (($item['engine'] ?? '') !== 'direct_site' && !mfp_web_is_relevant_result($query, $item)) {
            continue;
        }
        $seen[$u] = true;
        $filtered[] = $item;
        if (count($filtered) >= $limit) break;
    }

    return [
        'query' => $query,
        'focus' => $focus,
        'engine' => 'rss_wiki_direct',
        'fetched_at' => gmdate('c'),
        'count' => count($filtered),
        'results' => $filtered,
    ];
}

function mfp_web_execute_tool(string $name, array $args, array &$collectedSources, array $secrets = []): string {
    if ($name === 'web_search') {
        $query = trim((string) ($args['query'] ?? ''));
        $focus = (($args['focus'] ?? 'general') === 'news') ? 'news' : 'general';
        $res = mfp_web_search($query, $focus, 6, $secrets);
        foreach (array_slice($res['results'] ?? [], 0, 5) as $item) {
            $u = (string) ($item['url'] ?? '');
            if ($u !== '') {
                $collectedSources[$u] = [
                    'title' => (string) ($item['title'] ?? $u),
                    'url' => $u,
                    'source' => (string) ($item['source'] ?? ''),
                ];
            }
        }
        return json_encode($res, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '{}';
    }

    if ($name === 'fetch_webpage') {
        $url = trim((string) ($args['url'] ?? ''));
        $res = mfp_web_fetch_url($url, 6500);
        if (!empty($res['ok'])) {
            $finalUrl = (string) ($res['url'] ?? $url);
            $collectedSources[$finalUrl] = [
                'title' => (string) ($res['title'] ?? $finalUrl),
                'url' => $finalUrl,
                'source' => (string) (parse_url($finalUrl, PHP_URL_HOST) ?: ''),
            ];
        }
        return json_encode($res, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '{}';
    }

    return json_encode(['error' => "Unknown tool: $name"]);
}
