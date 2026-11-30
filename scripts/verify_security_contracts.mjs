import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const migration = await read('supabase/migrations/050_comprehensive_remediation.sql');
const chatService = await read('src/services/chatService.ts');
const chatPage = await read('src/pages/ChatPage.tsx');
const publicProject = await read('src/pages/PublicProjectPage.tsx');
const authHelper = await read('api/_auth-helper.php');
const sidebar = await read('src/components/layout/Sidebar.tsx');
const storageService = await read('src/services/storageService.ts');
const taskService = await read('src/services/taskService.ts');
const safeImage = await read('src/components/ui/SafeImage.tsx');
const uploadApi = await read('api/upload.php');
const viteConfig = await read('vite.config.ts');
const aiAgentService = await read('src/services/aiAgentService.ts');
const onboardingWizard = await read('src/components/setup/OnboardingWizard.tsx');
const appRoutes = await read('src/App.tsx');
const ownerBuild = await read('build_final_deploy_owner.sh');
const frontendFiles = await Promise.all([
  'src/services/aiAgentService.ts',
  'src/services/settingsService.ts',
  'src/pages/SettingsPage.tsx',
  'src/pages/AiAssistantPage.tsx',
  'src/components/ai/ChatAssistant.tsx',
  'src/components/task/TaskDetailDrawer.tsx',
  'src/components/setup/OnboardingWizard.tsx'
].map(read));

assert(migration.includes("IF channel_record.channel_type = 'private' OR channel_record.is_private"), 'Private-channel authorization branch is missing');
assert(migration.includes('Private means participants only'), 'Private chats must remain participant-only');
assert(migration.includes('CREATE OR REPLACE FUNCTION public.hide_chat_message'), 'hide_chat_message RPC is missing');
assert(migration.includes('CREATE OR REPLACE FUNCTION public.hide_chat_channel_history'), 'hide_chat_channel_history RPC is missing');
assert(migration.includes('CREATE OR REPLACE FUNCTION public.get_or_create_private_channel'), 'Atomic private-chat RPC is missing');
assert(migration.includes('CREATE OR REPLACE FUNCTION public.get_or_create_context_channel'), 'Atomic context-chat RPC is missing');
assert(migration.includes("UPDATE storage.buckets\nSET public = false\nWHERE id IN ('chat-attachments', 'report-exports')"), 'Private storage buckets are not enforced');
assert(migration.includes("(string_to_array(name, '/'))[3] = auth.uid()::text"), 'Attachment uploader scope is missing');
assert(migration.includes('user_integration_secrets'), 'Server-side integration secret store is missing');
assert(!migration.includes('FOR SELECT TO public'), 'A public SELECT policy remains in remediation migration');

const chatAttachmentUpload = chatService.slice(chatService.indexOf('uploadFileAttachment:'), chatService.indexOf('sendMessageWithAttachment:'));
assert(
  chatAttachmentUpload.includes('storage.uploadToCpanel(file, workspaceId, `chat/${channelId}/${user.id}`') ||
  chatAttachmentUpload.includes('storage.uploadFile(file, workspaceId, `chat/${channelId}/${user.id}`'),
  'New chat uploads must be cPanel and channel scoped'
);
assert(!chatAttachmentUpload.includes(".from('chat-attachments')"), 'New chat uploads must not use Supabase Storage');
assert(chatPage.includes('currentChannelId);'), 'Chat page does not pass channel scope to attachment upload');
assert(publicProject.includes('<KanbanBoard projectId={project.id} filterText="" isReadonly />'), 'Public board is not read-only');
assert(sidebar.includes('mfp:favorites:${user.id}:${currentWorkspace.id}'), 'Favorites are not persisted per user and workspace');
assert(sidebar.includes('localStorage.setItem(pinStorageKey'), 'Favorites do not survive a reload');
const workspaceAssetUpload = storageService.slice(storageService.indexOf('async uploadWorkspaceAsset'));
assert(
  workspaceAssetUpload.includes('return this.uploadToCpanel(file, workspaceId, resourcePath') ||
  workspaceAssetUpload.includes('await this.uploadFile(file, workspaceId, resourcePath'),
  'Workspace images must use cPanel storage'
);
assert(!workspaceAssetUpload.includes(".from('media-assets')"), 'New workspace images must not use Supabase Storage');
assert(storageService.includes('isCpanelFileUrl('), 'Legacy cPanel URLs are not recognized');
assert(storageService.includes('`/__cpanel_proxy'), 'Local cPanel requests are not proxied');
assert(storageService.includes('getCpanelStoragePath('), 'cPanel database paths are not preserved');
const taskAttachmentUpload = taskService.slice(taskService.indexOf('uploadMediaAsset:'), taskService.indexOf('deleteMediaAsset:'));
assert(
  taskAttachmentUpload.includes('storage.uploadToCpanel(file, workspaceId, resourcePath') ||
  taskAttachmentUpload.includes('storage.uploadFile(file, workspaceId, resourcePath'),
  'Task attachments must use cPanel storage'
);
assert(!taskAttachmentUpload.includes(".from('media-assets')"), 'New task attachments must not use Supabase Storage');
assert(uploadApi.includes('@chmod($directory, 0755)'), 'cPanel media directories must be web-traversable');
assert(uploadApi.includes('@chmod($target, 0644)'), 'cPanel media files must be web-readable');
assert(uploadApi.includes("if ($action === 'list')"), 'Existing cPanel files must be listed through the upload endpoint');
assert(safeImage.includes('onError={() => setFailed(true)}'), 'Broken image fallback is missing');

