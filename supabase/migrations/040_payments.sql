-- Tahsilatlar: farklı dövizle tahsilat, tahsilat planı, borçlar (aracı komisyonu, maaş, aday / diğer).
-- Yalnızca ekler; mevcut satırlara dokunmaz.

-- 1) Yönetici kadro (maaş alanlar). Sadece admin görür.
CREATE TABLE public.staff_members (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name text NOT NULL CHECK (btrim(full_name) <> ''),
  monthly_salary numeric CHECK (monthly_salary >= 0),
  salary_currency text NOT NULL DEFAULT 'TRY',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2) Borçlar: maaş, adaya borç, müşteriye iade, diğer. Aracı komisyonu yerleşmeden hesaplanır, burada tutulmaz.
CREATE TABLE public.payables (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('salary', 'candidate', 'refund', 'other')),
  staff_id bigint REFERENCES public.staff_members(id),
  candidate_id bigint REFERENCES public.candidates(id) ON DELETE SET NULL,
  employer_id bigint REFERENCES public.employers(id) ON DELETE SET NULL,
  party text NOT NULL CHECK (btrim(party) <> ''),
  period date,
  amount numeric NOT NULL CHECK (amount > 0),
  currency text NOT NULL,
  due_date date,
  note text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'salary') = (staff_id IS NOT NULL AND period IS NOT NULL)),
  UNIQUE (staff_id, period)
);

-- 3) Ödemenin hangi borcu, ne kadar kapattığı
ALTER TABLE public.expenses
  ADD COLUMN payable_id bigint REFERENCES public.payables(id),
  ADD COLUMN match_id bigint REFERENCES public.matches(id) ON DELETE SET NULL,
  ADD COLUMN commission_side text CHECK (commission_side IN ('employer', 'candidate')),
  ADD COLUMN debt_amount numeric CHECK (debt_amount > 0),
  ADD COLUMN fx_rate numeric;
CREATE INDEX expenses_payable_idx ON public.expenses(payable_id) WHERE payable_id IS NOT NULL;
CREATE INDEX expenses_match_idx ON public.expenses(match_id) WHERE match_id IS NOT NULL;
ALTER TABLE public.installments ADD COLUMN fx_rate numeric;

-- 4) Yetkiler
ALTER TABLE public.staff_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payables ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_members, public.payables FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_members, public.payables TO authenticated;
CREATE POLICY "staff: admin" ON public.staff_members FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "payables read" ON public.payables FOR SELECT TO authenticated
  USING (public.can_see_money() AND (kind <> 'salary' OR public.is_admin()));
CREATE POLICY "payables insert" ON public.payables FOR INSERT TO authenticated
  WITH CHECK (public.can_see_money() AND (kind <> 'salary' OR public.is_admin()));
CREATE POLICY "payables update" ON public.payables FOR UPDATE TO authenticated
  USING (public.can_see_money() AND (kind <> 'salary' OR public.is_admin()))
  WITH CHECK (public.can_see_money() AND (kind <> 'salary' OR public.is_admin()));
CREATE POLICY "payables delete" ON public.payables FOR DELETE TO authenticated USING (public.is_admin());

-- 5) Tahsilat kaydet: ödeme, plandaki en eski vadeden başlayarak düşer. p_first: önce kapanacak taksit.
CREATE FUNCTION public.record_collection(
  p_match bigint, p_date date, p_account text, p_currency text, p_amount numeric,
  p_credit numeric, p_rate numeric, p_close boolean, p_note text, p_first bigint DEFAULT NULL
) RETURNS numeric LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE
  m public.matches%ROWTYPE; r record; v_cur text; v_left numeric; v_credit numeric; v_rest numeric; v_eq numeric; v_due date; v_hit boolean := false;
