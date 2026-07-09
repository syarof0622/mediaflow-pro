-- Create support_tickets table
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number text NOT NULL UNIQUE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL,
  category text,
  subject text NOT NULL,
  message text NOT NULL,
  status text DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS support_tickets_ticket_number_idx ON public.support_tickets (ticket_number);
CREATE INDEX IF NOT EXISTS support_tickets_status_idx ON public.support_tickets (status);

-- RLS
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

-- 1. Anyone authenticated can insert a ticket
DROP POLICY IF EXISTS "Authenticated users can insert tickets" ON public.support_tickets;
CREATE POLICY "Authenticated users can insert tickets"
  ON public.support_tickets
  FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

-- 2. Users can read their own tickets
DROP POLICY IF EXISTS "Users can read their own tickets" ON public.support_tickets;
CREATE POLICY "Users can read their own tickets"
  ON public.support_tickets
  FOR SELECT
  USING (user_id = auth.uid());

-- 3. Super Admins can read, update, delete ALL tickets
DROP POLICY IF EXISTS "Super admins can manage all tickets" ON public.support_tickets;
CREATE POLICY "Super admins can manage all tickets"
  ON public.support_tickets
  FOR ALL
  USING (public.is_super_admin());
