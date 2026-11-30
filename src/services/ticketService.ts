import { supabase, isSupabaseConfigured } from '../lib/supabase';

/**
 * [SECURITY] Sync tickets to central server via Supabase Edge Function.
 * The webhook secret is now kept server-side in the Edge Function environment.
 * This replaces the old direct fetch which leaked VITE_CENTRAL_WEBHOOK_SECRET to the client bundle.
 */
const syncToCentral = async (action: 'create' | 'update_status', ticket: any) => {
  try {
    if (!isSupabaseConfigured || !supabase) {
      console.warn('Supabase not configured — skipping ticket sync to central server.');
      return;
    }

    // [SECURITY] Proxy through Edge Function instead of calling central server directly
    const { data, error } = await supabase.functions.invoke('sync-ticket', {
      body: { action, ticket: { id: ticket.id } }
    });
    if (error || !data?.success) throw error || new Error(data?.error || 'Ticket sync failed');
  } catch (err) {
    console.error("Failed to sync ticket to central server:", err);
  }
};

export interface SupportTicket {
  id: string;
  ticket_number: string;
  user_id?: string;
  workspace_id?: string;
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  created_at: string;
}

import { generateSecureNumericId } from '../lib/cryptoUtils';

/**
 * [SECURITY] Sanitize a search query string to prevent PostgREST filter injection.
 * Strips characters that have special meaning in PostgREST filter syntax.
 */
function sanitizeSearchQuery(query: string): string {
  // Remove PostgREST special characters: . , ( ) and control characters
  // Allow only alphanumeric, spaces, hyphens, and underscores
  return query
    .replace(/[.,()\\;:!@#$^&*=+\[\]{}|<>?/~`'"]/g, '')
    .trim()
    .slice(0, 100); // [SECURITY] Cap length to prevent oversized filter strings
}

export const ticketService = {
  /**
   * Submit a new support ticket
   */
  async createTicket(ticket: Omit<SupportTicket, 'id' | 'ticket_number' | 'status' | 'created_at'>): Promise<string> {
    if (!isSupabaseConfigured || !supabase) throw new Error('Database not connected');
    
    // Generate secure ticket number: TKT-123456
    const ticketNumber = `TKT-${generateSecureNumericId(6)}`;

    const { data, error } = await supabase
      .from('support_tickets')
      .insert([{
        ...ticket,
        ticket_number: ticketNumber,
        status: 'open'
      }])
      .select('ticket_number, id')
      .single();

    if (error) throw error;
    
    // Sync to central server asynchronously via Edge Function
    syncToCentral('create', { ...ticket, ticket_number: ticketNumber, status: 'open', id: data.id });
    
    return data.ticket_number;
  },

  /**
   * Get all tickets (For Super Admin)
   */
  async getAllTickets(searchQuery?: string): Promise<SupportTicket[]> {
    if (!isSupabaseConfigured || !supabase) return [];
    
    let query = supabase
      .from('support_tickets')
      .select('*')
      .order('created_at', { ascending: false });

    if (searchQuery) {
      // [SECURITY] Sanitize search query to prevent PostgREST filter injection
      const sanitized = sanitizeSearchQuery(searchQuery);
      if (sanitized.length > 0) {
        query = query.or(`ticket_number.ilike.%${sanitized}%,name.ilike.%${sanitized}%,subject.ilike.%${sanitized}%`);
      }
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  /**
   * Get tickets for specific user
   */
  async getMyTickets(userId: string): Promise<SupportTicket[]> {
    if (!isSupabaseConfigured || !supabase) return [];
    
    const { data, error } = await supabase
      .from('support_tickets')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data || [];
  },

  /**
   * Update ticket status (For Super Admin)
   */
  async updateTicketStatus(id: string, status: SupportTicket['status']): Promise<void> {
    if (!isSupabaseConfigured || !supabase) throw new Error('Database not connected');
    
    const { error } = await supabase
      .from('support_tickets')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw error;

    // Sync update to central server asynchronously via Edge Function
    syncToCentral('update_status', { id, status });
  }
};