BEGIN
  IF NOT public.can_see_money() THEN RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501'; END IF;
  IF coalesce(p_amount, 0) <= 0 OR p_date IS NULL OR coalesce(btrim(p_account), '') = '' THEN RAISE EXCEPTION 'Amount, date and account are required'; END IF;
  SELECT * INTO STRICT m FROM public.matches WHERE id = p_match FOR UPDATE;
  v_cur := coalesce(m.fee_currency, 'USD');
  SELECT coalesce(m.bondlio_fee, 0) - coalesce(sum(coalesce(i.fee_equiv, CASE WHEN i.currency = v_cur THEN i.amount ELSE 0 END)), 0)
    INTO v_left FROM public.installments i WHERE i.match_id = p_match AND i.paid;
  IF v_left <= 0 THEN RAISE EXCEPTION 'no_balance'; END IF;
  v_credit := CASE WHEN p_close THEN v_left WHEN p_currency = v_cur THEN p_amount ELSE round(p_credit, 2) END;
  IF coalesce(v_credit, 0) <= 0 THEN RAISE EXCEPTION 'Rate is required'; END IF;
  IF v_credit > v_left + 0.05 THEN RAISE EXCEPTION 'over_balance'; END IF;
  v_credit := least(v_credit, v_left);

  v_rest := v_credit;
  FOR r IN SELECT * FROM public.installments i WHERE i.match_id = p_match AND i.paid IS NOT TRUE
    ORDER BY (i.id = p_first) DESC NULLS LAST, i.due_date NULLS LAST, i.id FOR UPDATE
  LOOP
    EXIT WHEN v_rest <= 0.004 AND NOT p_close;
    IF NOT v_hit THEN v_due := r.due_date; v_hit := true; END IF;
    v_eq := coalesce(r.fee_equiv, CASE WHEN r.currency = v_cur THEN r.amount ELSE 0 END);
    IF p_close OR v_eq <= v_rest + 0.004 THEN
      DELETE FROM public.installments WHERE id = r.id;
      v_rest := greatest(0, v_rest - v_eq);
    ELSE
      UPDATE public.installments SET amount = v_eq - v_rest, currency = v_cur, fee_equiv = v_eq - v_rest WHERE id = r.id;
      v_rest := 0;
    END IF;
  END LOOP;

  INSERT INTO public.installments (match_id, seq, amount, currency, fee_equiv, fx_rate, due_date, paid, paid_date, account, note)
  VALUES (p_match, 1, p_amount, p_currency, v_credit, CASE WHEN p_currency <> v_cur THEN p_rate END, coalesce(v_due, p_date), true, p_date, p_account, nullif(btrim(p_note), ''));
  UPDATE public.installments i SET seq = o.n FROM (
    SELECT id, row_number() OVER (ORDER BY paid DESC, coalesce(paid_date, due_date) NULLS LAST, id) n FROM public.installments WHERE match_id = p_match
  ) o WHERE o.id = i.id AND i.seq IS DISTINCT FROM o.n;
  RETURN v_left - v_credit;
END $$;

-- 6) Tahsilat planı: ödenmemiş taksitlerin yerine yenileri. p_rows: [{"due":"2027-01-15","amount":500}]
CREATE FUNCTION public.set_collection_plan(p_match bigint, p_rows jsonb) RETURNS void
LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE m public.matches%ROWTYPE; v_cur text; v_left numeric; v_sum numeric; v_n int;
BEGIN
  IF NOT public.can_see_money() THEN RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501'; END IF;
  SELECT * INTO STRICT m FROM public.matches WHERE id = p_match FOR UPDATE;
  v_cur := coalesce(m.fee_currency, 'USD');
  SELECT coalesce(m.bondlio_fee, 0) - coalesce(sum(coalesce(i.fee_equiv, CASE WHEN i.currency = v_cur THEN i.amount ELSE 0 END)), 0), count(*)
    INTO v_left, v_n FROM public.installments i WHERE i.match_id = p_match AND i.paid;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) x WHERE coalesce((x->>'amount')::numeric, 0) <= 0 OR (x->>'due') IS NULL) THEN
    RAISE EXCEPTION 'Each row needs a date and an amount';
  END IF;
  SELECT coalesce(sum((x->>'amount')::numeric), 0) INTO v_sum FROM jsonb_array_elements(p_rows) x;
  IF v_sum > v_left + 0.05 THEN RAISE EXCEPTION 'over_balance'; END IF;
  DELETE FROM public.installments WHERE match_id = p_match AND paid IS NOT TRUE;
  INSERT INTO public.installments (match_id, seq, amount, currency, fee_equiv, due_date)
  SELECT p_match, v_n + row_number() OVER (ORDER BY (x->>'due')::date), (x->>'amount')::numeric, v_cur, (x->>'amount')::numeric, (x->>'due')::date
  FROM jsonb_array_elements(p_rows) x;
