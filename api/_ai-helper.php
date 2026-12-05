<?php
declare(strict_types=1);

require_once __DIR__ . '/_web-search-helper.php';

/**
 * Shared server-side AI provider execution, JSON repair, and job persistence
 * helpers used by api/ai-job.php and CLI api/ai-job-worker.php.
 */

function mfp_ai_web_tool_definitions_openai(bool $includeWeb = true, bool $includeSkills = false): array {
    $tools = [];
    if ($includeWeb) {
        $tools[] = [
            'type' => 'function',
            'function' => [
                'name' => 'web_search',
                'description' => 'Search the live internet for up-to-date news, market prices, social media trends, current events, regulations, or external facts not present in [APP DATA CONTEXT].',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'query' => [
                            'type' => 'string',
                            'description' => 'Concise, specific search keywords (include year/month or location if asking about latest data).',
                        ],
                        'focus' => [
                            'type' => 'string',
                            'enum' => ['general', 'news'],
                            'description' => 'Use "news" for breaking news, stock updates, or latest announcements; otherwise "general".',
                        ],
                    ],
                    'required' => ['query'],
                ],
            ],
        ];
        $tools[] = [
            'type' => 'function',
            'function' => [
                'name' => 'fetch_webpage',
                'description' => 'Fetch and read the clean text content of a specific public http/https URL (e.g., an article URL returned by web_search or pasted by the user). Avoid news.google.com wrapper links; prefer direct publisher URLs.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'url' => [
                            'type' => 'string',
                            'description' => 'The full https:// or http:// URL to read.',
                        ],
                    ],
                    'required' => ['url'],
                ],
            ],
        ];
    }
    if ($includeSkills) {
        $tools[] = [
            'type' => 'function',
            'function' => [
                'name' => 'load_skill',
                'description' => 'Load the full playbook & instructions for an installed AI skill listed in [INSTALLED AI SKILLS] whenever the user conversation matches that skill.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'skill_id' => [
                            'type' => 'string',
                            'description' => 'The exact skill ID from [INSTALLED AI SKILLS].',
                        ],
                    ],
                    'required' => ['skill_id'],
                ],
            ],
        ];
    }
    return $tools;
}

function mfp_ai_web_tool_definitions_gemini(bool $includeWeb = true, bool $includeSkills = false): array {
    $defs = [];
    if ($includeWeb) {
        $defs[] = [
            'name' => 'web_search',
            'description' => 'Search the live internet for up-to-date news, market prices, social media trends, current events, regulations, or external facts not present in [APP DATA CONTEXT].',
            'parameters' => [
                'type' => 'OBJECT',
                'properties' => [
                    'query' => [
                        'type' => 'STRING',
                        'description' => 'Concise, specific search keywords.',
                    ],
                    'focus' => [
                        'type' => 'STRING',
                        'enum' => ['general', 'news'],
                        'description' => 'Use "news" for latest headlines or market updates; otherwise "general".',
                    ],
                ],
                'required' => ['query'],
            ],
        ];
        $defs[] = [
            'name' => 'fetch_webpage',
            'description' => 'Fetch and read the clean text content of a specific public http/https URL.',
            'parameters' => [
                'type' => 'OBJECT',
                'properties' => [
                    'url' => [
                        'type' => 'STRING',
                        'description' => 'The full https:// or http:// URL to read.',
                    ],
                ],
                'required' => ['url'],
            ],
        ];
    }
    if ($includeSkills) {
        $defs[] = [
            'name' => 'load_skill',
            'description' => 'Load the full playbook and instructions for an installed AI skill.',
            'parameters' => [
                'type' => 'OBJECT',
                'properties' => [
                    'skill_id' => [
                        'type' => 'STRING',
                        'description' => 'The exact skill ID from [INSTALLED AI SKILLS].',
                    ],
                ],
                'required' => ['skill_id'],
            ],
        ];
    }
    return $defs;
}

const MFP_GEMINI_FALLBACK_MODELS = [
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-3.6-flash',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash-lite',
    'gemma-4',
    'gemini-2.5-flash',
    'gemini-2.5-pro',
];

const MFP_DEEPSEEK_FALLBACK_MODELS = [
    'deepseek-flash',
    'deepseek-v4-pro',
];

const MFP_ALLOWED_MODELS = [
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-3.6-flash',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash-lite',
    'gemma-4',
    'gemini-2.5-flash',
    'gemini-2.5-pro',
    'deepseek-flash',
    'deepseek-v4-pro',
    'deepseek-chat',
    'deepseek-v4-flash',
    'deepseek-reasoner',
    'imagen-4.0-fast-generate',
    'imagen-4.0-generate',
    'imagen-4.0-ultra-generate',
    'imagen-3.0-generate-001',
    'gemini-2.0-flash-exp-image-generation',
    'gemini-3.1-flash-image',
];

function mfp_ai_is_allowed_model(string $model): bool {
    return in_array(strtolower(trim($model)), MFP_ALLOWED_MODELS, true);
}

/**
 * Normalize legacy DeepSeek V3/R1 aliases to current V4 API model identifiers.
 */
function mfp_normalize_deepseek_model(string $model): string {
    return match (strtolower(trim($model))) {
        'deepseek-chat', 'deepseek-v4-flash' => 'deepseek-flash',
        'deepseek-reasoner' => 'deepseek-v4-pro',
        default => $model,
    };
}

/**
 * Use Gemini multimodal vision to transcribe/describe attached images or inline PDFs
 * when the user selected DeepSeek (whose text endpoint doesn't accept inlineData directly).
 */
