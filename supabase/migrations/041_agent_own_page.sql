-- Aracı girişi: yalnız kendi hakedişini ve kendisine yapılan ödemeleri okur.
-- Tabloların izinleri değişmez; gider ve tahsilat tabloları aracıya kapalı kalır.
-- Banka hesabı ve iç notlar bu işlevlerden dönmez.

CREATE FUNCTION public.my_agent_id() RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT agent_id FROM public.profiles
  WHERE id = auth.uid() AND user_role::text = 'agent' AND coalesce(active, true)
$$;

-- Kendisine yapılan ödemeler
CREATE FUNCTION public.my_agent_payments()
RETURNS TABLE (id bigint, amount numeric, currency text, expense_date date, description text, category text, match_id bigint, commission_side text, debt_amount numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT e.id::bigint, e.amount::numeric, e.currency::text, e.expense_date::date, e.description::text, e.category::text, e.match_id::bigint, e.commission_side::text, e.debt_amount::numeric
  FROM public.expenses e WHERE e.agent_id = public.my_agent_id()
  ORDER BY e.expense_date DESC
$$;

-- Kendi yerleşmelerinde müşterinin ödedikleri (hakediş doğdu mu diye)
CREATE FUNCTION public.my_client_payments()
RETURNS TABLE (match_id bigint, amount numeric, currency text, fee_equiv numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT i.match_id::bigint, i.amount::numeric, i.currency::text, i.fee_equiv::numeric
  FROM public.installments i JOIN public.matches m ON m.id = i.match_id
  WHERE i.paid AND public.my_agent_id() IN (m.employer_agent_id, m.candidate_agent_id)
$$;

REVOKE ALL ON FUNCTION public.my_agent_id, public.my_agent_payments, public.my_client_payments FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_agent_id, public.my_agent_payments, public.my_client_payments TO authenticated;