END $$;

-- 7) Aracı komisyonunun kalanı
CREATE FUNCTION public.commission_left(p_match bigint, p_side text) RETURNS numeric
LANGUAGE sql STABLE SET search_path TO '' AS $$
  SELECT round(coalesce(m.bondlio_fee, 0) * coalesce(CASE p_side WHEN 'employer' THEN m.employer_agent_rate ELSE m.candidate_agent_rate END, 0) / 100, 2)
    - coalesce((SELECT sum(e.debt_amount) FROM public.expenses e WHERE e.match_id = m.id AND e.commission_side = p_side), 0)
  FROM public.matches m WHERE m.id = p_match
$$;

-- 8) Borç öde: gider yazar (kasadan düşer), borcu kapatır. Komisyon için p_match + p_side, diğerleri için p_payable.
CREATE FUNCTION public.pay_debt(
  p_payable bigint, p_match bigint, p_side text, p_date date, p_account text, p_currency text, p_amount numeric,
  p_credit numeric, p_rate numeric, p_close boolean, p_category text, p_note text
) RETURNS numeric LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE
  m public.matches%ROWTYPE; d public.payables%ROWTYPE; v_cur text; v_left numeric; v_credit numeric; v_desc text; v_cat text; v_agent bigint; v_note text := nullif(btrim(p_note), '');
BEGIN
  IF NOT public.can_see_money() THEN RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501'; END IF;
  IF coalesce(p_amount, 0) <= 0 OR p_date IS NULL OR coalesce(btrim(p_account), '') = '' THEN RAISE EXCEPTION 'Amount, date and account are required'; END IF;
  IF (p_payable IS NULL) = (p_match IS NULL) THEN RAISE EXCEPTION 'Choose one debt'; END IF;

  IF p_match IS NOT NULL THEN
    IF p_side IS NULL OR p_side NOT IN ('employer', 'candidate') THEN RAISE EXCEPTION 'Side is required'; END IF;
    SELECT * INTO STRICT m FROM public.matches WHERE id = p_match FOR UPDATE;
    v_agent := CASE p_side WHEN 'employer' THEN m.employer_agent_id ELSE m.candidate_agent_id END;
    IF v_agent IS NULL OR m.fee_waived_amount IS NOT NULL OR (CASE p_side WHEN 'employer' THEN m.employer_agent_paid ELSE m.candidate_agent_paid END) THEN
      RAISE EXCEPTION 'no_balance';
    END IF;
    v_cur := coalesce(m.fee_currency, 'USD');
    v_left := public.commission_left(p_match, p_side);
    v_cat := 'Aracı Komisyonu';
    SELECT concat_ws(' · ', 'Komisyon', a.full_name, c.full_name, 'yerleşme #' || m.id || CASE p_side WHEN 'employer' THEN ' (işveren aracısı)' ELSE ' (aday aracısı)' END)
      INTO v_desc FROM public.agents a LEFT JOIN public.candidates c ON c.id = m.candidate_id WHERE a.id = v_agent;
  ELSE
    SELECT * INTO d FROM public.payables WHERE id = p_payable FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501'; END IF;
    v_cur := d.currency;
    SELECT d.amount - coalesce(sum(e.debt_amount), 0) INTO v_left FROM public.expenses e WHERE e.payable_id = p_payable;
    IF d.kind = 'salary' THEN   -- giderleri gören personel ismi görmesin
      v_cat := 'Personel Maaşı'; v_desc := 'Personel ödemesi'; v_note := NULL;
    ELSE
      v_cat := coalesce(nullif(p_category, ''), 'Genel Giderler');
      v_desc := CASE d.kind WHEN 'candidate' THEN 'Aday ödemesi · ' WHEN 'refund' THEN 'Müşteriye iade · ' ELSE 'Borç ödemesi · ' END || d.party;
    END IF;
  END IF;

  IF coalesce(v_left, 0) <= 0 THEN RAISE EXCEPTION 'no_balance'; END IF;
  v_credit := CASE WHEN p_close THEN v_left WHEN p_currency = v_cur THEN p_amount ELSE round(p_credit, 2) END;
  IF coalesce(v_credit, 0) <= 0 THEN RAISE EXCEPTION 'Rate is required'; END IF;
  IF v_credit > v_left + 0.05 THEN RAISE EXCEPTION 'over_balance'; END IF;
  v_credit := least(v_credit, v_left);

  INSERT INTO public.expenses (description, category, agent_id, amount, currency, expense_date, account, notes, payable_id, match_id, commission_side, debt_amount, fx_rate)
  VALUES (v_desc, v_cat, v_agent, p_amount, p_currency, p_date, p_account, v_note, p_payable, p_match, p_side, v_credit, CASE WHEN p_currency <> v_cur THEN p_rate END);
  RETURN v_left - v_credit;