function mfp_ai_describe_inline_for_deepseek(array $inlineItems, array $secrets): string {
    $geminiKeys = $secrets['gemini_keys'] ?? [];
    if (empty($inlineItems) || empty($geminiKeys)) {
        return '';
    }
    $parts = [
        ['text' => 'Analyze and transcribe every attached image/document in full detail (all visible text, numbers, table cells, charts, UI elements, labels, and key visual insights). Be thorough and accurate.'],
    ];
    foreach (array_slice($inlineItems, 0, 6) as $item) {
        if (!empty($item['mimeType']) && !empty($item['data'])) {
            $parts[] = ['inlineData' => ['mimeType' => $item['mimeType'], 'data' => $item['data']]];
        }
    }
    $body = json_encode([
        'contents' => [['role' => 'user', 'parts' => $parts]],
        'generationConfig' => ['temperature' => 0.1, 'maxOutputTokens' => 2048],
    ]);
    foreach (['gemini-2.5-flash', 'gemini-3.5-flash-lite'] as $vModel) {
        foreach ($geminiKeys as $key) {
            if (!is_string($key) || trim($key) === '') continue;
            $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($vModel) . ':generateContent?key=' . rawurlencode($key);
            [$st, $up] = mfp_curl('POST', $url, ['Content-Type: application/json'], $body, 45);
            if ($st >= 200 && $st < 300 && is_array($up)) {
                $desc = trim((string) ($up['candidates'][0]['content']['parts'][0]['text'] ?? ''));
                if ($desc !== '') {
                    return $desc;
                }
            }
        }
    }
    return '';
}

/**
 * Convert Gemini-style payload into DeepSeek Chat Completions request body.
 */
function mfp_deepseek_build_request_body(string $model, array $payload, array $secrets = []): array {
    $effectiveModel = mfp_normalize_deepseek_model($model);
    $messages = [];

    if (!empty($payload['systemInstruction']['parts']) && is_array($payload['systemInstruction']['parts'])) {
        $sysChunks = [];
        foreach ($payload['systemInstruction']['parts'] as $part) {
            if (is_array($part) && isset($part['text']) && is_string($part['text'])) {
                $sysChunks[] = $part['text'];
            }
        }
        if (!empty($sysChunks)) {
            $messages[] = ['role' => 'system', 'content' => implode("\n", $sysChunks)];
        }
    }

    if (!empty($payload['contents']) && is_array($payload['contents'])) {
        $totalEntries = count($payload['contents']);
        foreach ($payload['contents'] as $entryIdx => $entry) {
            if (!is_array($entry)) continue;
            $rawRole = strtolower((string) ($entry['role'] ?? 'user'));
            $role = $rawRole === 'model' ? 'assistant' : 'user';
            $textParts = [];
            $inlineItems = [];
            if (!empty($entry['parts']) && is_array($entry['parts'])) {
                foreach ($entry['parts'] as $part) {
                    if (is_array($part) && isset($part['text']) && is_string($part['text'])) {
                        $textParts[] = $part['text'];
                    } elseif (is_array($part) && isset($part['inlineData']['mimeType']) && isset($part['inlineData']['data'])) {
                        $inlineItems[] = $part['inlineData'];
                    }
                }
            }
            if (!empty($inlineItems) && $entryIdx === ($totalEntries - 1) && !empty($secrets['gemini_keys'])) {
                $visualDesc = mfp_ai_describe_inline_for_deepseek($inlineItems, $secrets);
                if ($visualDesc !== '') {
                    $textParts[] = "\n[VISUAL / DOCUMENT VISION EXTRACTION OF ATTACHED FILES]:\n" . $visualDesc;
                } else {
                    $textParts[] = '[Attached binary files: ' . count($inlineItems) . ' items]';
                }
            } elseif (!empty($inlineItems)) {
                $textParts[] = '[Attached files: ' . count($inlineItems) . ' items]';
            }
            $combined = trim(implode("\n", $textParts));
            if ($combined !== '') {
                $messages[] = ['role' => $role, 'content' => $combined];
            }
        }
    }

    $dsBody = [
        'model' => $effectiveModel,
        'messages' => $messages,
        'stream' => false,
    ];

    $genCfg = isset($payload['generationConfig']) && is_array($payload['generationConfig']) ? $payload['generationConfig'] : [];
    $wantsJson = ($genCfg['responseMimeType'] ?? '') === 'application/json';
    if ($wantsJson) {
        $dsBody['response_format'] = ['type' => 'json_object'];
        // Keep Flash structured JSON responsive by disabling heavy chain-of-thought when JSON is requested.
        if (strtolower($effectiveModel) === 'deepseek-flash') {
            $dsBody['thinking'] = ['type' => 'disabled'];
        }
    }
    if (isset($genCfg['maxOutputTokens']) && is_numeric($genCfg['maxOutputTokens'])) {
        $maxTok = (int) $genCfg['maxOutputTokens'];
        if ($wantsJson && strtolower($effectiveModel) === 'deepseek-v4-pro') {
            $maxTok = max(8192, $maxTok);
        }
        $dsBody['max_tokens'] = $maxTok;
    }
    if (isset($genCfg['temperature']) && is_numeric($genCfg['temperature'])) {
        $dsBody['temperature'] = (float) $genCfg['temperature'];
    }

    return $dsBody;
}

function mfp_ai_admin_headers(string $serviceKey): array {
    $headers = ['apikey: ' . $serviceKey];
    if (!str_starts_with($serviceKey, 'sb_secret_')) {
        $headers[] = 'Authorization: Bearer ' . $serviceKey;
    }
    return $headers;
}

function mfp_ai_job_dir(): string {
    $dir = dirname(__DIR__) . '/cache/ai-jobs';
    if (!is_dir($dir)) {
        @mkdir($dir, 0750, true);
    }
    return $dir;
}

function mfp_ai_is_valid_job_id(string $jobId): bool {
    return (bool) preg_match('/^job_[a-f0-9]{24}$/', $jobId);
}

function mfp_ai_job_path(string $jobId): string {
    return mfp_ai_job_dir() . '/' . $jobId . '.json';
}

function mfp_ai_pointer_path(string $type, string $workspaceId, string $userId): string {
    return mfp_ai_job_dir() . '/active-' . hash('sha256', $type . ':' . $workspaceId . ':' . $userId) . '.json';
}

function mfp_ai_read_job(string $jobId): ?array {
    if (!mfp_ai_is_valid_job_id($jobId)) return null;
    $path = mfp_ai_job_path($jobId);
    if (!is_file($path)) return null;
    $raw = @file_get_contents($path);
    if (!is_string($raw) || $raw === '') return null;
    $data = json_decode($raw, true);
    return is_array($data) ? $data : null;
}

