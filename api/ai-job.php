<?php
declare(strict_types=1);
require __DIR__ . '/_auth-helper.php';
require __DIR__ . '/_ai-helper.php';

$config = mfp_load_config();
mfp_apply_cors($config);
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit();
if ($_SERVER['REQUEST_METHOD'] !== 'POST') mfp_json(405, ['error' => 'Method not allowed']);

$request = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($request)) mfp_json(400, ['error' => 'Invalid request']);

$user = mfp_authenticated_user($config);
$workspaceId = (string) ($request['workspace_id'] ?? '');
mfp_require_workspace_member($config, $user, $workspaceId);

$action = (string) ($request['action'] ?? '');

$spawnWorker = static function (string $jobId): bool {
    if (!function_exists('exec')) {
        return false;
    }
    $phpBin = is_executable('/usr/bin/php') ? '/usr/bin/php' : 'php';
    $workerPath = __DIR__ . '/ai-job-worker.php';
    $cmd = 'nohup ' . escapeshellarg($phpBin) . ' ' . escapeshellarg($workerPath) . ' ' . escapeshellarg($jobId) . ' >/dev/null 2>&1 &';
    $out = [];
    $code = 0;
    @exec($cmd, $out, $code);
    return $code === 0;
};

if ($action === 'start_builder') {
    mfp_rate_limit($workspaceId . ':' . $user['id'], 'ai-job', 25);

    $prompt = trim((string) ($request['prompt'] ?? ''));
    if ($prompt === '') mfp_json(400, ['error' => 'Prompt is required']);
    if (strlen($prompt) > 30000) mfp_json(400, ['error' => 'Prompt exceeds maximum allowed length']);

    $detailLevel = ($request['detail_level'] ?? 'detailed') === 'short' ? 'short' : 'detailed';
    $model = (string) ($request['model'] ?? 'gemini-4-hydrogen');
    if (!mfp_ai_is_allowed_model($model)) {
        $model = 'gemini-4-hydrogen';
    }
    $runId = isset($request['run_id']) && is_string($request['run_id']) ? $request['run_id'] : null;
    $context = is_array($request['context'] ?? null) ? $request['context'] : [];

    $files = [];
    if (!empty($request['files']) && is_array($request['files'])) {
        foreach (array_slice($request['files'], 0, 6) as $f) {
            if (!is_array($f)) continue;
            $hasInline = !empty($f['mimeType']) && !empty($f['data']) && strlen((string) $f['data']) <= 8_000_000;
            $hasText = !empty($f['text']) && is_string($f['text']);
            if ($hasInline || $hasText) {
                $files[] = [
                    'name' => (string) ($f['name'] ?? 'attachment'),
                    'mimeType' => (string) ($f['mimeType'] ?? 'text/plain'),
                    'data' => $hasInline ? (string) $f['data'] : '',
                    'text' => $hasText ? mfp_substr((string) $f['text'], 0, 45000) : '',
                ];
            }
        }
    }

    $jobId = 'job_' . bin2hex(random_bytes(12));
    $nowMs = (int) round(microtime(true) * 1000);
    $job = [
        'id' => $jobId,
        'type' => 'builder',
        'workspace_id' => $workspaceId,
        'user_id' => $user['id'],
        'run_id' => $runId,
        'prompt' => $prompt,
        'detail_level' => $detailLevel,
        'model' => $model,
        'context' => $context,
        'files' => $files,
        'status' => 'running',
        'phase' => 'blueprint',
        'progress' => ['completed' => 0, 'total' => 1],
        'eta_seconds' => 22,
        'plan' => null,
        'logs' => [
            ['time' => $nowMs, 'message' => "Menjalankan AI Campaign Builder di server latar belakang ($model)..."]
        ],
        'last_model_used' => $model,
        'error' => null,
        'started_at' => $nowMs,
        'updated_at' => $nowMs,
    ];

    mfp_ai_write_job($jobId, $job);
    mfp_ai_set_active_pointer('builder', $workspaceId, $user['id'], $jobId);
    mfp_ai_prune_old_jobs();
    if (!$spawnWorker($jobId)) {
        mfp_ai_clear_active_pointer('builder', $workspaceId, $user['id'], $jobId);
        mfp_ai_delete_job($jobId);
        mfp_json(503, ['error' => 'Background worker execution is unavailable on this server']);
    }

    mfp_json(200, ['job' => mfp_ai_sanitize_job_for_client($job)]);
}

