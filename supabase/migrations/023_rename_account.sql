-- Hesabı yeniden adlandırma: hesaplar ada göre bağlandığı için ad, kullanıldığı her yerde
-- (taksitler, giderler, transferler, kasa sayımları) tek seferde değişir. Sadece admin.
CREATE FUNCTION public.rename_account(p_id bigint, p_new text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old text;
  v_new text := btrim(p_new);
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501';
  END IF;
  IF v_new IS NULL OR v_new = '' THEN
    RAISE EXCEPTION 'Account name is required';
  END IF;
  SELECT name INTO STRICT v_old FROM public.lookups WHERE id = p_id AND type = 'accounts' FOR UPDATE;
  IF v_old = v_new THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.lookups WHERE type = 'accounts' AND name = v_new) THEN
    RAISE EXCEPTION 'An account with this name already exists';
  END IF;

  UPDATE public.lookups SET name = v_new WHERE id = p_id;
  UPDATE public.installments SET account = v_new WHERE account = v_old;
  UPDATE public.expenses SET account = v_new WHERE account = v_old;
  UPDATE public.account_transfers SET from_account = v_new WHERE from_account = v_old;
  UPDATE public.account_transfers SET to_account = v_new WHERE to_account = v_old;
  UPDATE public.cash_counts SET account = v_new WHERE account = v_old;
END;
$$;

REVOKE ALL ON FUNCTION public.rename_account(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rename_account(bigint, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