function mfp_ai_write_job(string $jobId, array $job): void {
    if (!mfp_ai_is_valid_job_id($jobId)) return;
    $path = mfp_ai_job_path($jobId);
    $tmp = $path . '.tmp.' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, json_encode($job, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) !== false) {
        @chmod($tmp, 0640);
        @rename($tmp, $path);
    }
}

function mfp_ai_set_active_pointer(string $type, string $workspaceId, string $userId, string $jobId): void {
    $ptr = mfp_ai_pointer_path($type, $workspaceId, $userId);
    $tmp = $ptr . '.tmp.' . bin2hex(random_bytes(4));
    $payload = json_encode(['job_id' => $jobId, 'updated_at' => time()]);
    if (@file_put_contents($tmp, $payload) !== false) {
        @chmod($tmp, 0640);
        @rename($tmp, $ptr);
    }
}

function mfp_ai_get_active_pointer(string $type, string $workspaceId, string $userId): ?string {
    $ptr = mfp_ai_pointer_path($type, $workspaceId, $userId);
    if (!is_file($ptr)) return null;
    $data = json_decode((string) @file_get_contents($ptr), true);
    $jobId = is_array($data) ? (string) ($data['job_id'] ?? '') : '';
    return mfp_ai_is_valid_job_id($jobId) ? $jobId : null;
}

function mfp_ai_clear_active_pointer(string $type, string $workspaceId, string $userId, ?string $onlyIfJobId = null): void {
    $ptr = mfp_ai_pointer_path($type, $workspaceId, $userId);
    if (!is_file($ptr)) return;
    if ($onlyIfJobId !== null) {
        $cur = mfp_ai_get_active_pointer($type, $workspaceId, $userId);
        if ($cur !== $onlyIfJobId) return;
    }
    @unlink($ptr);
}

function mfp_ai_sanitize_job_for_client(array $job): array {
    unset($job['files'], $job['payload']);
    return $job;
}

function mfp_ai_delete_job(string $jobId): void {
    if (!mfp_ai_is_valid_job_id($jobId)) return;
    $path = mfp_ai_job_path($jobId);
    if (is_file($path)) {
        @unlink($path);
    }
}

function mfp_ai_prune_old_jobs(int $maxAgeSeconds = 86400): void {
    $dir = mfp_ai_job_dir();
    $marker = $dir . '/.last_prune';
    $now = time();
    if (is_file($marker) && ($now - (int) @filemtime($marker)) < 1800) {
        return;
    }
    @touch($marker);
    foreach (glob($dir . '/job_*.json') ?: [] as $file) {
        if ($now - (int) @filemtime($file) > $maxAgeSeconds) {
            @unlink($file);
        }
    }
}

function mfp_ai_fetch_secrets(array $config, string $userId, string $workspaceId): array {
    $serviceKey = (string) ($config['private']['SUPABASE_SERVICE_ROLE_KEY'] ?? '');
    $supabaseBase = rtrim((string) ($config['runtime']['SUPABASE_URL'] ?? ''), '/');
    if ($serviceKey === '' || $supabaseBase === '') {
        return ['gemini_keys' => [], 'deepseek_key' => ''];
    }
    $adminHeaders = mfp_ai_admin_headers($serviceKey);

    $fetch = static function (string $provider) use ($supabaseBase, $adminHeaders, $userId, $workspaceId): array {
        $query = '/rest/v1/user_integration_secrets?select=api_key,relay_keys,relay_enabled&provider=eq.'
            . rawurlencode($provider)
            . '&user_id=eq.' . rawurlencode($userId)
            . '&workspace_id=eq.' . rawurlencode($workspaceId)
            . '&limit=1';
        [$status, $rows] = mfp_curl('GET', $supabaseBase . $query, $adminHeaders);
        if ($status !== 200 || !is_array($rows) || empty($rows[0])) {
            return ['primary' => '', 'relays' => []];
        }
        $row = $rows[0];
        $primary = isset($row['api_key']) ? trim((string) $row['api_key']) : '';
        $relays = [];
        if (!empty($row['relay_enabled']) && !empty($row['relay_keys']) && is_array($row['relay_keys'])) {
            foreach ($row['relay_keys'] as $rk) {
                if (is_string($rk) && strlen(trim($rk)) >= 10) {
                    $relays[] = trim($rk);
                }
            }
        }
        return ['primary' => $primary, 'relays' => $relays];
    };

    $gemini = $fetch('gemini');
    $geminiKeys = [];
    if ($gemini['primary'] !== '') $geminiKeys[] = $gemini['primary'];
    foreach ($gemini['relays'] as $rk) {
        if (!in_array($rk, $geminiKeys, true)) $geminiKeys[] = $rk;
    }

    if (empty($geminiKeys)) {
        $legacyQuery = '/rest/v1/user_preferences?select=preferences&user_id=eq.' . rawurlencode($userId)
            . '&workspace_id=eq.' . rawurlencode($workspaceId) . '&limit=1';
        [$legacyStatus, $legacyRows] = mfp_curl('GET', $supabaseBase . $legacyQuery, $adminHeaders);
        $legacyPrefs = $legacyStatus === 200 && is_array($legacyRows) && isset($legacyRows[0]['preferences']) && is_array($legacyRows[0]['preferences'])
            ? $legacyRows[0]['preferences']
            : [];
        $legacyKey = trim((string) ($legacyPrefs['gemini_api_key'] ?? ''));
        if (strlen($legacyKey) >= 10) {
            $geminiKeys[] = $legacyKey;
        }
    }

    $deepseek = $fetch('deepseek');
    return [
        'gemini_keys' => $geminiKeys,
        'deepseek_key' => $deepseek['primary'],
    ];
}

