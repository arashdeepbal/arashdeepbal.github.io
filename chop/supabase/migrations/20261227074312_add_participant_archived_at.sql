ALTER TABLE public.participants
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
