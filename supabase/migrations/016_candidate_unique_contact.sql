-- Reserve each normalized number once. Keep all owners of pre-existing
-- duplicates so neither record is changed and no third record can claim it.
LOCK TABLE public.candidates IN SHARE ROW EXCLUSIVE MODE;

CREATE FUNCTION public.candidate_contact_number(raw_number text)
RETURNS text
LANGUAGE sql IMMUTABLE STRICT
SET search_path = ''
AS $$
  WITH digits AS (
    SELECT regexp_replace(raw_number, '[^0-9]', '', 'g') AS value
  ), normalized AS (
    SELECT CASE
      WHEN trim(raw_number) LIKE '+%' THEN value
      WHEN value LIKE '00%' THEN substr(value, 3)
      WHEN value ~ '^0[2-5][0-9]{9}$' THEN '90' || substr(value, 2)
      WHEN value ~ '^[2-5][0-9]{9}$' THEN '90' || value
      ELSE value
    END AS value FROM digits
  )
  SELECT value FROM normalized WHERE value ~ '^[1-9][0-9]{9,14}$';
$$;

CREATE TABLE public.candidate_contact_numbers (
  contact_number text PRIMARY KEY,
  candidate_ids bigint[] NOT NULL
);
ALTER TABLE public.candidate_contact_numbers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.candidate_contact_numbers FROM PUBLIC, anon, authenticated;

INSERT INTO public.candidate_contact_numbers (contact_number, candidate_ids)
SELECT contact_number, array_agg(DISTINCT c.id::bigint ORDER BY c.id::bigint)
FROM public.candidates AS c
CROSS JOIN LATERAL unnest(ARRAY[
  public.candidate_contact_number(c.phone),
  public.candidate_contact_number(c.whatsapp_phone)
]) AS numbers(contact_number)
WHERE contact_number IS NOT NULL
GROUP BY contact_number;

CREATE FUNCTION public.reserve_candidate_contact_numbers()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  previous_numbers text[] := '{}';
  next_numbers text[] := '{}';
  changed_number text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    previous_numbers := array_remove(ARRAY[
      public.candidate_contact_number(OLD.phone),
      public.candidate_contact_number(OLD.whatsapp_phone)
    ], NULL);
  END IF;

  IF TG_OP <> 'DELETE' THEN
    next_numbers := array_remove(ARRAY[
      public.candidate_contact_number(NEW.phone),
      public.candidate_contact_number(NEW.whatsapp_phone)
    ], NULL);
  END IF;

  FOR changed_number IN
    SELECT DISTINCT number FROM unnest(previous_numbers || next_numbers) AS numbers(number)
    WHERE (number = ANY(previous_numbers)) <> (number = ANY(next_numbers))
    ORDER BY number
  LOOP
    IF changed_number = ANY(next_numbers) THEN
      INSERT INTO public.candidate_contact_numbers (contact_number, candidate_ids)
      VALUES (changed_number, ARRAY[NEW.id::bigint])
      ON CONFLICT (contact_number) DO NOTHING;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING
          ERRCODE = '23505',
          MESSAGE = 'candidate_phone_already_exists';
      END IF;
    ELSE
      UPDATE public.candidate_contact_numbers
      SET candidate_ids = array_remove(candidate_ids, OLD.id::bigint)
      WHERE contact_number = changed_number;
      DELETE FROM public.candidate_contact_numbers
      WHERE contact_number = changed_number AND cardinality(candidate_ids) = 0;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE TRIGGER reserve_candidate_contact_numbers
AFTER INSERT OR UPDATE OF phone, whatsapp_phone OR DELETE ON public.candidates
FOR EACH ROW EXECUTE FUNCTION public.reserve_candidate_contact_numbers();
