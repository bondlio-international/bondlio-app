-- Hızlı formda "Bebeğim için" seçilince "Yeni Doğan Bakımı" görevi de seçilebilir.
-- Sadece izin verilen görev listesine 'newborn' eklenir; kayıtlara dokunulmaz.

ALTER TABLE public.web_leads DROP CONSTRAINT web_leads_main_tasks_check;
ALTER TABLE public.web_leads ADD CONSTRAINT web_leads_main_tasks_check
  CHECK (main_tasks <@ ARRAY['newborn', 'care', 'care_house', 'care_english', 'house_only', 'elderly_care', 'patient_care', 'elderly_care_house']::text[]);

NOTIFY pgrst, 'reload schema';
