// @ts-nocheck
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

/**
 * [SECURITY] Supabase Edge Function to proxy ticket sync to the central server.
 * This keeps the CENTRAL_WEBHOOK_SECRET server-side only (never exposed to the client).
 */

function getCorsHeaders(req: Request): Record<string, string> {
  const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map(o => o.trim()).filter(Boolean);
  const requestOrigin = req.headers.get('Origin') || '';
  
  const isAllowed = allowedOrigins.length === 0 
    ? false
    : allowedOrigins.some(allowed => {
        if (allowed === requestOrigin) return true;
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

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // [SECURITY] Verify authenticated user via JWT
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      );
    }

    const jwt = authHeader.replace('Bearer ', '');
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser(jwt);
    if (userError || !user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      );
    }

    const body = await req.json();
    const { action, ticket } = body;

    if (!action || !ticket) {
      throw new Error('Missing action or ticket data');
    }

    // [SECURITY] Read secrets from server-side env (NOT VITE_ prefixed)
    const centralUrl = Deno.env.get('CENTRAL_API_URL') || 'https://management.mdrsh.web.id/functions/v1/receive-ticket';
    const webhookSecret = Deno.env.get('CENTRAL_WEBHOOK_SECRET') || '';

    if (!webhookSecret) {
      // If no webhook secret is configured, skip sync silently
      console.warn('CENTRAL_WEBHOOK_SECRET not configured — skipping ticket sync to central server.');
      return new Response(
        JSON.stringify({ success: true, message: 'Sync skipped — no webhook secret configured' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    }

    // Proxy the request to the central server with the secret
    const response = await fetch(centralUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-secret': webhookSecret,
      },
      body: JSON.stringify({ action, ticket }),
    });

    const data = await response.json();

    return new Response(
      JSON.stringify(data),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: response.status }
    );
  } catch (error: any) {
    console.error('Error syncing ticket:', error);
    return new Response(
      JSON.stringify({ success: false, error: 'Failed to sync ticket' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
});
