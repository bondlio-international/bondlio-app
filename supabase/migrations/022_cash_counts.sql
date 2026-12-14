-- Kasa sayımı: bir kasada her banknottan kaç adet olduğu, para birimi bazında, tarihli geçmiş olarak.
-- Her sayım o anki sistem bakiyesini de saklar; fark sonradan da görünür.
-- Hesaplar lookups'ta (type = 'accounts') ada göre tutulduğu için hesap adı yazılır.

CREATE TABLE public.cash_counts (
  id             bigserial PRIMARY KEY,
  account        text NOT NULL,
  currency       text NOT NULL,
  counted_on     date NOT NULL,
  total          numeric(14,2) NOT NULL DEFAULT 0,   -- satırların toplamı
  system_balance numeric(14,2),                      -- sayım anında sistemdeki bakiye
  notes          text,
  created_by     uuid DEFAULT auth.uid() REFERENCES public.profiles(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.cash_count_lines (
  count_id     bigint NOT NULL REFERENCES public.cash_counts(id) ON DELETE CASCADE,
  denomination numeric(10,2) NOT NULL CHECK (denomination > 0),
  pieces       int NOT NULL CHECK (pieces >= 0),
  PRIMARY KEY (count_id, denomination)
);

CREATE INDEX cash_counts_account_idx ON public.cash_counts (account, counted_on DESC);

ALTER TABLE public.cash_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_count_lines ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cash_counts read: money" ON public.cash_counts FOR SELECT TO authenticated USING (public.can_see_money());
CREATE POLICY "cash_counts insert: money" ON public.cash_counts FOR INSERT TO authenticated WITH CHECK (public.can_see_money());
CREATE POLICY "cash_counts delete: admin" ON public.cash_counts FOR DELETE TO authenticated USING (public.is_admin());
CREATE POLICY "cash_count_lines read: money" ON public.cash_count_lines FOR SELECT TO authenticated USING (public.can_see_money());
CREATE POLICY "cash_count_lines insert: money" ON public.cash_count_lines FOR INSERT TO authenticated WITH CHECK (public.can_see_money());
CREATE POLICY "cash_count_lines delete: admin" ON public.cash_count_lines FOR DELETE TO authenticated USING (public.is_admin());

-- Bir sayımı tek seferde kaydeder. p_lines = [{"denomination": 200, "pieces": 31}, ...]
CREATE FUNCTION public.save_cash_count(p_account text, p_currency text, p_date date, p_lines jsonb, p_system numeric, p_notes text DEFAULT NULL)
RETURNS bigint
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE v_id bigint; v_total numeric;
BEGIN
  SELECT coalesce(sum((l->>'denomination')::numeric * (l->>'pieces')::int), 0) INTO v_total
  FROM jsonb_array_elements(p_lines) l WHERE coalesce((l->>'pieces')::int, 0) > 0;
  INSERT INTO public.cash_counts (account, currency, counted_on, total, system_balance, notes)
  VALUES (p_account, p_currency, p_date, v_total, p_system, nullif(btrim(p_notes), ''))
  RETURNING id INTO v_id;
  INSERT INTO public.cash_count_lines (count_id, denomination, pieces)
  SELECT v_id, (l->>'denomination')::numeric, (l->>'pieces')::int
  FROM jsonb_array_elements(p_lines) l WHERE coalesce((l->>'pieces')::int, 0) > 0;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_cash_count(text, text, date, jsonb, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_cash_count(text, text, date, jsonb, numeric, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
