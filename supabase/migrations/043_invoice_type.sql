-- Yerleşmenin fatura türü: faturalı %20, tevkifatlı %14 ya da faturasız. Boş = henüz seçilmedi.
-- Ücret (bondlio_fee) müşterinin ödediği toplam olarak kalır; hiçbir tutar değişmez.
ALTER TABLE public.matches ADD COLUMN invoice_type text
  CHECK (invoice_type IN ('faturali', 'tevkifatli', 'faturasiz'));
