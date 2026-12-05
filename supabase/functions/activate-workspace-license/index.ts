// @ts-nocheck
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.14.0";

/**
 * [SECURITY] Build CORS headers dynamically from environment variable.
 * Falls back to rejecting unknown origins instead of allowing all.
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
    // [SECURITY] Require authenticated caller who is an active owner/admin of target workspace
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ valid: false, error: 'Unauthorized' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      );
    }

    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user }, error: userError } = await userClient.auth.getUser(jwt);
    if (userError || !user) {
      return new Response(
        JSON.stringify({ valid: false, error: 'Unauthorized' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      );
    }

    const { license_key, domain, install_id, app_id, app_version, workspace_id } = await req.json();

    if (!workspace_id) {
      throw new Error('Workspace ID is required');
    }
    
    if (!license_key) {
        throw new Error('License key is required');
    }

    // [SECURITY] Validate workspace_id format (UUID) to prevent injection
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(workspace_id)) {
      throw new Error('Invalid workspace ID format');
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { data: membership } = await supabaseAdmin
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspace_id)
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (!membership || !['owner', 'admin'].includes(membership.role)) {
      return new Response(
        JSON.stringify({ valid: false, error: 'Forbidden: Only workspace owners or admins can activate a license' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
      );
    }

    // Connect to external license validation server
    const licenseServerUrl = Deno.env.get('LICENSE_SERVER_URL') || 'https://license.mdrsh.web.id';
    
    const response = await fetch(`${licenseServerUrl}/api/license/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        license_key,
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

    if (!data || typeof data !== 'object') {
      return new Response(
        JSON.stringify({ valid: false, error: 'License server unavailable. Please check LICENSE_SERVER_URL.' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 502 }
      );
    }

    // If the license is valid, use the SERVICE_ROLE_KEY to securely update the database
    // bypassing the RLS trigger that blocks normal authenticated users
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
        // [SECURITY] Generic error to client — details logged server-side only
        throw new Error("Failed to synchronize license with database");
      }
    }

    return new Response(
      JSON.stringify(data),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: response.status }
    );
  } catch (error) {
    console.error("Activation Error:", error);
    // [SECURITY] Return generic error message — do not leak internal details
    const safeMessage = (error.message === 'Workspace ID is required' || 
                         error.message === 'License key is required' ||
                         error.message === 'Invalid workspace ID format')
      ? error.message 
      : 'License activation failed. Please try again.';
    return new Response(
      JSON.stringify({ valid: false, error: safeMessage }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
    );
  }
});