END $$;

-- 9) Borca bağlı gider değişirse / silinirse borç ve "ödendi" işareti birlikte güncellenir
CREATE FUNCTION public.expense_debt_scale() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  IF OLD.debt_amount IS NOT NULL AND NEW.debt_amount IS NOT DISTINCT FROM OLD.debt_amount THEN
    IF NEW.currency IS DISTINCT FROM OLD.currency THEN
      RAISE EXCEPTION 'Bu gider bir borca bağlı; para birimini değiştirmek için silip yeniden girin.';
    ELSIF NEW.amount IS DISTINCT FROM OLD.amount AND OLD.amount > 0 THEN
      NEW.debt_amount := round(OLD.debt_amount * NEW.amount / OLD.amount, 2);
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER expense_debt_scale BEFORE UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.expense_debt_scale();

CREATE FUNCTION public.expense_sync_commission() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_match bigint; v_side text; v_paid boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN v_match := OLD.match_id; v_side := OLD.commission_side;
  ELSE v_match := NEW.match_id; v_side := NEW.commission_side; END IF;
  IF v_match IS NULL OR v_side IS NULL THEN RETURN NULL; END IF;
  v_paid := public.commission_left(v_match, v_side) <= 0.05;
  IF v_side = 'employer' THEN
    UPDATE public.matches SET employer_agent_paid = v_paid WHERE id = v_match AND employer_agent_paid IS DISTINCT FROM v_paid;
  ELSE
    UPDATE public.matches SET candidate_agent_paid = v_paid WHERE id = v_match AND candidate_agent_paid IS DISTINCT FROM v_paid;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER expense_sync_commission AFTER INSERT OR UPDATE OR DELETE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.expense_sync_commission();

REVOKE ALL ON FUNCTION public.record_collection, public.set_collection_plan, public.commission_left, public.pay_debt, public.expense_debt_scale, public.expense_sync_commission FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.expense_debt_scale, public.expense_sync_commission FROM authenticated;
GRANT EXECUTE ON FUNCTION public.record_collection, public.set_collection_plan, public.commission_left, public.pay_debt TO authenticated;

INSERT INTO public.staff_members (full_name) VALUES ('Oğuz Yılmaz'), ('Adem Tosun'), ('Tolga İnce');
