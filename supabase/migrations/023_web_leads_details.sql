-- Web talep formuna detaylar: ilçe, müşteri notu, asıl görevler (çoklu) ve ek işler,
-- bakıcı tercihleri (uyruk, dil), kırmızı çizgiler (sigara, alkol, dövme, diğer),
-- özel oda, temizlikte konut tipi ve oda sayısı.
-- Sadece yeni sütun ekler; mevcut kayıtlara dokunmaz.

ALTER TABLE public.web_leads
  ADD COLUMN district text CHECK (length(district) <= 60),
  ADD COLUMN message text CHECK (length(message) <= 600),
  ADD COLUMN main_tasks text[] CHECK (main_tasks <@ ARRAY['care', 'care_house', 'care_english', 'house_only', 'elderly_care', 'patient_care', 'elderly_care_house']::text[]),
  ADD COLUMN extra_services text[],
  ADD COLUMN private_room boolean,
  ADD COLUMN no_smoking boolean,
  ADD COLUMN no_alcohol boolean,
  ADD COLUMN no_tattoo boolean,
  ADD COLUMN red_lines_other text CHECK (length(red_lines_other) <= 200),
  ADD COLUMN nationality_pref text[],
  ADD COLUMN language_pref text[],
  ADD COLUMN home_type text CHECK (home_type IN ('Apartman', 'Villa', 'Ofis')),
  ADD COLUMN home_rooms text CHECK (home_rooms IN ('1+1', '2+1', '3+1', '4+1', '5+1', '6+1 ve üzeri'));

NOTIFY pgrst, 'reload schema';
