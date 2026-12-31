-- Aracı girişinin sınırları:
-- * Aday ve işvereni görür, ekler, düzenler; silemez (silme zaten yalnız admin).
-- * Yerleşme ve komisyon bilgisini yalnız görür.
-- * Aracısız kayıtta (web başvurusu) "getiren aracı" olarak kendini seçebilir;
--   başka aracının kaydını alamaz, başkası adına seçim yapamaz. Komisyon bu alandan doğar.

DROP POLICY "insert: signed in" ON public.matches;
DROP POLICY "update: signed in" ON public.matches;
CREATE POLICY "insert: money" ON public.matches FOR INSERT TO authenticated WITH CHECK (public.can_see_money());
CREATE POLICY "update: money" ON public.matches FOR UPDATE TO authenticated USING (public.can_see_money()) WITH CHECK (public.can_see_money());

-- Aracı kayıtlarında komisyon oranı durur
DROP POLICY "insert: signed in" ON public.agents;
DROP POLICY "update: signed in" ON public.agents;
CREATE POLICY "insert: money" ON public.agents FOR INSERT TO authenticated WITH CHECK (public.can_see_money());
CREATE POLICY "update: money" ON public.agents FOR UPDATE TO authenticated USING (public.can_see_money()) WITH CHECK (public.can_see_money());

CREATE FUNCTION public.guard_referring_agent() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF public.get_my_role()::text IS DISTINCT FROM 'agent' THEN RETURN NEW; END IF;
  IF (TG_OP = 'INSERT' AND NEW.agent_id IS NOT NULL AND NEW.agent_id IS DISTINCT FROM public.my_agent_id())
     OR (TG_OP = 'UPDATE' AND NEW.agent_id IS DISTINCT FROM OLD.agent_id
         AND (OLD.agent_id IS NOT NULL OR NEW.agent_id IS DISTINCT FROM public.my_agent_id())) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'referring_agent_locked';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_referring_agent FROM PUBLIC, anon, authenticated;

CREATE TRIGGER guard_referring_agent BEFORE INSERT OR UPDATE OF agent_id ON public.candidates
FOR EACH ROW EXECUTE FUNCTION public.guard_referring_agent();
CREATE TRIGGER guard_referring_agent BEFORE INSERT OR UPDATE OF agent_id ON public.employers
FOR EACH ROW EXECUTE FUNCTION public.guard_referring_agent();
