// @ts-nocheck
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.14.0";

/**
 * [SECURITY] Build CORS headers dynamically from environment variable.
 */
function getCorsHeaders(req: Request): Record<string, string> {
  const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map(o => o.trim()).filter(Boolean);
  const requestOrigin = req.headers.get('Origin') || '';
  
  const isAllowed = allowedOrigins.length === 0 
    ? false  // No config = deny all cross-origin by default
    : allowedOrigins.some(allowed => {
        if (allowed === requestOrigin) return true;
        // Support wildcard subdomains: *.example.com
        if (allowed.startsWith('*.')) {
          const domain = allowed.slice(2);
          return requestOrigin.endsWith(domain) && requestOrigin.includes('://');
        }
        return false;
      });

  return {
    'Access-Control-Allow-Origin': isAllowed ? requestOrigin : allowedOrigins[0] || '',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  };
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // [SECURITY] Require Authorization Header
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      throw new Error('Missing Authorization header');
    }

    const { license_token, domain, install_id, app_id, app_version, workspace_id } = await req.json();

    if (!workspace_id) {
      throw new Error('Workspace ID is required');
    }

    // [SECURITY] Validate workspace_id format (UUID) to prevent injection
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(workspace_id)) {
      throw new Error('Invalid workspace ID format');
    }

    // [SECURITY] Verify user owns the workspace before doing anything
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );
    
    // We check if the user has access to this workspace
    // Assuming RLS policies allow users to select their own workspaces
    const { data: userWorkspace, error: verifyError } = await userClient
      .from('workspaces')
      .select('id')
      .eq('id', workspace_id)
      .single();

    if (verifyError || !userWorkspace) {
      console.error("Authorization Error: User does not have access to this workspace");
      return new Response(
        JSON.stringify({ valid: false, error: 'Unauthorized to modify this workspace' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
      );
    }
    
    // Connect to external license validation server
    const licenseServerUrl = Deno.env.get('LICENSE_SERVER_URL') || 'https://license.mdrsh.web.id';
    
    // Initialize Admin Client for the privileged update
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // If no token is provided, we can't validate with the server.
    // This happens if the frontend deleted it, but tries to sync.
    // In this case, we MUST mark the workspace as invalid.
    if (!license_token) {
      await supabaseAdmin
        .from('workspaces')
        .update({ 
          license_plan: 'Free',
          license_status: 'invalid'
        })
        .eq('id', workspace_id);
        
      return new Response(
        JSON.stringify({ valid: false, message: 'Missing token, marked invalid' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    }

    const response = await fetch(`${licenseServerUrl}/api/license/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        license_token,
        domain,
        install_id,
        app_id,
        app_version
      })
    });

    const rawText = await response.text();
    let data: any = null;
    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }

    if (!data || typeof data !== 'object' || response.status >= 500 || response.status === 404) {
      return new Response(
        JSON.stringify({ valid: false, transient: true, error: 'License server unavailable' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 502 }
      );
    }

    // Securely update the database using SERVICE_ROLE_KEY only when license server returns explicit JSON decision
    if (response.ok && data.valid) {
      const { error: updateError } = await supabaseAdmin
        .from('workspaces')
        .update({ 
          license_plan: data.plan || 'Free',
          license_status: 'valid'
        })
        .eq('id', workspace_id);

      if (updateError) {
        console.error("Database Update Error:", updateError);
        throw new Error("Failed to synchronize license with database");
      }
    } else {
      // Token is invalid/revoked! Mark the workspace as invalid!
      const { error: updateError } = await supabaseAdmin
        .from('workspaces')
        .update({ 
          license_plan: 'Free',
          license_status: 'invalid'
        })
        .eq('id', workspace_id);

      if (updateError) {
        console.error("Database Update Error:", updateError);
        throw new Error("Failed to synchronize license revocation with database");
      }
    }

    return new Response(
      JSON.stringify(data),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: response.status }
    );
  } catch (error) {
    console.error("Sync Error:", error);
    // [SECURITY] Return generic error message
    const safeMessage = (error.message === 'Workspace ID is required' || 
                         error.message === 'Invalid workspace ID format' ||
                         error.message === 'Missing Authorization header')
      ? error.message 
      : 'License sync failed. Please try again.';
    return new Response(
      JSON.stringify({ valid: false, error: safeMessage }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
    );
  }
});