if ($action === 'start_chat') {
    mfp_rate_limit($workspaceId . ':' . $user['id'], 'ai-job', 35);

    $model = (string) ($request['model'] ?? 'gemini-4-hydrogen');
    if (!mfp_ai_is_allowed_model($model)) {
        $model = 'gemini-4-hydrogen';
    }
    $payload = $request['payload'] ?? null;
    if (!is_array($payload) || empty($payload['contents'])) {
        mfp_json(400, ['error' => 'Invalid chat payload']);
    }
    if (strlen((string) json_encode($payload)) > 16_000_000) {
        mfp_json(413, ['error' => 'Chat payload exceeds maximum size']);
    }

    $jobId = 'job_' . bin2hex(random_bytes(12));
    $nowMs = (int) round(microtime(true) * 1000);
    $job = [
        'id' => $jobId,
        'type' => 'chat',
        'workspace_id' => $workspaceId,
        'user_id' => $user['id'],
        'model' => $model,
        'payload' => $payload,
        'prompt_preview' => mfp_substr((string) ($request['prompt_preview'] ?? ''), 0, 200),
        'fallback_reply' => (string) ($request['fallback_reply'] ?? ''),
        'status' => 'running',
        'status_message' => 'AI Content Assistant sedang memproses permintaan...',
        'reply_text' => null,
        'last_model_used' => $model,
        'error' => null,
        'started_at' => $nowMs,
        'updated_at' => $nowMs,
    ];

    mfp_ai_write_job($jobId, $job);
    mfp_ai_set_active_pointer('chat', $workspaceId, $user['id'], $jobId);
    mfp_ai_prune_old_jobs();
    if (!$spawnWorker($jobId)) {
        mfp_ai_clear_active_pointer('chat', $workspaceId, $user['id'], $jobId);
        mfp_ai_delete_job($jobId);
        mfp_json(503, ['error' => 'Background worker execution is unavailable on this server']);
    }

    mfp_json(200, ['job' => mfp_ai_sanitize_job_for_client($job)]);
}

if ($action === 'status') {
    $jobId = (string) ($request['job_id'] ?? '');
    if (!mfp_ai_is_valid_job_id($jobId)) mfp_json(400, ['error' => 'Invalid job ID']);
    $job = mfp_ai_read_job($jobId);
    if (!$job || ($job['user_id'] ?? '') !== $user['id'] || ($job['workspace_id'] ?? '') !== $workspaceId) {
        mfp_json(404, ['error' => 'Job not found']);
    }
    mfp_json(200, ['job' => mfp_ai_sanitize_job_for_client($job)]);
}

if ($action === 'active') {
    $jobType = ($request['job_type'] ?? 'builder') === 'chat' ? 'chat' : 'builder';
    $jobId = mfp_ai_get_active_pointer($jobType, $workspaceId, $user['id']);
    if (!$jobId) mfp_json(200, ['job' => null]);

    $job = mfp_ai_read_job($jobId);
    if (!$job || ($job['user_id'] ?? '') !== $user['id'] || ($job['workspace_id'] ?? '') !== $workspaceId) {
        mfp_json(200, ['job' => null]);
    }
    mfp_json(200, ['job' => mfp_ai_sanitize_job_for_client($job)]);
}

if ($action === 'cancel') {
    $jobId = (string) ($request['job_id'] ?? '');
    if (!mfp_ai_is_valid_job_id($jobId)) mfp_json(400, ['error' => 'Invalid job ID']);
    $job = mfp_ai_read_job($jobId);
    if (!$job || ($job['user_id'] ?? '') !== $user['id'] || ($job['workspace_id'] ?? '') !== $workspaceId) {
        mfp_json(404, ['error' => 'Job not found']);
    }
    $nowMs = (int) round(microtime(true) * 1000);
    $job['status'] = 'cancelled';
    $job['updated_at'] = $nowMs;
    if (($job['type'] ?? '') === 'builder') {
        $job['logs'][] = ['time' => $nowMs, 'message' => 'Generasi dibatalkan oleh pengguna.'];
        $job['logs'] = array_slice($job['logs'], -80);
        mfp_ai_clear_active_pointer('builder', $workspaceId, $user['id'], $jobId);
    } else {
        mfp_ai_clear_active_pointer('chat', $workspaceId, $user['id'], $jobId);
    }
    mfp_ai_write_job($jobId, $job);
    mfp_json(200, ['cancelled' => true]);
}

if ($action === 'clear') {
    $jobType = ($request['job_type'] ?? 'builder') === 'chat' ? 'chat' : 'builder';
    $jobId = mfp_ai_get_active_pointer($jobType, $workspaceId, $user['id']);
    if ($jobId) {
        $job = mfp_ai_read_job($jobId);
        // Only clear active pointer (and purge payload file on disk) if no longer running
        if (!$job || ($job['status'] ?? '') !== 'running') {
            mfp_ai_clear_active_pointer($jobType, $workspaceId, $user['id']);
            mfp_ai_delete_job($jobId);
        }
    }
    mfp_ai_prune_old_jobs();
    mfp_json(200, ['cleared' => true]);
}

mfp_json(400, ['error' => 'Unsupported action']);
