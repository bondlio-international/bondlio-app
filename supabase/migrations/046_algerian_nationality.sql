-- "Cezayirli" uyruk tercihi: ülke listesinde Cezayir vardı, uyruk listesinde yoktu.
INSERT INTO public.lookups (type, name, name_en, active, sort_order)
SELECT 'nationalities', 'Cezayirli', 'Algerian', true, 11
WHERE NOT EXISTS (SELECT 1 FROM public.lookups WHERE type = 'nationalities' AND name = 'Cezayirli');