function mfp_ai_extract_last_user_prompt(array $payload): string {
    $contents = $payload['contents'] ?? [];
    if (!is_array($contents)) return '';
    for ($i = count($contents) - 1; $i >= 0; $i--) {
        $entry = $contents[$i] ?? null;
        if (!is_array($entry) || strtolower((string) ($entry['role'] ?? 'user')) !== 'user') continue;
        $parts = $entry['parts'] ?? [];
        if (!is_array($parts)) continue;
        $texts = [];
        foreach ($parts as $p) {
            if (is_array($p) && isset($p['text']) && is_string($p['text'])) {
                $texts[] = $p['text'];
            }
        }
        $joined = trim(implode("\n", $texts));
        if ($joined !== '') return $joined;
    }
    return '';
}

function mfp_ai_prompt_needs_live_web(string $text): bool {
    $hasExplicitLiveCue = (bool) preg_match(
        '/(https?:\/\/\S+|\b(terbaru|terkini|breaking|news|berita|trending|viral|kurs|dolar|usd|idr|rupiah|ihsg|saham|stock|idx|crypto|bitcoin|btc|harga\s+[a-z0-9]{2,}|cuaca|weather|kompetitor|browsing|internet|cari\s+di\s+web|google\s+search)\b)/i',
        $text
    );
    if (!$hasExplicitLiveCue) {
        return false;
    }
    $isPureWorkspaceQuery = (bool) preg_match(
        '/\b(task|tugas|subtask|campaign|kampanye|overdue|approval|review|pic|workload|kapasitas|creative\s*request|template|brainstorm|workspace)\b/i',
        $text
    ) && !preg_match('/(https?:\/\/\S+|\b(berita|saham|ihsg|kurs|cuaca|internet|browsing|kompetitor|trending)\b)/i', $text);
    return !$isPureWorkspaceQuery;
}

function mfp_ai_clean_live_query(string $rawPrompt): string {
    $clean = trim(preg_replace('#https?://\S+#i', '', $rawPrompt) ?? $rawPrompt);
    // If prompt has multiple lines (some possibly random keystrokes like "DJha / jkbda"),
    // prefer lines containing recognizable words/spaces/questions.
    $lines = preg_split('/\R+/', $clean) ?: [$clean];
    $meaningfulLines = [];
    foreach ($lines as $ln) {
        $t = trim($ln);
        if ($t === '') continue;
        $wordCount = count(preg_split('/\s+/', $t) ?: []);
        if ($wordCount >= 2 || mfp_ai_prompt_needs_live_web($t)) {
            $meaningfulLines[] = $t;
        }
    }
    $focused = !empty($meaningfulLines) ? implode(' ', $meaningfulLines) : $clean;
    $focused = preg_replace('/\s+/', ' ', trim($focused)) ?? trim($focused);

    // Enrich generic stock price queries without ticker into IHSG / IDX market snapshot query
    if (
        preg_match('/\b(harga saham|cek saham|pasar saham|saham hari ini|saham saat ini)\b/i', $focused)
        && !preg_match('/\b(bbca|bbri|bmri|tlkm|goto|asii|antm|ihsg|nvda|aapl|tsla|msft|bursa)\b/i', $focused)
    ) {
        return 'harga saham IHSG IDX blue chip hari ini';
    }
    return substr($focused, 0, 140);
}

function mfp_ai_inject_fallback_web_context(array $payload, array &$collectedSources, array $secrets = []): array {
    $lastPrompt = mfp_ai_extract_last_user_prompt($payload);
    if ($lastPrompt === '') return $payload;

    $chunks = [];
    if (preg_match_all('#https?://[^\s<>"\'\)]+#i', $lastPrompt, $urlMatches)) {
        foreach (array_slice(array_unique($urlMatches[0]), 0, 2) as $u) {
            $fetched = json_decode(mfp_web_execute_tool('fetch_webpage', ['url' => $u], $collectedSources, $secrets), true);
            if (is_array($fetched) && !empty($fetched['ok'])) {
                $chunks[] = "URL: {$fetched['url']}\nTitle: {$fetched['title']}\nContent:\n{$fetched['content']}";
            }
        }
    } elseif (preg_match('/\b([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:id|com|org|net|co\.id|go\.id|ac\.id|sch\.id|io|ai|dev))\b/i', $lastPrompt, $domMatch)) {
        $domUrl = 'https://' . strtolower($domMatch[1]);
        $fetched = json_decode(mfp_web_execute_tool('fetch_webpage', ['url' => $domUrl], $collectedSources, $secrets), true);
        if (is_array($fetched) && !empty($fetched['ok'])) {
            $chunks[] = "URL: {$fetched['url']}\nTitle: {$fetched['title']}\nContent:\n{$fetched['content']}";
        }
    }

    if (mfp_ai_prompt_needs_live_web($lastPrompt)) {
        $q = mfp_ai_clean_live_query($lastPrompt);
        if ($q !== '') {
            $searchJson = mfp_web_execute_tool('web_search', ['query' => $q, 'focus' => 'news'], $collectedSources, $secrets);
            $chunks[] = "LIVE WEB SEARCH RESULTS:\n" . $searchJson;
        }
    }

    if (empty($chunks) || empty($payload['contents']) || !is_array($payload['contents'])) {
        return $payload;
    }
    $lastIdx = count($payload['contents']) - 1;
    if (isset($payload['contents'][$lastIdx]['parts']) && is_array($payload['contents'][$lastIdx]['parts'])) {
        $payload['contents'][$lastIdx]['parts'][] = [
            'text' => "\n\n[LIVE INTERNET CONTEXT - " . gmdate('Y-m-d H:i') . " UTC]\n" . implode("\n\n", $chunks),
        ];
    }
    return $payload;
}

