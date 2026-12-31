-- Adaylara sarı kart: işverenlerdekiyle aynı işaret (020)
ALTER TABLE public.candidates
  ADD COLUMN IF NOT EXISTS yellow_card boolean NOT NULL DEFAULT false;

NOTIFY pgrst, 'reload schema';
