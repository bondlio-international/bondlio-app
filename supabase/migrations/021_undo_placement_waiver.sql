-- "Tahsilattan vazgeç" geri alınabilsin: vazgeçilen tutar ücrete geri eklenir, kilit kalkar.
-- Silinmiş ödenmemiş taksitler geri gelmez; kalan yeniden taksite bölünebilir ya da "Borcu kapat" ile kapatılabilir.
CREATE FUNCTION public.undo_placement_waiver(p_match_id bigint)
RETURNS numeric
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  placement public.matches%ROWTYPE;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF NOT public.can_see_money() THEN
      RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501';
    END IF;
  ELSIF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO STRICT placement FROM public.matches WHERE id = p_match_id FOR UPDATE;
  IF placement.fee_waived_amount IS NULL THEN
    RETURN 0;
  END IF;

  UPDATE public.matches
  SET bondlio_fee = coalesce(placement.bondlio_fee, 0) + placement.fee_waived_amount,
      fee_waived_amount = NULL
  WHERE id = p_match_id;
  RETURN placement.fee_waived_amount;
END;
$$;

REVOKE ALL ON FUNCTION public.undo_placement_waiver(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_placement_waiver(bigint) TO authenticated;

NOTIFY pgrst, 'reload schema';