const frontend = frontendFiles.join('\n');
assert(!frontend.includes('VITE_GEMINI_API_KEY'), 'Gemini key fallback is still bundled into the browser');
assert(!/localStorage\.setItem\(['"]gemini/.test(frontend), 'Gemini credentials are still written to localStorage');
assert(
  aiAgentService.includes('AI proxy returned an empty response') ||
  aiAgentService.includes('AI proxy mengembalikan respons kosong'),
  'AI proxy null responses are not handled'
);
assert(aiAgentService.includes('data?.candidates?.[0]'), 'Gemini candidates are not null-safe');
assert(viteConfig.includes("'/api':"), 'Local AI PHP requests are not proxied to cPanel');
const aiProxy = await read('api/ai-proxy.php');
assert(aiProxy.includes("!str_starts_with($serviceKey, 'sb_secret_')"), 'New Supabase secret keys are incorrectly sent as Bearer JWTs');
assert(aiProxy.includes('Gemini key is not stored for the active user and workspace'), 'AI credential errors remain ambiguous');

assert(onboardingWizard.includes('supabaseServiceRoleKey') && onboardingWizard.includes('tokenEncryptionKey'), 'Onboarding does not collect the private server foundation');
assert(onboardingWizard.includes("anchor.download = 'storage-config.php'"), 'Onboarding does not generate the private server configuration');
assert(!/localStorage\.setItem\([^\n]*(supabaseServiceRoleKey|tokenEncryptionKey)/i.test(onboardingWizard), 'Onboarding server secrets must never be persisted in browser storage');
assert(ownerBuild.includes('cp -R cron deploy-payload/'), 'Owner deployment does not include cPanel cron');

for (const schemaPath of [
  'src/lib/master_schema.sql',
  'supabase/master_schema.sql',
  'supabase/schema.sql',
  'SQL-SETUP.sql',
  'SQL-SETUP-SAFE.sql'
]) {
  const schema = await read(schemaPath);
  const markerCount = schema.split('-- BEGIN MIGRATION 050_comprehensive_remediation.sql').length - 1;
  assert(markerCount === 1, `${schemaPath} must contain migration 050 exactly once`);
  assert(!schema.includes('DROP TABLE IF EXISTS profiles CASCADE'), `${schemaPath} still contains destructive setup teardown`);
}

for (const apiPath of ['api/upload.php', 'api/delete.php', 'api/ai-proxy.php']) {
  const api = await read(apiPath);
  assert(/require(?:_once)?\s+__DIR__\s*\.\s*['"]\/_auth-helper\.php['"]/.test(api), `${apiPath} is missing shared JWT/license authorization`);
  assert(api.includes("$workspaceId . ':' . $user['id']"), `${apiPath} rate limiting is not scoped per user`);
}

assert(authHelper.includes("function mfp_rate_limit(string $scope"), 'Shared rate limiter must accept an isolated scope');
assert(authHelper.includes("[1-5][0-9a-f]{3}-[89ab]"), 'Workspace identifiers are not validated as canonical UUIDs');
assert(authHelper.includes('function mfp_authorized_storage_path('), 'Legacy cPanel files cannot be deleted safely');
assert(authHelper.includes("'tasks' => 'content_tasks'"), 'Legacy task paths are not ownership checked');

console.log('Security and flow contracts passed.');
