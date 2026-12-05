<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit(1);
}

@set_time_limit(0);
@ignore_user_abort(true);

require __DIR__ . '/_auth-helper.php';
require __DIR__ . '/_ai-helper.php';

$jobId = isset($argv[1]) ? (string) $argv[1] : '';
if (!mfp_ai_is_valid_job_id($jobId)) {
    exit(1);
}

$job = mfp_ai_read_job($jobId);
if (!$job || ($job['status'] ?? '') !== 'running') {
    exit(0);
}

$config = mfp_load_config();
$userId = (string) ($job['user_id'] ?? '');
$workspaceId = (string) ($job['workspace_id'] ?? '');
$secrets = mfp_ai_fetch_secrets($config, $userId, $workspaceId);

$isCancelled = static function () use ($jobId): bool {
    $latest = mfp_ai_read_job($jobId);
    return !$latest || ($latest['status'] ?? '') === 'cancelled';
};

$sleepWithCancelCheck = static function (int $seconds) use ($isCancelled): bool {
    for ($s = 0; $s < $seconds; $s++) {
        if ($isCancelled()) return false;
        sleep(1);
    }
    return !$isCancelled();
};

$isTransientError = static function (int $status, string $msg): bool {
    $lower = strtolower($msg);
    return in_array($status, [429, 500, 502, 503, 504], true)
        || str_contains($lower, 'quota')
        || str_contains($lower, 'limit')
        || str_contains($lower, 'high demand')
        || str_contains($lower, 'overload')
        || str_contains($lower, 'timeout')
        || str_contains($lower, 'rate');
};

// ── Handle Chat Background Job ──
if (($job['type'] ?? '') === 'chat') {
    $model = (string) ($job['model'] ?? 'gemini-4-hydrogen');
    $payload = is_array($job['payload'] ?? null) ? $job['payload'] : [];
    $fallback = (string) ($job['fallback_reply'] ?? '');

    $attempt = 0;
    $maxAttempts = 2;
    $finalReply = '';
    $usedModel = $model;
    $webSources = [];
    $usedSkills = [];
    $tokenUsage = null;

    $onChatProgress = static function (string $statusText) use ($jobId, &$job, $isCancelled): void {
        if ($isCancelled()) return;
        $job['status_message'] = $statusText;
        $job['updated_at'] = (int) round(microtime(true) * 1000);
        mfp_ai_write_job($jobId, $job);
    };

    while ($attempt < $maxAttempts) {
        if ($isCancelled()) exit(0);
        $attempt++;
        $res = mfp_ai_call_with_fallback($model, $payload, $secrets, $onChatProgress);
        if (!empty($res['ok']) && trim((string) $res['text']) !== '') {
            $finalReply = (string) $res['text'];
            $usedModel = (string) ($res['model'] ?? $model);
            $webSources = is_array($res['sources'] ?? null) ? $res['sources'] : [];
            $usedSkills = is_array($res['used_skills'] ?? null) ? $res['used_skills'] : [];
            $tokenUsage = is_array($res['usage'] ?? null) ? $res['usage'] : null;
            break;
        }
        $errMsg = (string) ($res['error'] ?? 'AI service unavailable');
        $status = (int) ($res['status'] ?? 502);
        if ($isTransientError($status, $errMsg) && $attempt < $maxAttempts) {
            $job['status_message'] = "Kuota API sedang sibuk. Mencoba lagi otomatis ($attempt/$maxAttempts)...";
            $job['updated_at'] = (int) round(microtime(true) * 1000);
            mfp_ai_write_job($jobId, $job);
            if (!$sleepWithCancelCheck(20)) exit(0);
            continue;
        }
        if ($fallback !== '') {
            $finalReply = $fallback . "\n\n---\n⚠️ *Catatan: Menggunakan respons cadangan lokal karena API ($errMsg).*";
        } else {
            $job['status'] = 'failed';
            $job['error'] = $errMsg;
            $job['updated_at'] = (int) round(microtime(true) * 1000);
            mfp_ai_write_job($jobId, $job);
            exit(0);
        }
        break;
    }

    if ($isCancelled()) exit(0);

    $nowMs = (int) round(microtime(true) * 1000);
    $job['status'] = 'done';
    $job['reply_text'] = $finalReply;
    $job['web_sources'] = $webSources;
    $job['used_skills'] = $usedSkills;
    $job['token_usage'] = $tokenUsage;
    $job['last_model_used'] = $usedModel;
    $job['status_message'] = 'Selesai';
    $job['updated_at'] = $nowMs;
    mfp_ai_write_job($jobId, $job);
    exit(0);
}

