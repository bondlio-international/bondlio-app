-- 1) Ayrılma nedeni: karşılıklı anlaşma
INSERT INTO public.lookups (type, name, name_en, color, sort_order)
SELECT 'match_status', 'Ayrıldı - Karşılıklı Anlaşma', 'Ended - Mutual Agreement', '#A78BFA', 5
WHERE NOT EXISTS (SELECT 1 FROM public.lookups WHERE type = 'match_status' AND name = 'Ayrıldı - Karşılıklı Anlaşma');

-- 2) Çalışan değişince tahsil edilmemiş ücret, taksitleriyle yeni yerleşmeye geçer.
--    Para alınmış, komisyon ödenmiş ya da kalanından vazgeçilmişse hiçbir şey değişmez (false döner).
--    SECURITY INVOKER: satır yetkileri aynen geçerli (yalnız para görenler).
CREATE OR REPLACE FUNCTION public.move_open_fee(p_from bigint, p_to bigint)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  f public.matches%ROWTYPE;
  t public.matches%ROWTYPE;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.can_see_money() THEN
    RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.matches WHERE id IN (p_from, p_to) ORDER BY id FOR UPDATE;
  SELECT * INTO STRICT f FROM public.matches WHERE id = p_from;
  SELECT * INTO STRICT t FROM public.matches WHERE id = p_to;
  IF f.id = t.id OR f.request_id IS NULL OR f.request_id IS DISTINCT FROM t.request_id THEN
    RAISE EXCEPTION 'Placements belong to different orders';
  END IF;
  IF coalesce(f.bondlio_fee, 0) <= 0 OR f.fee_waived_amount IS NOT NULL
    OR coalesce(t.bondlio_fee, 0) > 0 OR t.fee_waived_amount IS NOT NULL
    OR coalesce(f.employer_agent_paid, false) OR coalesce(f.candidate_agent_paid, false)
    OR EXISTS (SELECT 1 FROM public.installments WHERE match_id = p_from AND paid IS TRUE)
    OR EXISTS (SELECT 1 FROM public.expenses WHERE match_id = p_from)
  THEN
    RETURN false;
  END IF;
  UPDATE public.matches SET
    bondlio_fee = f.bondlio_fee, fee_currency = f.fee_currency, invoice_type = f.invoice_type,
    employer_agent_id = f.employer_agent_id, employer_agent_rate = f.employer_agent_rate,
    candidate_agent_rate = CASE WHEN t.candidate_agent_id IS NOT NULL THEN coalesce(t.candidate_agent_rate, f.candidate_agent_rate) END
  WHERE id = p_to;
  UPDATE public.installments SET match_id = p_to WHERE match_id = p_from;
  UPDATE public.matches SET bondlio_fee = NULL WHERE id = p_from;
  RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.move_open_fee(bigint, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.move_open_fee(bigint, bigint) TO authenticated;

NOTIFY pgrst, 'reload schema';
