-- Aday formu: din bilgisi için açık rızanın verildiği an, medeni hal ve yüzme bilgisi
-- Sadece yeni sütun ekler; mevcut veriye dokunmaz. Boş = sorulmadı / kayıt yok.
-- (candidates tablosunda married ve can_swim zaten var)

ALTER TABLE public.web_applications
  ADD COLUMN religion_consent_at timestamptz,
  ADD COLUMN married boolean,
  ADD COLUMN can_swim boolean;
ALTER TABLE public.candidates ADD COLUMN religion_consent_at timestamptz;

NOTIFY pgrst, 'reload schema';