// ── Handle Campaign Blueprint Builder Background Job ──
$appendLog = static function (array &$jobRef, string $message) use ($jobId): void {
    $nowMs = (int) round(microtime(true) * 1000);
    $logs = is_array($jobRef['logs'] ?? null) ? $jobRef['logs'] : [];
    $logs[] = ['time' => $nowMs, 'message' => $message];
    $jobRef['logs'] = array_slice($logs, -80);
    $jobRef['updated_at'] = $nowMs;
    mfp_ai_write_job($jobId, $jobRef);
};

$prompt = (string) ($job['prompt'] ?? '');
$detailLevel = ($job['detail_level'] ?? 'detailed') === 'short' ? 'short' : 'detailed';
$selectedModel = (string) ($job['model'] ?? 'gemini-4-hydrogen');
$context = is_array($job['context'] ?? null) ? $job['context'] : [];
$files = is_array($job['files'] ?? null) ? $job['files'] : [];
$runId = isset($job['run_id']) && is_string($job['run_id']) ? $job['run_id'] : null;

$fileParts = [];
$attachedNames = [];
$textDigestChunks = [];
if (!empty($files)) {
    $fileParts[] = ['text' => "ATTACHED KNOWLEDGE BASE DOCUMENTS:\nRead the following attached documents and use them as your primary source of truth for guidelines, brand voice, and context:\n"];
    foreach ($files as $f) {
        if (!is_array($f)) continue;
        $fname = (string) ($f['name'] ?? 'document');
        if (!empty($f['text']) && is_string($f['text'])) {
            $attachedNames[] = $fname;
            $textChunk = "--- FILE: {$fname} ---\n" . mfp_substr($f['text'], 0, 25000);
            $textDigestChunks[] = $textChunk;
            $fileParts[] = ['text' => $textChunk];
        } elseif (!empty($f['mimeType']) && !empty($f['data'])) {
            $attachedNames[] = $fname;
            $fileParts[] = ['inlineData' => ['mimeType' => $f['mimeType'], 'data' => $f['data']]];
        }
    }
}
$stage2FileHint = !empty($textDigestChunks)
    ? [['text' => "EXTRACTED KNOWLEDGE BASE CONTENT (follow strictly):\n" . mfp_substr(implode("\n\n", $textDigestChunks), 0, 28000)]]
    : (!empty($attachedNames)
        ? [['text' => 'Knowledge base documents already digested into the Campaign Blueprint & Batch Instructions: ' . implode(', ', $attachedNames)]]
        : []);

