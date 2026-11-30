// @ts-nocheck
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import * as nodemailer from "npm:nodemailer";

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
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  };
}

/**
 * [SECURITY] HTML-escape a string to prevent XSS in email templates.
 * Escapes &, <, >, ", and ' characters.
 */
function escapeHtml(str: string | undefined | null): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * [SECURITY] Validate and sanitize URL for use in href attributes.
 * Only allows http: and https: protocols.
 */
function sanitizeUrl(url: string | undefined | null): string {
  if (!url) return '#';
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Invalid URL
  }
  return '#';
}

/**
 * [SECURITY] Decrypt SMTP password that was encrypted with AES-GCM.
 * Supports two key derivation approaches:
 * 1. Workspace-derived key: SHA-256('mfp-smtp-{workspaceId}') — matches client-side encryption
 * 2. SMTP_ENCRYPTION_KEY env var: hex-encoded 256-bit key
 * Falls back to treating as plaintext for backward compatibility.
 */
async function decryptSmtpPassword(encryptedPass: string, workspaceId?: string): Promise<string> {
  // If the value doesn't contain the separator, it's likely plaintext (pre-migration)
  if (!encryptedPass || !encryptedPass.includes(':')) {
    return encryptedPass;
  }

  const [ivB64, ciphertextB64] = encryptedPass.split(':');
  
  try {
    const iv = Uint8Array.from(atob(ivB64), c => c.charCodeAt(0));
    const ciphertext = Uint8Array.from(atob(ciphertextB64), c => c.charCodeAt(0));

    // Approach 1: Workspace-derived key (matches client-side encryption)
    if (workspaceId) {
      try {
        const encoder = new TextEncoder();
        const keyData = await crypto.subtle.digest('SHA-256', encoder.encode(`mfp-smtp-${workspaceId}`));
        
        const cryptoKey = await crypto.subtle.importKey(
          'raw', keyData, 'AES-GCM', false, ['decrypt']
        );
        
        const decrypted = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv }, cryptoKey, ciphertext
        );
        
        return new TextDecoder().decode(decrypted);
      } catch {
        // Key derivation mismatch — try fallback
      }
    }

    // Approach 2: SMTP_ENCRYPTION_KEY env var (hex-encoded)
    const encryptionKeyHex = Deno.env.get('SMTP_ENCRYPTION_KEY');
    if (encryptionKeyHex) {
      try {
        const keyBytes = Uint8Array.from(encryptionKeyHex.match(/.{2}/g)!.map(byte => parseInt(byte, 16)));
        
        const cryptoKey = await crypto.subtle.importKey(
          'raw', keyBytes, 'AES-GCM', false, ['decrypt']
        );
        
        const decrypted = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv }, cryptoKey, ciphertext
        );
        
        return new TextDecoder().decode(decrypted);
      } catch {
        // Key mismatch — fall through to plaintext
      }
    }

    console.error('SMTP password decryption failed with all approaches, treating as plaintext');
    return encryptedPass;
  } catch (err) {
    console.error('SMTP password decryption failed, treating as plaintext:', err);
    return encryptedPass;
  }
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Get the JWT from the request header
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      throw new Error('No authorization header');
    }
    
    const jwt = authHeader.replace('Bearer ', '');

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    // Verify user is valid by passing JWT directly
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser(jwt);

    if (userError || !user) {
      throw new Error('Unauthorized');
    }

    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!serviceRoleKey) throw new Error('Service configuration unavailable');
    const serviceClient = createClient(Deno.env.get('SUPABASE_URL') ?? '', serviceRoleKey);

    // Get request body
    const body = await req.json();
    const { workspaceId, to, subject, templateType, templateData } = body;

    if (!workspaceId || !to || !subject) {
      throw new Error('Missing required fields');
    }

    if (!['test', 'task_assigned', 'alert'].includes(templateType)
        || subject.length > 180
        || JSON.stringify(templateData || {}).length > 20000) {
      throw new Error('Invalid email request');
    }

    // [SECURITY] Validate email format for 'to' field
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(to)) {
      throw new Error('Invalid recipient email address');
    }

    const { data: membership } = await serviceClient
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();
    if (!membership) throw new Error('Forbidden');

    const normalizedRecipient = to.trim().toLowerCase();
    const callerEmail = (user.email || '').trim().toLowerCase();
    let recipientAllowed = normalizedRecipient === callerEmail;
    if (!recipientAllowed) {
      const { data: recipientProfile } = await serviceClient
        .from('profiles')
        .select('id')
        .ilike('email', normalizedRecipient)
        .maybeSingle();
      if (recipientProfile?.id) {
        const { data: recipientMembership } = await serviceClient
          .from('workspace_members')
          .select('id')
          .eq('workspace_id', workspaceId)
          .eq('user_id', recipientProfile.id)
          .eq('status', 'active')
          .maybeSingle();
        recipientAllowed = Boolean(recipientMembership);
      }
    }
    if (!recipientAllowed) throw new Error('Recipient is not an active workspace member');

    if (templateType === 'test'
        && (!['owner', 'admin'].includes(membership.role) || normalizedRecipient !== callerEmail)) {
      throw new Error('Forbidden');
    }

    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count } = await serviceClient
      .from('integration_request_log')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .eq('operation', 'send-email')
      .gte('created_at', since);
    if ((count || 0) >= 30) throw new Error('Too many email requests');

    await serviceClient.from('integration_request_log').insert({
      workspace_id: workspaceId,
      user_id: user.id,
      operation: 'send-email'
    });

    // Fetch SMTP Config from app_connection_settings
    const { data: connSettings, error: connError } = await serviceClient
      .from('app_connection_settings')
      .select('metadata')
      .eq('workspace_id', workspaceId)
      .single();

    if (connError || !connSettings) {
      throw new Error('Workspace app connection settings not found');
    }

    const smtpConfig = connSettings.metadata?.smtp;
    if (!smtpConfig || !smtpConfig.host) {
      throw new Error('SMTP configuration not found for this workspace. Please set it up in Settings -> Integrations.');
    }

    // [SECURITY] Decrypt SMTP password if it was encrypted
    const smtpPassword = await decryptSmtpPassword(smtpConfig.pass || '', workspaceId);

    // Render HTML Template — all templateData fields are HTML-escaped
    let htmlContent = '';
    
    // Base Styles
    const baseStyle = `
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #0f172a; line-height: 1.6; padding: 20px; }
      .container { max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06); border: 1px solid #e2e8f0; }
      .header { background-color: #4f46e5; padding: 24px; text-align: center; color: white; }
      .header h1 { margin: 0; font-size: 24px; font-weight: 700; }
      .content { padding: 32px; }
      .footer { background-color: #f1f5f9; padding: 16px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; }
      .btn { display: inline-block; padding: 12px 24px; background-color: #4f46e5; color: white; text-decoration: none; border-radius: 8px; font-weight: 600; margin-top: 16px; }
    `;

    if (templateType === 'test') {
      htmlContent = `
        <!DOCTYPE html>
        <html>
        <head><style>${baseStyle}</style></head>
        <body>
          <div class="container">
            <div class="header"><h1>SMTP Connection Successful!</h1></div>
            <div class="content">
              <h2>Hello from MediaFlow Pro! 👋</h2>
              <p>If you are reading this email, it means your Custom SMTP server configuration for Workspace <strong>${escapeHtml(templateData?.workspaceName)}</strong> is working perfectly.</p>
              <p>You will now start receiving system notifications to this email address.</p>
            </div>
            <div class="footer">&copy; ${new Date().getFullYear()} MediaFlow Pro. All rights reserved.</div>
          </div>
        </body>
        </html>
      `;
    } else if (templateType === 'task_assigned') {
       htmlContent = `
        <!DOCTYPE html>
        <html>
        <head><style>${baseStyle}</style></head>
        <body>
          <div class="container">
            <div class="header"><h1>New Task Assigned</h1></div>
            <div class="content">
              <h2>Hello!</h2>
              <p>You have been assigned a new task by <strong>${escapeHtml(templateData?.assignedBy)}</strong>.</p>
              <div style="background-color: #f8fafc; padding: 16px; border-radius: 8px; border-left: 4px solid #4f46e5; margin: 16px 0;">
                <h3 style="margin-top: 0; margin-bottom: 8px;">${escapeHtml(templateData?.taskTitle)}</h3>
                <p style="margin: 0; color: #64748b; font-size: 14px;">Due: ${escapeHtml(templateData?.dueDate)}</p>
              </div>
              <a href="${sanitizeUrl(templateData?.actionUrl)}" class="btn">View Task</a>
            </div>
            <div class="footer">This is an automated notification from MediaFlow Pro.</div>
          </div>
        </body>
        </html>
      `;
    } else {
      // Generic Alert
      htmlContent = `
        <!DOCTYPE html>
        <html>
        <head><style>${baseStyle}</style></head>
        <body>
          <div class="container">
            <div class="header" style="background-color: #0f172a;"><h1>System Notification</h1></div>
            <div class="content">
              <p>${escapeHtml(templateData?.message)}</p>
            </div>
            <div class="footer">&copy; ${new Date().getFullYear()} MediaFlow Pro.</div>
          </div>
        </body>
        </html>
      `;
    }

    // Connect to SMTP and send using Nodemailer
    const port = parseInt(smtpConfig.port, 10) || (smtpConfig.secure ? 465 : 587);
    const transporter = nodemailer.createTransport({
      host: smtpConfig.host,
      port: port,
      secure: smtpConfig.secure || port === 465,
      auth: {
        user: smtpConfig.user,
        pass: smtpPassword,  // [SECURITY] Use decrypted password
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 10000,
    });

    console.log('Connecting and sending email via Nodemailer:', smtpConfig.host, port);
    
    try {
      await transporter.sendMail({
        from: `"${escapeHtml(smtpConfig.fromName)}" <${smtpConfig.fromEmail}>`,
        to,
        subject,
        html: htmlContent,
      });
    } catch (err: any) {
      console.error('SMTP Error:', err);
      // [SECURITY] Generic SMTP error — do not leak SMTP internals
      throw new Error("Failed to send email. Please verify your SMTP configuration.");
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Email sent successfully' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    );
  } catch (error: any) {
    console.error('Error sending email:', error);
    // [SECURITY] Return appropriate error status (not 200) and generic message
    const safeMessage = (error.message === 'Missing required fields' || 
                         error.message === 'Invalid recipient email address' ||
                         error.message === 'SMTP configuration not found for this workspace. Please set it up in Settings -> Integrations.' ||
                         error.message === 'Failed to send email. Please verify your SMTP configuration.')
      ? error.message
      : 'An error occurred while processing the email request.';
    return new Response(
      JSON.stringify({ success: false, error: safeMessage }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
    );
  }
});