function mfp_ai_call_single_model(string $model, array $payload, array $secrets, ?callable $onProgress = null): array {
    $lower = strtolower($model);
    $enableWebSearch = !empty($payload['enableWebSearch']);
    $rawSkills = is_array($payload['availableSkills'] ?? null) ? $payload['availableSkills'] : [];
    unset($payload['enableWebSearch'], $payload['availableSkills']);

    $skillMap = [];
    foreach ($rawSkills as $sk) {
        if (is_array($sk) && !empty($sk['id']) && !empty($sk['instructions'])) {
            $skillMap[(string) $sk['id']] = [
                'id' => (string) $sk['id'],
                'name' => (string) ($sk['name'] ?? $sk['id']),
                'instructions' => (string) $sk['instructions'],
            ];
        }
    }

    $wantsJson = (($payload['generationConfig']['responseMimeType'] ?? '') === 'application/json');
    $useWebTools = $enableWebSearch && !$wantsJson;
    $useSkillTools = !empty($skillMap) && !$wantsJson;
    $collectedSources = [];
    $usedSkills = [];

    if (str_starts_with($lower, 'deepseek-')) {
        $deepseekKey = (string) ($secrets['deepseek_key'] ?? '');
        if ($deepseekKey === '') {
            return ['ok' => false, 'status' => 422, 'text' => '', 'model' => $model, 'sources' => [], 'used_skills' => [], 'error' => 'DeepSeek API key is not configured. Connect it in Settings > Integrations.'];
        }

        $dsBody = mfp_deepseek_build_request_body($model, $payload, $secrets);
        $effectiveModel = (string) $dsBody['model'];
        if (empty($dsBody['messages'])) {
            return ['ok' => false, 'status' => 400, 'text' => '', 'model' => $effectiveModel, 'sources' => [], 'used_skills' => [], 'error' => 'Empty prompt payload'];
        }

        $dsToolsActive = $useWebTools || $useSkillTools;
        if ($dsToolsActive) {
            $dsBody['tools'] = mfp_ai_web_tool_definitions_openai($useWebTools, $useSkillTools);
            $dsBody['tool_choice'] = 'auto';
        }

        $lastUserPromptDs = mfp_ai_extract_last_user_prompt($payload);
        $autoSearchInjectedDs = false;
        $maxRounds = $dsToolsActive ? 4 : 1;
        $status = 502;
        $upstream = null;

        for ($round = 0; $round < $maxRounds; $round++) {
            [$status, $upstream] = mfp_curl(
                'POST',
                'https://api.deepseek.com/chat/completions',
                ['Content-Type: application/json', 'Authorization: Bearer ' . $deepseekKey],
                json_encode($dsBody),
                120
            );

            // If upstream rejects tool declarations, fall back gracefully without tools
            if ($round === 0 && $dsToolsActive && $status === 400 && is_array($upstream)) {
                $errTxt = strtolower((string) ($upstream['error']['message'] ?? $upstream['message'] ?? ''));
                if (str_contains($errTxt, 'tool') || str_contains($errTxt, 'function')) {
                    unset($dsBody['tools'], $dsBody['tool_choice']);
                    $dsToolsActive = false;
                    [$status, $upstream] = mfp_curl(
                        'POST',
                        'https://api.deepseek.com/chat/completions',
                        ['Content-Type: application/json', 'Authorization: Bearer ' . $deepseekKey],
                        json_encode($dsBody),
                        120
                    );
                }
            }

            if ($status < 200 || $status >= 300 || !is_array($upstream)) {
                break;
            }

            $msg = $upstream['choices'][0]['message'] ?? null;
            if (!is_array($msg)) {
                break;
            }

            $toolCalls = $msg['tool_calls'] ?? [];
            if ($dsToolsActive && !empty($toolCalls) && is_array($toolCalls) && $round < ($maxRounds - 1)) {
                // Preserve exact assistant message (including reasoning_content if any) for tool call turn
                $dsBody['messages'][] = $msg;

                foreach (array_slice($toolCalls, 0, 3) as $tc) {
                    if (!is_array($tc)) continue;
                    $tcId = (string) ($tc['id'] ?? '');
                    $fnName = (string) ($tc['function']['name'] ?? '');
                    $rawArgs = (string) ($tc['function']['arguments'] ?? '{}');
                    $args = json_decode($rawArgs, true);
                    if (!is_array($args)) $args = [];

                    if ($fnName === 'load_skill') {
                        $sid = trim((string) ($args['skill_id'] ?? ''));
                        if (isset($skillMap[$sid])) {
                            $skill = $skillMap[$sid];
                            $usedSkills[] = $skill['name'];
                            if ($onProgress) {
                                $onProgress("Memanggil skill: {$skill['name']}...");
                            }
                            $toolResult = json_encode(['ok' => true, 'skill' => $skill], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '{}';
                        } else {
                            $toolResult = json_encode(['ok' => false, 'error' => "Skill '$sid' not installed or disabled"]);
                        }
                    } else {
                        if ($onProgress) {
                            if ($fnName === 'web_search') {
                                $qPreview = substr((string) ($args['query'] ?? ''), 0, 50);
                                $onProgress("Mencari di internet: \"{$qPreview}\"...");
                            } elseif ($fnName === 'fetch_webpage') {
                                $hostPreview = (string) (parse_url((string) ($args['url'] ?? ''), PHP_URL_HOST) ?: 'halaman web');
                                $onProgress("Membaca sumber: {$hostPreview}...");
                            }
                        }
                        $toolResult = mfp_web_execute_tool($fnName, $args, $collectedSources, $secrets);
                    }

                    $dsBody['messages'][] = [
                        'role' => 'tool',
                        'tool_call_id' => $tcId,
                        'content' => $toolResult,
                    ];
                }
                if ($onProgress) {
                    $onProgress('Menyusun jawaban...');
                }
                continue;
            }

            $text = (string) ($msg['content'] ?? '');
            if ($text === '' && !empty($msg['reasoning_content'])) {
                $text = (string) $msg['reasoning_content'];
            }
            if ($text !== '') {
                // If model skipped web_search on an obvious live-data query, auto-ground once
                if (
                    $useWebTools &&
                    !$autoSearchInjectedDs &&
                    empty($collectedSources) &&
                    mfp_ai_prompt_needs_live_web($lastUserPromptDs)
                ) {
                    $autoSearchInjectedDs = true;
                    $cleanQ = mfp_ai_clean_live_query($lastUserPromptDs);
                    if ($cleanQ !== '') {
                        if ($onProgress) {
                            $onProgress("Mencari data terbaru di internet: \"{$cleanQ}\"...");
                        }
                        $liveJson = mfp_web_execute_tool('web_search', ['query' => $cleanQ, 'focus' => 'news'], $collectedSources, $secrets);
                        if (!empty($collectedSources)) {
                            $dsBody['messages'][] = [
                                'role' => 'user',
                                'content' => "[LIVE INTERNET SEARCH RESULTS FOR \"{$cleanQ}\" — SUMMARIZE AND CITE THESE NOW]:\n{$liveJson}",
                            ];
                            continue;
                        }
                    }
                }

                $dsUsage = is_array($upstream['usage'] ?? null) ? [
                    'prompt_tokens' => (int) ($upstream['usage']['prompt_tokens'] ?? 0),
                    'completion_tokens' => (int) ($upstream['usage']['completion_tokens'] ?? 0),
                    'total_tokens' => (int) ($upstream['usage']['total_tokens'] ?? 0),
                    'cached_tokens' => (int) ($upstream['usage']['prompt_cache_hit_tokens'] ?? 0),
                ] : null;
                return [
                    'ok' => true,
                    'status' => 200,
                    'text' => $text,
                    'model' => $effectiveModel,
                    'sources' => array_slice(array_values($collectedSources), 0, 8),
                    'used_skills' => array_values(array_unique($usedSkills)),
                    'usage' => $dsUsage,
                    'error' => '',
                ];
            }
            break;
        }

        $err = is_array($upstream) ? (string) ($upstream['error']['message'] ?? $upstream['message'] ?? 'DeepSeek API error') : 'DeepSeek API error';
        return ['ok' => false, 'status' => $status ?: 502, 'text' => '', 'model' => $effectiveModel, 'sources' => [], 'used_skills' => [], 'error' => $err];
    }

    $geminiKeys = $secrets['gemini_keys'] ?? [];
    if (empty($geminiKeys)) {
        return ['ok' => false, 'status' => 422, 'text' => '', 'model' => $model, 'sources' => [], 'error' => 'Gemini API key is not configured. Connect it in Settings > Integrations.'];
    }

    $effectivePayload = $payload;
    $lastUserPromptGem = mfp_ai_extract_last_user_prompt($payload);

    // Ensure Gemini/Gemma also honor explicit /skill-id invocations or matching skills from $skillMap
    if ($useSkillTools && !empty($skillMap) && $lastUserPromptGem !== '') {
        $promptLowerGem = strtolower($lastUserPromptGem);
        $extraSkillBlocks = [];
        foreach ($skillMap as $sid => $sk) {
            if (
                str_contains($promptLowerGem, '/' . strtolower($sid))
                || str_contains($promptLowerGem, strtolower($sk['name']))
            ) {
                $usedSkills[] = $sk['name'];
                $extraSkillBlocks[] = "## Skill: {$sk['name']} (`/{$sid}`)\n{$sk['instructions']}";
            }
        }
        if (!empty($extraSkillBlocks)) {
            $skillAppend = "\n\n[INVOKED SKILL PLAYBOOKS]\n" . implode("\n\n", array_slice($extraSkillBlocks, 0, 2));
            if (isset($effectivePayload['systemInstruction']['parts']) && is_array($effectivePayload['systemInstruction']['parts'])) {
                $effectivePayload['systemInstruction']['parts'][] = ['text' => $skillAppend];
            } else {
                $effectivePayload['systemInstruction'] = ['parts' => [['text' => $skillAppend]]];
            }
        }
    }

    if (str_starts_with($lower, 'gemma-')) {
        if ($useWebTools) {
            if ($onProgress) {
                $onProgress('Mencari data terbaru di internet...');
            }
            $effectivePayload = mfp_ai_inject_fallback_web_context($effectivePayload, $collectedSources, $secrets);
            $useWebTools = false;
        }
        if (isset($effectivePayload['systemInstruction'])) {
            $sysChunks = [];
            if (!empty($effectivePayload['systemInstruction']['parts']) && is_array($effectivePayload['systemInstruction']['parts'])) {
                foreach ($effectivePayload['systemInstruction']['parts'] as $part) {
                    if (is_array($part) && isset($part['text']) && is_string($part['text'])) {
                        $sysChunks[] = $part['text'];
                    }
                }
            }
            unset($effectivePayload['systemInstruction']);
            if (!empty($sysChunks) && !empty($effectivePayload['contents'][0]['parts']) && is_array($effectivePayload['contents'][0]['parts'])) {
                array_unshift($effectivePayload['contents'][0]['parts'], ['text' => implode("\n", $sysChunks) . "\n\n"]);
            }
            if (isset($effectivePayload['generationConfig']['responseMimeType'])) {
                unset($effectivePayload['generationConfig']['responseMimeType']);
            }
        }
    } elseif ($useWebTools) {
        // Pre-fetch any explicit https:// URL or public domain mentioned directly by the user
        $lastUserTxt = mfp_ai_extract_last_user_prompt($effectivePayload);
        $fetchedNotes = [];
        if (preg_match_all('#https?://[^\s<>"\'\)]+#i', $lastUserTxt, $directUrls)) {
            foreach (array_slice(array_unique($directUrls[0]), 0, 2) as $u) {
                $pageData = json_decode(mfp_web_execute_tool('fetch_webpage', ['url' => $u], $collectedSources, $secrets), true);
                if (is_array($pageData) && !empty($pageData['ok'])) {
                    $fetchedNotes[] = "URL: {$pageData['url']}\nTitle: {$pageData['title']}\nContent:\n{$pageData['content']}";
                }
            }
        } elseif (preg_match('/\b([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:id|com|org|net|co\.id|go\.id|ac\.id|sch\.id|io|ai|dev))\b/i', $lastUserTxt, $domMatch)) {
            $domUrl = 'https://' . strtolower($domMatch[1]);
            $pageData = json_decode(mfp_web_execute_tool('fetch_webpage', ['url' => $domUrl], $collectedSources, $secrets), true);
            if (is_array($pageData) && !empty($pageData['ok'])) {
                $fetchedNotes[] = "URL: {$pageData['url']}\nTitle: {$pageData['title']}\nContent:\n{$pageData['content']}";
            }
        }
        if (!empty($fetchedNotes) && !empty($effectivePayload['contents'])) {
            $lastIdx = count($effectivePayload['contents']) - 1;
            if (isset($effectivePayload['contents'][$lastIdx]['parts']) && is_array($effectivePayload['contents'][$lastIdx]['parts'])) {
                $effectivePayload['contents'][$lastIdx]['parts'][] = [
                    'text' => "\n\n[FETCHED WEBPAGE CONTEXT]\n" . implode("\n\n", $fetchedNotes),
                ];
            }
        }
        // Use Google's official built-in Google Search Grounding tool
        $effectivePayload['tools'] = [['google_search' => new \stdClass()]];
    }

    $lastStatus = 502;
    $lastErr = 'Gemini API request failed';
    $lastUserPromptGem = mfp_ai_extract_last_user_prompt($payload);
    foreach (array_slice($geminiKeys, 0, 2) as $key) {
        $attemptPayload = $effectivePayload;
        $allowToolsForKey = $useWebTools;
        $autoGroundedGem = false;
        $maxRounds = $allowToolsForKey ? 4 : 1;

        for ($round = 0; $round < $maxRounds; $round++) {
            $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent?key=' . rawurlencode($key);
            [$status, $upstream] = mfp_curl('POST', $url, ['Content-Type: application/json'], json_encode($attemptPayload), 120);

            // Fallback gracefully if specific Gemini model rejects google_search / tools
            if ($round === 0 && $allowToolsForKey && $status === 400 && is_array($upstream)) {
                $errTxt = strtolower((string) ($upstream['error']['message'] ?? $upstream['message'] ?? ''));
                if (str_contains($errTxt, 'tool') || str_contains($errTxt, 'function') || str_contains($errTxt, 'declaration') || str_contains($errTxt, 'search') || str_contains($errTxt, 'grounding')) {
                    unset($attemptPayload['tools']);
                    $allowToolsForKey = false;
                    $attemptPayload = mfp_ai_inject_fallback_web_context($attemptPayload, $collectedSources, $secrets);
                    [$status, $upstream] = mfp_curl('POST', $url, ['Content-Type: application/json'], json_encode($attemptPayload), 120);
                }
            }

            if ($status >= 200 && $status < 300 && is_array($upstream)) {
                // Collect official Google Search grounding citations returned by Gemini
                $groundingChunks = $upstream['candidates'][0]['groundingMetadata']['groundingChunks'] ?? [];
                if (is_array($groundingChunks)) {
                    foreach (array_slice($groundingChunks, 0, 6) as $gc) {
                        $web = $gc['web'] ?? null;
                        if (is_array($web) && !empty($web['uri'])) {
                            $gUri = trim((string) $web['uri']);
                            $gTitle = trim((string) ($web['title'] ?? $gUri));
                            $collectedSources[$gUri] = [
                                'title' => $gTitle,
                                'url' => $gUri,
                                'source' => $gTitle,
                            ];
                        }
                    }
                }

                $parts = $upstream['candidates'][0]['content']['parts'] ?? [];
                $fnCalls = [];
                $textChunks = [];
                if (is_array($parts)) {
                    foreach ($parts as $p) {
                        if (!is_array($p)) continue;
                        if (!empty($p['functionCall']) && is_array($p['functionCall'])) {
                            $fnCalls[] = $p['functionCall'];
                        } elseif (isset($p['text']) && is_string($p['text']) && $p['text'] !== '') {
                            $textChunks[] = $p['text'];
                        }
                    }
                }

                if ($allowToolsForKey && !empty($fnCalls) && $round < ($maxRounds - 1)) {
                    $attemptPayload['contents'][] = ['role' => 'model', 'parts' => $parts];
                    $responseParts = [];
                    foreach (array_slice($fnCalls, 0, 3) as $fc) {
                        $fnName = (string) ($fc['name'] ?? '');
                        $args = isset($fc['args']) && is_array($fc['args']) ? $fc['args'] : [];
                        if ($onProgress) {
                            if ($fnName === 'web_search') {
                                $qPreview = substr((string) ($args['query'] ?? ''), 0, 50);
                                $onProgress("Mencari di internet: \"{$qPreview}\"...");
                            } elseif ($fnName === 'fetch_webpage') {
                                $hostPreview = (string) (parse_url((string) ($args['url'] ?? ''), PHP_URL_HOST) ?: 'halaman web');
                                $onProgress("Membaca sumber: {$hostPreview}...");
                            }
                        }
                        $toolResult = mfp_web_execute_tool($fnName, $args, $collectedSources, $secrets);
                        $decodedRes = json_decode($toolResult, true);
                        $responseParts[] = [
                            'functionResponse' => [
                                'name' => $fnName,
                                'response' => [
                                    'result' => is_array($decodedRes) ? $decodedRes : ['raw' => $toolResult],
                                ],
                            ],
                        ];
                    }
                    $attemptPayload['contents'][] = ['role' => 'user', 'parts' => $responseParts];
                    if ($onProgress) {
                        $onProgress('Menyusun jawaban dari hasil pencarian web...');
                    }
                    continue;
                }

                $text = trim(implode("\n", $textChunks));
                if ($text !== '') {
                    // If Gemini skipped google_search on an obvious live-data prompt, enrich proactively
                    if (
                        $useWebTools &&
                        !$autoGroundedGem &&
                        empty($collectedSources) &&
                        mfp_ai_prompt_needs_live_web($lastUserPromptGem)
                    ) {
                        $autoGroundedGem = true;
                        $cleanQ = mfp_ai_clean_live_query($lastUserPromptGem);
                        if ($cleanQ !== '') {
                            if ($onProgress) {
                                $onProgress("Mencari data terbaru di internet: \"{$cleanQ}\"...");
                            }
                            $liveJson = mfp_web_execute_tool('web_search', ['query' => $cleanQ, 'focus' => 'news'], $collectedSources, $secrets);
                            if (!empty($collectedSources)) {
                                unset($attemptPayload['tools']);
                                $attemptPayload['contents'][] = [
                                    'role' => 'user',
                                    'parts' => [[
                                        'text' => "[LIVE INTERNET SEARCH RESULTS FOR \"{$cleanQ}\" — SYNTHESIZE AND PRESENT THIS DATA HELPFULLY]:\n{$liveJson}",
                                    ]],
                                ];
                                continue;
                            }
                        }
                    }

                    $gemMeta = is_array($upstream['usageMetadata'] ?? null) ? $upstream['usageMetadata'] : [];
                    $gemUsage = !empty($gemMeta) ? [
                        'prompt_tokens' => (int) ($gemMeta['promptTokenCount'] ?? 0),
                        'completion_tokens' => (int) ($gemMeta['candidatesTokenCount'] ?? 0),
                        'total_tokens' => (int) ($gemMeta['totalTokenCount'] ?? 0),
                        'thoughts_tokens' => (int) ($gemMeta['thoughtsTokenCount'] ?? 0),
                    ] : null;
                    return [
                        'ok' => true,
                        'status' => 200,
                        'text' => $text,
                        'model' => $model,
                        'sources' => array_slice(array_values($collectedSources), 0, 6),
                        'used_skills' => array_values(array_unique($usedSkills)),
                        'usage' => $gemUsage,
                        'error' => '',
                    ];
                }
                $blockReason = $upstream['promptFeedback']['blockReason'] ?? '';
                if ($blockReason !== '') {
                    return ['ok' => false, 'status' => 400, 'text' => '', 'model' => $model, 'sources' => [], 'error' => "AI response blocked: $blockReason"];
                }
            }

            $lastStatus = $status ?: 502;
            $lastErr = is_array($upstream) ? (string) ($upstream['error']['message'] ?? $upstream['message'] ?? "HTTP $lastStatus") : "HTTP $lastStatus";
            break;
        }

        if (!in_array($lastStatus, [429, 500, 503], true)) {
            break;
        }
    }
    return ['ok' => false, 'status' => $lastStatus, 'text' => '', 'model' => $model, 'sources' => [], 'error' => $lastErr];
}

function mfp_ai_call_with_fallback(string $selectedModel, array $payload, array $secrets, ?callable $onProgress = null): array {
    $isDeepSeek = str_starts_with(strtolower($selectedModel), 'deepseek-');
    $pool = $isDeepSeek ? MFP_DEEPSEEK_FALLBACK_MODELS : MFP_GEMINI_FALLBACK_MODELS;
    $candidates = array_values(array_unique(array_filter(array_merge([$selectedModel], $pool))));

    $lastRes = ['ok' => false, 'status' => 502, 'text' => '', 'model' => $selectedModel, 'sources' => [], 'error' => 'All AI models failed'];
    foreach (array_slice($candidates, 0, 3) as $model) {
        $res = mfp_ai_call_single_model($model, $payload, $secrets, $onProgress);
        if (!empty($res['ok'])) {
            return $res;
        }
        $lastRes = $res;
        $errLower = strtolower((string) $res['error']);
        if (str_contains($errLower, 'blocked') || str_contains($errLower, 'not configured')) {
            return $res;
        }
        $retryNext = in_array((int) $res['status'], [404, 429, 500, 502, 503, 504], true)
            || str_contains($errLower, 'not found')
            || str_contains($errLower, 'overload')
            || str_contains($errLower, 'high demand')
            || str_contains($errLower, 'limit')
            || str_contains($errLower, 'quota')
            || str_contains($errLower, 'rate')
            || str_contains($errLower, 'unavailable');
        if (!$retryNext) {
            return $res;
        }
    }
    return $lastRes;
}

function mfp_ai_extract_json(string $raw): ?array {
    $clean = trim($raw);
    if (preg_match('/```(?:json)?\s*([\s\S]*?)```/i', $clean, $m)) {
        $clean = trim($m[1]);
    } else {
        $first = strpos($clean, '{');
        $last = strrpos($clean, '}');
        if ($first !== false && $last !== false && $last > $first) {
            $clean = substr($clean, $first, $last - $first + 1);
        }
    }

    $decoded = json_decode($clean, true);
    if (is_array($decoded)) return $decoded;

    // Repair common truncation / unescaped newlines inside strings
    $len = strlen($clean);
    $inString = false;
    $escapeNext = false;
    $res = '';
    $stack = [];
    for ($i = 0; $i < $len; $i++) {
        $ch = $clean[$i];
        if ($escapeNext) {
            $res .= $ch;
            $escapeNext = false;
            continue;
        }
        if ($ch === '\\') {
            $res .= $ch;
            $escapeNext = true;
            continue;
        }
        if ($ch === '"') {
            $inString = !$inString;
            $res .= $ch;
            continue;
        }
        if (!$inString) {
            if ($ch === '{') $stack[] = '}';
            elseif ($ch === '[') $stack[] = ']';
            elseif ($ch === '}' || $ch === ']') array_pop($stack);
        }
        if ($inString && ($ch === "\n" || $ch === "\r")) {
            $res .= ($ch === "\n" ? '\\n' : '');
        } else {
            $res .= $ch;
        }
    }
    if ($inString) $res .= '"';
    $res = preg_replace('/,\s*$/', '', $res) ?? $res;
    while (!empty($stack)) {
        $res .= array_pop($stack);
    }
    $res = preg_replace('/,\s*([\]}])/', '$1', $res) ?? $res;

    $repaired = json_decode($res, true);
    return is_array($repaired) ? $repaired : null;
}

function mfp_ai_update_supabase_run(array $config, ?string $runId, array $patch): void {
    if (!$runId || !preg_match('/^[0-9a-f-]{36}$/i', $runId)) return;
    $serviceKey = (string) ($config['private']['SUPABASE_SERVICE_ROLE_KEY'] ?? '');
    $supabaseBase = rtrim((string) ($config['runtime']['SUPABASE_URL'] ?? ''), '/');
    if ($serviceKey === '' || $supabaseBase === '') return;

    $headers = array_merge(mfp_ai_admin_headers($serviceKey), [
        'Content-Type: application/json',
        'Prefer: return=minimal',
    ]);
    $url = $supabaseBase . '/rest/v1/ai_agent_runs?id=eq.' . rawurlencode($runId);
    mfp_curl('PATCH', $url, $headers, json_encode($patch), 15);
}
