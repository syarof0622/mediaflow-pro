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

$action = (string) ($request['action'] ?? 'get');
$boardId = trim((string) ($request['board_id'] ?? ''));
if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i', $boardId)) {
    mfp_json(400, ['error' => 'Invalid board identifier']);
}

$serviceKey = (string) ($config['private']['SUPABASE_SERVICE_ROLE_KEY'] ?? '');
$supabaseBase = rtrim((string) ($config['runtime']['SUPABASE_URL'] ?? ''), '/');
if ($serviceKey === '' || $supabaseBase === '') {
    mfp_json(503, ['error' => 'Server database configuration unavailable']);
}
$adminHeaders = mfp_ai_admin_headers($serviceKey);

$shareDir = dirname(__DIR__) . '/cache/brainstorm-shares';
if (!is_dir($shareDir)) {
    @mkdir($shareDir, 0750, true);
}
$shareFile = $shareDir . '/' . strtolower($boardId) . '.json';

$readShareConfig = static function () use ($shareFile): array {
    if (!is_file($shareFile)) {
        return ['share_mode' => 'teams'];
    }
    $raw = @file_get_contents($shareFile);
    $parsed = is_string($raw) ? json_decode($raw, true) : null;
    $mode = is_array($parsed) && ($parsed['share_mode'] ?? '') === 'public' ? 'public' : 'teams';
    return ['share_mode' => $mode];
};

$writeShareConfig = static function (string $mode, string $userId) use ($shareFile): void {
    $tmp = $shareFile . '.tmp.' . bin2hex(random_bytes(4));
    $payload = json_encode([
        'share_mode' => $mode === 'public' ? 'public' : 'teams',
        'updated_by' => $userId,
        'updated_at' => gmdate('c'),
    ]);
    if (@file_put_contents($tmp, $payload) !== false) {
        @chmod($tmp, 0640);
        @rename($tmp, $shareFile);
    }
};

$optionalAuthenticatedUser = static function () use ($config): ?array {
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (!preg_match('/^Bearer\s+(.+)$/i', $header, $matches)) {
        return null;
    }
    $token = trim($matches[1]);
    if ($token === '') return null;
    $runtime = $config['runtime'];
    [$status, $user] = mfp_curl('GET', rtrim($runtime['SUPABASE_URL'], '/') . '/auth/v1/user', [
        'apikey: ' . $runtime['SUPABASE_ANON_KEY'],
        'Authorization: Bearer ' . $token,
    ]);
    if ($status !== 200 || !is_array($user) || empty($user['id'])) {
        return null;
    }
    return ['id' => (string) $user['id'], 'token' => $token];
};

$isWorkspaceMember = static function (string $workspaceId, string $userId) use ($supabaseBase, $adminHeaders): bool {
    if ($workspaceId === '' || $userId === '') return false;
    $query = '/rest/v1/workspace_members?select=workspace_id&workspace_id=eq.'
        . rawurlencode($workspaceId)
        . '&user_id=eq.' . rawurlencode($userId)
        . '&status=eq.active&limit=1';
    [$status, $rows] = mfp_curl('GET', $supabaseBase . $query, $adminHeaders);
    return $status === 200 && is_array($rows) && count($rows) === 1;
};

// Fetch lightweight board metadata first; heavy nodes & edges JSONB are only fetched after authorization succeeds on `get`
$boardMetaQuery = '/rest/v1/brainstorming_boards?select=id,workspace_id,name,description,is_public,created_by,created_at,updated_at&id=eq.' . rawurlencode($boardId) . '&limit=1';
[$bStatus, $bRows] = mfp_curl('GET', $supabaseBase . $boardMetaQuery, $adminHeaders);
if ($bStatus !== 200 || !is_array($bRows) || empty($bRows[0])) {
    mfp_json(404, ['error' => 'Brainstorming board not found']);
}
$board = $bRows[0];
$boardWorkspaceId = (string) ($board['workspace_id'] ?? '');

if ($action === 'set_mode') {
    $user = mfp_authenticated_user($config);
    mfp_require_workspace_member($config, $user, $boardWorkspaceId);
    mfp_rate_limit($boardWorkspaceId . ':' . $user['id'], 'brainstorm-share', 30);

    $mode = ($request['share_mode'] ?? 'teams') === 'public' ? 'public' : 'teams';
    $writeShareConfig($mode, $user['id']);

    // Best-effort sync to database column if migration 055 has been applied
    mfp_curl(
        'PATCH',
        $supabaseBase . '/rest/v1/brainstorming_boards?id=eq.' . rawurlencode($boardId),
        array_merge($adminHeaders, ['Content-Type: application/json', 'Prefer: return=minimal']),
        json_encode(['is_public' => $mode === 'public']),
        10
    );

    mfp_json(200, [
        'share_mode' => $mode,
        'board_id' => $boardId,
    ]);
}

if ($action === 'get') {
    $cfg = $readShareConfig();
    $dbPublic = !empty($board['is_public']);
    $shareMode = ($cfg['share_mode'] === 'public' || $dbPublic) ? 'public' : 'teams';

    $caller = $optionalAuthenticatedUser();
    $memberAccess = $caller !== null && $isWorkspaceMember($boardWorkspaceId, $caller['id']);

    if (!$memberAccess && $shareMode !== 'public') {
        mfp_json(403, [
            'access' => 'denied',
            'share_mode' => 'teams',
            'error' => 'Board ini bersifat Teams only. Minta pemilik board mengundang Anda ke workspace atau mengubah akses menjadi Public.',
        ]);
    }

    $canvasQuery = '/rest/v1/brainstorming_boards?select=nodes,edges&id=eq.' . rawurlencode($boardId) . '&limit=1';
    [$cStatus, $cRows] = mfp_curl('GET', $supabaseBase . $canvasQuery, $adminHeaders);
    if ($cStatus === 200 && is_array($cRows) && !empty($cRows[0])) {
        $board['nodes'] = $cRows[0]['nodes'] ?? [];
        $board['edges'] = $cRows[0]['edges'] ?? [];
    } else {
        $board['nodes'] = [];
        $board['edges'] = [];
    }

    if ($memberAccess) {
        mfp_json(200, [
            'access' => 'member',
            'share_mode' => $shareMode,
            'board' => $board,
        ]);
    }

    $publicBoard = [
        'id' => $board['id'],
        'workspace_id' => $board['workspace_id'],
        'name' => $board['name'],
        'description' => $board['description'] ?? null,
        'nodes' => $board['nodes'],
        'edges' => $board['edges'],
        'created_at' => $board['created_at'] ?? null,
        'updated_at' => $board['updated_at'] ?? null,
        'is_public' => true,
    ];
    mfp_json(200, [
        'access' => 'public',
        'share_mode' => 'public',
        'board' => $publicBoard,
    ]);
}

mfp_json(400, ['error' => 'Unsupported action']);
