-- Due time and repeat rule for tasks (date picker clock / repeat buttons).
-- Additive and nullable: existing rows and old clients are unaffected.
ALTER TABLE public.content_tasks ADD COLUMN IF NOT EXISTS due_time time;
ALTER TABLE public.content_tasks ADD COLUMN IF NOT EXISTS recurrence text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'content_tasks_recurrence_chk'
  ) THEN
    ALTER TABLE public.content_tasks
      ADD CONSTRAINT content_tasks_recurrence_chk
      CHECK (recurrence IS NULL OR recurrence IN ('daily', 'weekly', 'biweekly', 'monthly', 'yearly'));
  END IF;
END $$;
