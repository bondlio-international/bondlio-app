ALTER TABLE public.matches ADD COLUMN fee_waived_amount numeric;

CREATE FUNCTION public.waive_placement_balance(p_match_id bigint)
RETURNS numeric
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  placement public.matches%ROWTYPE;
  collected numeric;
  waived numeric;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF NOT public.can_see_money() THEN
      RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501';
    END IF;
  ELSIF session_user <> 'postgres' THEN
    RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO STRICT placement FROM public.matches WHERE id = p_match_id FOR UPDATE;
  IF placement.fee_waived_amount IS NOT NULL THEN
    RETURN placement.fee_waived_amount;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.installments i
    WHERE i.match_id = p_match_id AND i.paid IS TRUE
      AND i.currency IS DISTINCT FROM coalesce(placement.fee_currency, 'USD') AND i.fee_equiv IS NULL
  ) THEN
    RAISE EXCEPTION 'A paid instalment is missing its fee currency equivalent';
  END IF;

  SELECT coalesce(sum(coalesce(i.fee_equiv, CASE
    WHEN i.currency = coalesce(placement.fee_currency, 'USD') THEN i.amount ELSE 0 END)), 0)
  INTO collected
  FROM public.installments i
  WHERE i.match_id = p_match_id AND i.paid IS TRUE;

  waived := coalesce(placement.bondlio_fee, 0) - collected;
  IF waived <= 0 THEN
    RAISE EXCEPTION 'No outstanding placement balance';
  END IF;

  DELETE FROM public.installments WHERE match_id = p_match_id AND paid IS NOT TRUE;
  UPDATE public.matches SET bondlio_fee = collected, fee_waived_amount = waived WHERE id = p_match_id;
  RETURN waived;
END;
$$;

REVOKE ALL ON FUNCTION public.waive_placement_balance(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waive_placement_balance(bigint) TO authenticated;

CREATE FUNCTION public.protect_waived_installments()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  old_match bigint;
  new_match bigint;
  waived numeric;
BEGIN
  IF TG_OP <> 'INSERT' THEN old_match := OLD.match_id; END IF;
  IF TG_OP <> 'DELETE' THEN new_match := NEW.match_id; END IF;
  FOR waived IN
    SELECT m.fee_waived_amount FROM public.matches m
    WHERE m.id IN (old_match, new_match) ORDER BY m.id FOR UPDATE
  LOOP
    IF waived IS NOT NULL THEN
      RAISE EXCEPTION 'The placement balance was waived' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER protect_waived_installments
BEFORE INSERT OR DELETE OR UPDATE OF match_id, paid, amount, currency, fee_equiv ON public.installments
FOR EACH ROW EXECUTE FUNCTION public.protect_waived_installments();

CREATE FUNCTION public.protect_waived_placement_fee()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user = 'postgres' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.fee_waived_amount IS NULL THEN RETURN NEW; END IF;
  ELSIF NEW.fee_waived_amount IS NOT DISTINCT FROM OLD.fee_waived_amount
    AND (OLD.fee_waived_amount IS NULL OR
      (NEW.bondlio_fee IS NOT DISTINCT FROM OLD.bondlio_fee AND NEW.fee_currency IS NOT DISTINCT FROM OLD.fee_currency))
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'The placement balance was waived' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER protect_waived_placement_fee
BEFORE INSERT OR UPDATE OF bondlio_fee, fee_currency, fee_waived_amount ON public.matches
FOR EACH ROW EXECUTE FUNCTION public.protect_waived_placement_fee();

NOTIFY pgrst, 'reload schema';
