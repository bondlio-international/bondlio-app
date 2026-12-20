-- Hızlı talep formu: işverenin aylık maksimum bütçesi ve para birimi.
-- Sadece yeni sütun eklenir; mevcut kayıtlar boş (NULL) kalır.

ALTER TABLE public.web_leads
  ADD COLUMN max_budget numeric CHECK (max_budget > 0 AND max_budget < 10000000),
  ADD COLUMN budget_currency text CHECK (budget_currency IN ('USD', 'TRY', 'EUR'));

NOTIFY pgrst, 'reload schema';
