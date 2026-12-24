-- Evde şu an başka bakıcı var mı: hızlı talep formunda sorulur, işveren kartına taşınır.
-- Sadece yeni sütun eklenir; mevcut kayıtlar boş (NULL = sorulmadı) kalır.

ALTER TABLE public.web_leads ADD COLUMN other_caregiver boolean;
ALTER TABLE public.employers ADD COLUMN other_caregiver boolean;

NOTIFY pgrst, 'reload schema';
