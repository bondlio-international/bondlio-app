ALTER TABLE public.employers
  ADD COLUMN IF NOT EXISTS yellow_card boolean NOT NULL DEFAULT false;

NOTIFY pgrst, 'reload schema';
