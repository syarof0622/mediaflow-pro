<?php
/**
 * Copy this file to storage-config.php on the production server and fill the
 * values there. Never commit or place the real file in a downloadable build.
 */
if (!defined('MFP_INTERNAL')) {
    http_response_code(403);
    exit;
}

return [
    // Comma-separated origins allowed to call the PHP APIs. Leave empty when
    // the frontend and API are served from the same origin.
    'APP_ALLOWED_ORIGINS' => '',

    // Required by server-side AI proxy. It is never sent to the browser or
    // written into runtime-config.json.
    'SUPABASE_SERVICE_ROLE_KEY' => '',

    // Public HTTPS origin of this MediaFlow installation, without trailing /.
    'APP_BASE_URL' => 'https://management.example.com',

    // Generate with: openssl rand -hex 32
    // Used for encrypting server-side secrets (integration tokens, etc.).
    'TOKEN_ENCRYPTION_KEY' => '',
];
