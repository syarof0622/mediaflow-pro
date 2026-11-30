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

    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!serviceRoleKey) throw new Error('Service configuration unavailable');
    const serviceClient = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceRoleKey);

    const body = await req.json();
    const action = body?.action;
    const ticketId = body?.ticket?.id;
    if (!['create', 'update_status'].includes(action) || !ticketId) {
      throw new Error('Missing or invalid ticket action');
    }

    const { data: profile } = await serviceClient
      .from('profiles')
      .select('is_super_admin')
      .eq('id', user.id)
      .single();

    let ticketQuery = serviceClient
      .from('support_tickets')
      .select('id,ticket_number,user_id,workspace_id,name,email,category,subject,message,status,created_at,updated_at')
      .eq('id', ticketId);

    if (action === 'create') {
      ticketQuery = ticketQuery.eq('user_id', user.id);
    } else if (!profile?.is_super_admin) {
      return new Response(
        JSON.stringify({ success: false, error: 'Forbidden' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
      );
    }

    const { data: canonicalTicket, error: ticketError } = await ticketQuery.single();
    if (ticketError || !canonicalTicket) {
      return new Response(
        JSON.stringify({ success: false, error: 'Ticket not found' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 404 }
      );
    }

    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count } = await serviceClient
      .from('integration_request_log')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('operation', 'sync-ticket')
      .gte('created_at', since);
    if ((count || 0) >= 20) {
      return new Response(
        JSON.stringify({ success: false, error: 'Too many requests' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 429 }
      );
    }
    await serviceClient.from('integration_request_log').insert({
      workspace_id: canonicalTicket.workspace_id,
      user_id: user.id,
      operation: 'sync-ticket'
    });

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
      body: JSON.stringify({ action, ticket: canonicalTicket }),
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
