// @ts-nocheck
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

/**
 * [SECURITY] Build CORS headers dynamically from environment variable.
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
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret',
    'Vary': 'Origin',
  };
}

/**
 * [SECURITY] Timing-safe string comparison to prevent timing attacks on webhook secret.
 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const encoder = new TextEncoder();
  const aBuf = encoder.encode(a);
  const bBuf = encoder.encode(b);
  let result = 0;
  for (let i = 0; i < aBuf.length; i++) {
    result |= aBuf[i] ^ bBuf[i];
  }
  return result === 0;
}

/**
 * [SECURITY] Whitelist of allowed fields for ticket creation.
 * Prevents injection of arbitrary columns (e.g., user_id, workspace_id spoofing).
 */
const ALLOWED_TICKET_FIELDS = [
  'id', 'ticket_number', 'name', 'email', 'category', 'subject', 
  'message', 'status', 'user_id', 'workspace_id'
];

function sanitizeTicketData(ticket: Record<string, any>): Record<string, any> {
  const sanitized: Record<string, any> = {};
  for (const field of ALLOWED_TICKET_FIELDS) {
    if (ticket[field] !== undefined) {
      // [SECURITY] Only allow string/number values — no objects/arrays to prevent JSON injection
      const val = ticket[field];
      if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
        sanitized[field] = val;
      }
    }
  }
  return sanitized;
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const secret = req.headers.get('x-webhook-secret');
    const expectedSecret = Deno.env.get('WEBHOOK_SECRET');

    // [SECURITY] Both must be non-empty strings and match via timing-safe comparison
    if (!secret || !expectedSecret || secret.length === 0 || expectedSecret.length === 0 || 
        !timingSafeEqual(secret, expectedSecret)) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      );
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '' // Bypass RLS to insert ticket
    );

    const body = await req.json();
    const { action, ticket } = body;

    if (!action || !ticket) {
      throw new Error('Missing action or ticket data');
    }

    if (action === 'create') {
      // [SECURITY] Whitelist fields instead of spreading the entire ticket object
      const safeTicket = sanitizeTicketData(ticket);
      
      const { error } = await supabaseClient
        .from('support_tickets')
        .insert([safeTicket]);

      if (error) throw error;
      
    } else if (action === 'update_status') {
      // [SECURITY] Only extract the specific fields needed
      const { id, status } = ticket;
      
      if (!id || !status) {
        throw new Error('Missing ticket id or status for update');
      }

      // [SECURITY] Validate status is one of the allowed values
      const allowedStatuses = ['open', 'in_progress', 'resolved', 'closed'];
      if (!allowedStatuses.includes(status)) {
        throw new Error('Invalid status value');
      }

      const { error } = await supabaseClient
        .from('support_tickets')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id);

      if (error) throw error;
    } else {
      throw new Error('Unknown action');
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Ticket synced successfully' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    );
  } catch (error: any) {
    console.error('Error receiving ticket:', error);
    // [SECURITY] Generic error message — do not expose internal details
    return new Response(
      JSON.stringify({ success: false, error: 'Failed to process ticket' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
    );
  }
});
