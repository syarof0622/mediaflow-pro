import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

const readRepoFile = (relPath: string) => readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('Backend API & Egress Safety Contracts', () => {
  it('enforces CLI-only execution on social-auto-sync worker', () => {
    const worker = readRepoFile('api/social-auto-sync.php');
    expect(worker).toContain("if (PHP_SAPI !== 'cli')");
    expect(worker).toContain('http_response_code(403)');
    expect(worker).toContain('autosync.lock');
    expect(worker).toContain('delta_only');
  });

  it('uses Prefer: return=minimal and local disk live_status zero-egress endpoint', () => {
    const syncPhp = readRepoFile('api/social-sync.php');
    const enginePhp = readRepoFile('api/_social-sync-engine.php');

    expect(syncPhp).toContain("if ($action === 'live_status')");
    expect(syncPhp).toContain('Prefer: resolution=merge-duplicates,return=minimal');
    expect(enginePhp).toContain('Prefer: resolution=merge-duplicates,return=minimal');
    expect(enginePhp).toContain('mfp_social_validate_external_url');
    expect(enginePhp).toContain('FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE');
  });

  it('validates tracker token format and origin host match in web-collect.php', () => {
    const collectPhp = readRepoFile('api/web-collect.php');
    expect(collectPhp).toContain('/^mfp_[a-f0-9]{24}$/i');
    expect(collectPhp).toContain('HTTP_ORIGIN');
    expect(collectPhp).toContain('http_response_code(403)');
    expect(collectPhp).toContain('flock($handle, LOCK_EX)');
  });

  it('enforces single-use CSRF state & workspace membership on meta-oauth.php + hybrid IG sync', () => {
    const oauthPhp = readRepoFile('api/meta-oauth.php');
    const enginePhp = readRepoFile('api/_social-sync-engine.php');

    expect(oauthPhp).toContain('mfp_require_workspace_member');
    expect(oauthPhp).toContain('@unlink($stateFile)');
    expect(oauthPhp).toContain('fb_exchange_token');
    expect(enginePhp).toContain('business_discovery.username(');
    expect(enginePhp).toContain('mfp_social_extract_ig_username');
  });

  it('wires SSRF-guarded live web search & URL browsing into DeepSeek and Gemini AI runners', () => {
    const webHelper = readRepoFile('api/_web-search-helper.php');
    const aiHelper = readRepoFile('api/_ai-helper.php');
    const jobWorker = readRepoFile('api/ai-job-worker.php');
    const chatRunner = readRepoFile('src/lib/aiChatRunner.ts');

    expect(webHelper).toContain('FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE');
    expect(webHelper).toContain('mfp_web_search');
    expect(webHelper).toContain('mfp_web_fetch_url');
    expect(aiHelper).toContain('mfp_ai_web_tool_definitions_openai');
    expect(aiHelper).toContain('mfp_ai_web_tool_definitions_gemini');
    expect(aiHelper).toContain('tool_calls');
    expect(aiHelper).toContain('functionCall');
    expect(jobWorker).toContain('web_sources');
    expect(chatRunner).toContain('enableWebSearch');
  });

  it('uses only valid PostgreSQL column names in taskService, aiWorkspaceContextService, and brainstormingService projections', () => {
    const taskServiceSrc = readRepoFile('src/services/taskService.ts');
    const contextServiceSrc = readRepoFile('src/services/aiWorkspaceContextService.ts');
    const boardServiceSrc = readRepoFile('src/services/brainstormingService.ts');

    expect(taskServiceSrc).not.toMatch(/TASK_LIST_COLUMNS[\s\S]*\btags\b/);
    expect(contextServiceSrc).not.toContain(',tags,');
    expect(boardServiceSrc).not.toMatch(/BOARD_LIST_COLUMNS[\s\S]*\bcampaign_id\b/);
  });

  it('enforces auth, workspace role verification, and service-role delete on api/invite-manage.php', () => {
    const invitePhp = readRepoFile('api/invite-manage.php');
    expect(invitePhp).toContain('mfp_authenticated_user');
    expect(invitePhp).toContain("in_array($memberRole, ['owner', 'admin', 'editor'], true)");
    expect(invitePhp).toContain('Prefer: return=representation');
    expect(invitePhp).toContain("mfp_json(403, ['error' => 'Insufficient permissions to delete invite links'])");
  });

  it('minimizes PostgREST & Auth egress across PHP caches, task projections, and batch dependencies', () => {
    const authHelperPhp = readRepoFile('api/_auth-helper.php');
    const brainstormPhp = readRepoFile('api/brainstorm-share.php');
    const socialSyncPhp = readRepoFile('api/social-sync.php');
    const taskServiceSrc = readRepoFile('src/services/taskService.ts');
    const sidebarSrc = readRepoFile('src/components/layout/Sidebar.tsx');
    const timelineSrc = readRepoFile('src/components/timeline/ProjectTimelineView.tsx');

    expect(authHelperPhp).toContain('mfp_auth_cache_get');
    expect(brainstormPhp).not.toContain('brainstorming_boards?select=*');
    expect(socialSyncPhp).toContain('$loadSummaryState');
    expect(taskServiceSrc).toContain('listTaskStageSummaries');
    expect(taskServiceSrc).toContain(".rpc('get_my_assigned_tasks')\n          .select(TASK_LIST_COLUMNS)");
    const workspaceQueriesSrc = readFileSync(
      resolve(process.cwd(), 'src/hooks/useWorkspaceQueries.ts'),
      'utf-8'
    );
    expect(sidebarSrc).toContain('useTaskStageSummaries');
    expect(workspaceQueriesSrc).toContain('taskService.listTaskStageSummaries');
    expect(timelineSrc).toContain('taskService.getDependenciesForTasks');
    expect(timelineSrc).not.toContain('taskService.getTaskDependencies(');
  });
});

describe('Role, origin and cache hardening contracts', () => {
  it('blocks guests from deleting files and changing board sharing', () => {
    expect(readRepoFile('api/delete.php')).toContain('mfp_require_non_guest_role($role)');
    expect(readRepoFile('api/brainstorm-share.php')).toContain('mfp_require_non_guest_role($role)');
  });

  it('builds tracker and OAuth URLs from the configured public origin', () => {
    for (const file of ['api/social-sync.php', 'api/_social-sync-engine.php', 'api/meta-oauth.php']) {
      const src = readRepoFile(file);
      expect(src).toContain('mfp_public_origin(');
      expect(src).not.toContain('https://media.jtrends.web.id/api/');
      expect(src).not.toMatch(/\$_SERVER\['HTTP_HOST'\]/);
    }
  });

  it('creates cache directories through the protected helper', () => {
    for (const file of ['api/_ai-helper.php', 'api/_social-sync-engine.php', 'api/brainstorm-share.php']) {
      expect(readRepoFile(file)).toContain('mfp_ensure_cache_dir(');
    }
    expect(readRepoFile('api/_auth-helper.php')).toContain('Require all denied');
  });
});

describe('Supabase keep-alive contracts', () => {
  it('keeps the PHP keep-alive CLI-only and body-less', () => {
    const php = readRepoFile('api/supabase-keepalive.php');
    expect(php).toContain("if (PHP_SAPI !== 'cli')");
    expect(php).toContain('CURLOPT_NOBODY => true');
  });

  it('pings with a HEAD request on a schedule', () => {
    const wf = readRepoFile('.github/workflows/supabase-keepalive.yml');
    expect(wf).toContain('schedule:');
    expect(wf).toMatch(/curl[^\n]*-I \\/);
  });
});
