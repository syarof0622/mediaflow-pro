# security deployment checklist

This release changes cPanel storage from a browser-shared key to Supabase Bearer authentication. Deploy the frontend and `api/` directory together; do not deploy only one side.

1. Copy `config/storage-config.example.php` to `config/storage-config.php` on the server.
2. Set `APP_ALLOWED_ORIGINS` only when the SPA is hosted on another origin. Use exact comma-separated origins. Leave it empty for same-origin hosting.
3. Set `SUPABASE_SERVICE_ROLE_KEY` only if the AI proxy is enabled. This key must never be placed in `runtime-config.json`, Git, or a deployment archive.
4. Remove `CPANEL_UPLOAD_KEY` from the deployed `config/runtime-config.json`, then rotate the old shared key. The application no longer uses it.
5. Confirm Apache serves `config/runtime-config.json` but blocks `config/storage-config.php`, and that `storage/.htaccess` is deployed.
6. Apply the same release to the PHP API and frontend, then test authenticated cPanel uploads for avatar, task attachment, workspace/brainstorming asset, chat attachment, and export. New user files are not uploaded to Supabase Storage.
7. Run this once in cPanel Terminal from the application root to repair directories created by older releases: `find storage -type d -exec chmod 755 {} +` followed by `find storage -type f -exec chmod 644 {} +`. Do not delete or replace the existing `storage/workspaces` directory during deployment.

Existing Supabase and legacy cPanel URLs remain readable for migration compatibility; they are not moved or deleted during deployment. All new uploads use the canonical `storage/workspaces/{workspaceId}/{resourceType}/{entityId?}/...` layout. Deletion of legacy task, campaign, chat, avatar, and export paths is accepted only after workspace/entity ownership is verified.

Recommended resource folders are `avatars/{userId}`, `tasks/{taskId}`, `campaigns/{campaignId}`, `brainstorming/{boardId}`, `chat/{channelId}/{userId}`, `branding/{workspaceId}`, and `exports/{workspaceId}`. Never empty or overwrite the `storage/` directory when installing a release.
