-- Apply after the application uses origin_country for candidate reads and writes.
CREATE TEMP TABLE candidate_origin_backfill (
  nationality text PRIMARY KEY,
  country text NOT NULL
) ON COMMIT DROP;

INSERT INTO candidate_origin_backfill VALUES
  ('Bangladeşli', 'Bangladeş'), ('Diğer', 'Diğer'), ('Endonezyalı', 'Endonezya'),
  ('Filipinli', 'Filipinler'), ('Katarlı', 'Katar'), ('Kenyalı', 'Kenya'),
  ('Kırgız', 'Kırgızistan'), ('Kuveytli', 'Kuveyt'), ('Malezyalı', 'Malezya'),
  ('Nepalli', 'Nepal'), ('Nijeryalı', 'Nijerya'), ('Özbek', 'Özbekistan'),
  ('Rus', 'Rusya'), ('Türk', 'Türkiye'), ('Türkmen', 'Türkmenistan'),
  ('Ugandalı', 'Uganda');

UPDATE public.candidates AS candidate
SET origin_country = mapping.country
FROM candidate_origin_backfill AS mapping
WHERE candidate.nationality = mapping.nationality
  AND nullif(btrim(candidate.origin_country), '') IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.candidates AS candidate
    LEFT JOIN candidate_origin_backfill AS mapping ON mapping.nationality = candidate.nationality
    WHERE nullif(btrim(candidate.nationality), '') IS NOT NULL
      AND candidate.nationality <> 'Diğer'
      AND (mapping.country IS NULL OR candidate.origin_country IS DISTINCT FROM mapping.country)
  ) THEN
    RAISE EXCEPTION 'Review conflicting candidate nationality and country values before removing nationality';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.sync_lookups_name_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o text := OLD.name; n text := NEW.name;
BEGIN
  IF o IS NOT DISTINCT FROM n THEN RETURN NEW; END IF;
  CASE NEW.type
    WHEN 'countries' THEN
      UPDATE candidates SET current_country = n WHERE current_country = o;
      UPDATE candidates SET origin_country  = n WHERE origin_country  = o;
      UPDATE employers  SET country = n WHERE country = o;
      UPDATE agents     SET country = n WHERE country = o;
    WHEN 'cities' THEN
      UPDATE candidates SET current_city = n WHERE current_city = o;
      UPDATE candidates SET origin_city  = n WHERE origin_city  = o;
      UPDATE employers  SET city = n WHERE city = o;
      UPDATE requests   SET city = n WHERE city = o;
      UPDATE agents     SET city = n WHERE city = o;
    WHEN 'nationalities' THEN
      UPDATE agents     SET nationality = n WHERE nationality = o;
      UPDATE requests   SET desired_nationality = array_replace(desired_nationality, o, n) WHERE o = ANY(desired_nationality);
    WHEN 'sources' THEN
      UPDATE candidates SET source = n WHERE source = o;
      UPDATE employers  SET source = n WHERE source = o;
    WHEN 'services' THEN
      UPDATE candidates SET skills = array_replace(skills, o, n) WHERE o = ANY(skills);
      UPDATE requests   SET service = n WHERE service = o;
      UPDATE requests   SET responsibilities = array_replace(responsibilities, o, n) WHERE o = ANY(responsibilities);
      UPDATE matches    SET service_type = n WHERE service_type = o;
    WHEN 'categories' THEN
      UPDATE expenses SET category = n WHERE category = o;
    WHEN 'accounts' THEN
      UPDATE expenses     SET account = n WHERE account = o;
      UPDATE installments SET account = n WHERE account = o;
      UPDATE account_transfers SET from_account = n WHERE from_account = o;
      UPDATE account_transfers SET to_account   = n WHERE to_account   = o;
    WHEN 'availability'      THEN UPDATE candidates SET availability = n WHERE availability = o;
    WHEN 'legal_status'      THEN UPDATE candidates SET legal_status = n WHERE legal_status = o;
    WHEN 'work_types' THEN
      UPDATE candidates SET work_type = n WHERE work_type = o;
      UPDATE requests   SET work_type = n WHERE work_type = o;
      UPDATE matches    SET work_type = n WHERE work_type = o;
    WHEN 'religions' THEN
      UPDATE candidates SET religion = n WHERE religion = o;
      UPDATE requests   SET religion_pref = n WHERE religion_pref = o;
    WHEN 'languages' THEN
      UPDATE candidates SET languages = array_replace(languages, o, n) WHERE o = ANY(languages);
      UPDATE requests   SET language_pref = array_replace(language_pref, o, n) WHERE o = ANY(language_pref);
    WHEN 'request_stages'    THEN UPDATE requests SET stage = n WHERE stage = o;
    WHEN 'match_status'      THEN UPDATE matches  SET status = n WHERE status = o;
    WHEN 'departure_reasons' THEN UPDATE matches  SET departure_reason = n WHERE departure_reason = o;
    ELSE NULL;
  END CASE;
  RETURN NEW;
END $$;

ALTER TABLE public.candidates DROP COLUMN nationality;