try {
    // Stage 1: Blueprint & Batch Plan
    $nowIso = gmdate('c');
    $ctxJson = json_encode($context, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $stage1Prompt = <<<PROMPT
You are a super-powered Media Workflow Assistant. 
Your goal is to build a highly detailed, comprehensive, and actionable campaign structure based on the user's prompt. 
IMPORTANT INSTRUCTION ABOUT LANGUAGE: You MUST generate all content (titles, descriptions, scripts, agendas, etc) in the EXACT SAME LANGUAGE as the user's prompt. If the user prompt is in Indonesian, the content MUST be in Indonesian.
CRITICAL: DO NOT translate the JSON keys! The JSON keys (e.g., "campaign", "publication_goals", "batch_plan") MUST remain in English exactly as shown in the SCHEMA.

You are acting as Stage 1 of the generation process. You MUST NOT generate the individual tasks yet. You MUST outline the campaign structure and divide the workload into logical batches based EXACTLY on the number of tasks the user requested.
CRITICAL BATCHING RULE: Because the Task-Generator AI (Stage 2) will write extremely long drafts, you must divide the workload into small batches in "batch_plan.batches". 
- Keep a STRICT MAXIMUM of 1 to 2 tasks per batch.
- Honor the user's requested amount! If the user asks for 5 tasks, you MUST ONLY create 3 to 5 batches. Do NOT invent extra tasks.
- If the user asks for 30 tasks, create 15 to 30 batches.
- Do NOT put more than 2 tasks in a single batch, otherwise the AI will crash.

You MUST output ONLY valid JSON matching the exact schema below. Do not include markdown ```json wrappers or any other text outside the JSON.

SCHEMA:
{
  "campaign": {
    "title": "string",
    "description": "string (Long-form campaign strategy overview)",
    "objective": "string",
    "start_date": "YYYY-MM-DD",
    "end_date": "YYYY-MM-DD",
    "status": "planning",
    "visibility": "team",
    "channels": ["string"]
  },
  "publication_goals": [
    {
      "title": "string",
      "metric": "string",
      "target_value": number,
      "deadline": "YYYY-MM-DD",
      "description": "string"
    }
  ],
  "meetings": [
    {
      "title": "string",
      "agenda": "string (Detailed agenda points)",
      "start_time": "YYYY-MM-DDTHH:mm:00Z",
      "end_time": "YYYY-MM-DDTHH:mm:00Z",
      "participants_suggestion": ["string"]
    }
  ],
  "chat": {
    "create_campaign_channel": boolean,
    "initial_message": "string"
  },
  "automation_suggestions": [
    {
      "name": "string",
      "trigger_type": "string",
      "conditions": {},
      "actions": {}
    }
  ],
  "batch_plan": {
    "total_tasks_expected": number,
    "batches": [
      {
        "batch_index": number,
        "description": "string (Extremely detailed instruction for the Task-Generator AI on what exact tasks to generate in this specific batch.)"
      }
    ]
  }
}

Context Information:
Current Date: $nowIso
Workspace Context: $ctxJson

Create a realistic, extremely detailed, and professional high-level plan based on the user's prompt. Ensure JSON is strictly valid.
PROMPT;

    $stage1Payload = [
        'contents' => [[
            'role' => 'user',
            'parts' => array_merge([['text' => $stage1Prompt], ['text' => $prompt]], $fileParts),
        ]],
        'generationConfig' => [
            'temperature' => 0.7,
            'maxOutputTokens' => 8192,
            'responseMimeType' => 'application/json',
        ],
    ];

    $plan = null;
    $planAttempt = 0;
    while ($planAttempt < 5) {
        if ($isCancelled()) exit(0);
        $planAttempt++;
        $res = mfp_ai_call_with_fallback($selectedModel, $stage1Payload, $secrets);
        if (!empty($res['ok'])) {
            $parsed = mfp_ai_extract_json((string) $res['text']);
            if (is_array($parsed) && !empty($parsed['campaign']) && is_array($parsed['campaign'])) {
                $plan = $parsed;
                $job['last_model_used'] = (string) ($res['model'] ?? $selectedModel);
                break;
            }
            $appendLog($job, "Format JSON blueprint tidak valid pada percobaan $planAttempt. Mencoba ulang...");
            continue;
        }
        $errMsg = (string) ($res['error'] ?? 'AI error');
        $status = (int) ($res['status'] ?? 502);
        if ($isTransientError($status, $errMsg) && $planAttempt < 5) {
            $appendLog($job, "API sibuk / rate limit ($errMsg). Menunggu 25 detik lalu lanjut otomatis...");
            $job['eta_seconds'] = (int) ($job['eta_seconds'] ?? 20) + 25;
            mfp_ai_write_job($jobId, $job);
            if (!$sleepWithCancelCheck(25)) exit(0);
            continue;
        }
        throw new RuntimeException($errMsg);
    }

    if (!is_array($plan)) {
        throw new RuntimeException('AI gagal menyusun blueprint kampanye setelah beberapa percobaan.');
    }

    $plan['campaign']['title'] = $plan['campaign']['title'] ?? ($plan['campaign']['name'] ?? 'AI Generated Campaign');
    $plan['publication_goals'] = is_array($plan['publication_goals'] ?? null) ? $plan['publication_goals'] : [];
    $plan['meetings'] = is_array($plan['meetings'] ?? null) ? $plan['meetings'] : [];
    $plan['automations'] = is_array($plan['automations'] ?? null) ? $plan['automations'] : [];
    $plan['batch_plan'] = is_array($plan['batch_plan'] ?? null) ? $plan['batch_plan'] : ['batches' => []];
    $rawBatches = is_array($plan['batch_plan']['batches'] ?? null) ? $plan['batch_plan']['batches'] : [];
    if (count($rawBatches) > 40) {
        $appendLog($job, 'Jumlah batch dibatasi ke 40 batch maksimal untuk menjaga kestabilan kuota dan waktu eksekusi.');
        $rawBatches = array_slice($rawBatches, 0, 40);
    }
    $plan['batch_plan']['batches'] = $rawBatches;
    $plan['tasks'] = [];

    $batches = $plan['batch_plan']['batches'];
    $totalBatches = count($batches);
    $job['plan'] = $plan;
    $job['phase'] = 'batches';
    $job['progress'] = ['completed' => 0, 'total' => max(1, $totalBatches)];
    $job['eta_seconds'] = max(8, $totalBatches * 18);
    $appendLog($job, 'Blueprint "' . $plan['campaign']['title'] . "\" siap ($totalBatches batch, model: {$job['last_model_used']}).");
    mfp_ai_update_supabase_run($config, $runId, ['generated_plan' => $plan, 'status' => 'draft']);

    $detailInstruction = $detailLevel === 'detailed'
        ? 'CRITICAL: For every task and subtask, you MUST act as a content creator and strategist. Write FULL DRAFTS, scripts, step-by-step technical execution guides, and actionable ideas inside the "description" field. Use Markdown formatting.'
        : 'CRITICAL: Keep all task and subtask descriptions SHORT and CONCISE. Use bullet points. Summarize the core idea in 1-2 sentences.';

    $runBatch = static function (string $batchInstruction, string $previousTitles) use ($plan, $detailInstruction, $stage2FileHint, $selectedModel, $secrets, &$job, $jobId, $isCancelled, $sleepWithCancelCheck, $isTransientError, $appendLog): array {
        $campaignJson = json_encode($plan['campaign'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $stage2Prompt = <<<PROMPT
You are a super-powered Media Workflow Assistant.
You are acting as Stage 2 of the generation process: The Task-Generator AI.
Your ONLY job is to output a JSON array of highly detailed tasks based on the batch instruction provided.
$detailInstruction
IMPORTANT INSTRUCTION ABOUT LANGUAGE: You MUST write the content in the same language as the Campaign Context.
CRITICAL: DO NOT translate the JSON keys! JSON keys ("tasks", "title", "description", "subtasks") MUST remain strictly in English.

SCHEMA:
{
  "tasks": [
    {
      "title": "string",
      "description": "string",
      "status": "Idea",
      "priority": "Medium",
      "channel": "string",
      "content_type": "string",
      "due_date": "YYYY-MM-DD",
      "assignee_suggestion": "string",
      "approval_status": "not_started",
      "dependencies": [],
      "subtasks": [
        {
          "title": "string",
          "description": "string",
          "status": "Idea",
          "priority": "Medium",
          "due_date": "YYYY-MM-DD",
          "assignee_suggestion": "string"
        }
      ]
    }
  ]
}

Campaign Context:
$campaignJson
PROMPT;

        $parts = [
            ['text' => $stage2Prompt],
            ['text' => "Batch Instruction:\n" . $batchInstruction],
        ];
        if ($previousTitles !== '') {
            $parts[] = ['text' => "IMPORTANT: The following tasks have ALREADY been generated in previous batches. DO NOT repeat them:\n" . $previousTitles];
        }
        $parts = array_merge($parts, $stage2FileHint);

        $batchPayload = [
            'contents' => [['role' => 'user', 'parts' => $parts]],
            'generationConfig' => [
                'temperature' => 0.7,
                'maxOutputTokens' => 8192,
                'responseMimeType' => 'application/json',
            ],
        ];

        $attempt = 0;
        while ($attempt < 5) {
            if ($isCancelled()) exit(0);
            $attempt++;
            $res = mfp_ai_call_with_fallback($selectedModel, $batchPayload, $secrets);
            if (!empty($res['ok'])) {
                $parsed = mfp_ai_extract_json((string) $res['text']);
                if (is_array($parsed) && isset($parsed['tasks']) && is_array($parsed['tasks'])) {
                    $job['last_model_used'] = (string) ($res['model'] ?? $selectedModel);
                    return $parsed['tasks'];
                }
                if ($attempt < 2) {
                    $appendLog($job, "Format JSON batch belum lengkap pada percobaan $attempt, mencoba ulang...");
                    continue;
                }
                return [];
            }
            $errMsg = (string) ($res['error'] ?? 'Batch error');
            $status = (int) ($res['status'] ?? 502);
            if ($isTransientError($status, $errMsg) && $attempt < 5) {
                $appendLog($job, "Rate limit / sibuk pada batch ($errMsg). Menunggu 25 detik sebelum lanjut...");
                if (!$sleepWithCancelCheck(25)) exit(0);
                continue;
            }
            throw new RuntimeException($errMsg);
        }
        return [];
    };

    $seenTitles = [];
    for ($i = 0; $i < $totalBatches; $i++) {
        if ($isCancelled()) exit(0);
        $batch = $batches[$i];
        $batchDesc = is_string($batch)
            ? $batch
            : (string) ($batch['description'] ?? $batch['focus'] ?? $batch['section'] ?? ("Generate tasks for batch " . ($i + 1)));
        $batchLabel = strlen($batchDesc) > 95 ? trim(mfp_substr($batchDesc, 0, 92)) . '...' : $batchDesc;

        $appendLog($job, "Memproses batch " . ($i + 1) . "/$totalBatches: $batchLabel");
        $job['progress'] = ['completed' => $i, 'total' => $totalBatches];
        $job['eta_seconds'] = max(6, ($totalBatches - $i) * 18);
        mfp_ai_write_job($jobId, $job);

        $prevTitles = implode("\n- ", array_map(fn($t) => (string) ($t['title'] ?? ''), $plan['tasks']));
        $batchTasks = $runBatch($batchDesc, $prevTitles);

        $added = 0;
        foreach ($batchTasks as $t) {
            if (!is_array($t)) continue;
            $key = strtolower(trim((string) ($t['title'] ?? '')));
            if ($key !== '' && isset($seenTitles[$key])) continue;
            if ($key !== '') $seenTitles[$key] = true;
            $plan['tasks'][] = $t;
            $added++;
        }

        $job['plan'] = $plan;
        $job['progress'] = ['completed' => $i + 1, 'total' => $totalBatches];
        $job['eta_seconds'] = max(0, ($totalBatches - ($i + 1)) * 18);
        $appendLog($job, "Batch " . ($i + 1) . "/$totalBatches selesai (+$added tugas, total " . count($plan['tasks']) . ").");
        mfp_ai_update_supabase_run($config, $runId, ['generated_plan' => $plan, 'status' => 'draft']);

        if ($i < $totalBatches - 1) {
            if (!$sleepWithCancelCheck(3)) exit(0);
        }
    }

    if ($totalBatches === 0 && empty($plan['tasks'])) {
        $appendLog($job, 'Membuat daftar tugas kampanye...');
        $fallbackTasks = $runBatch($prompt, '');
        $plan['tasks'] = $fallbackTasks;
    }

    if ($isCancelled()) exit(0);

    mfp_ai_update_supabase_run($config, $runId, ['generated_plan' => $plan, 'status' => 'previewed']);

    $job['plan'] = $plan;
    $job['status'] = 'done';
    $job['phase'] = 'complete';
    $job['progress'] = ['completed' => max(1, $totalBatches), 'total' => max(1, $totalBatches)];
    $job['eta_seconds'] = 0;
    $appendLog($job, 'Semua tugas selesai dibuat dan siap ditinjau.');
} catch (Throwable $e) {
    if ($isCancelled()) exit(0);
    $job['status'] = 'failed';
    $job['error'] = $e->getMessage();
    $appendLog($job, 'Error: ' . $e->getMessage());
}
