-- İş başvuru formuna deneyim ve referans soruları.
-- Sadece yeni, boş bırakılabilir sütunlar ekler; mevcut kayıtlara ve güvenlik ayarlarına dokunmaz.

ALTER TABLE public.web_applications
  ADD COLUMN employer_count text CHECK (employer_count IN ('0', '1', '2', '3', '4+')),
  ADD COLUMN work_countries text[] NOT NULL DEFAULT '{}',
  ADD COLUMN age_groups text[] NOT NULL DEFAULT '{}'
    CHECK (age_groups <@ ARRAY['newborn', 'toddler', 'child', 'teen', 'adult', 'elderly', 'patient']::text[]),
  ADD COLUMN has_reference boolean,
  ADD COLUMN reference_name text CHECK (length(reference_name) <= 80),
  ADD COLUMN reference_contact text CHECK (length(reference_contact) <= 80);

NOTIFY pgrst, 'reload schema';
