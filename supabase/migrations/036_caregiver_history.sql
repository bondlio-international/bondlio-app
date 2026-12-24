-- İşverenin bakıcı geçmişi: hızlı talep formunda sorulur, işveren kartına taşınır.
-- 'never' = daha önce bakıcısı olmadı; diğerleri = olduysa kaç bakıcı değiştirdi ('0' = hiç değiştirmedi).
-- Sadece yeni sütun eklenir; mevcut kayıtlar boş (NULL = sorulmadı) kalır.

ALTER TABLE public.web_leads ADD COLUMN caregiver_history text
  CHECK (caregiver_history IN ('never', '0', '1', '2', '3', '4', '5+'));

ALTER TABLE public.employers ADD COLUMN caregiver_history text
  CHECK (caregiver_history IN ('never', '0', '1', '2', '3', '4', '5+'));

NOTIFY pgrst, 'reload schema';
