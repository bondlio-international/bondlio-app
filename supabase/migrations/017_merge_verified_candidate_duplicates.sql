-- These pairs were verified by name, date of birth and normalized phone.
LOCK TABLE public.candidates, public.matches, public.request_candidates IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  pair record;
  kept public.candidates%ROWTYPE;
  duplicate public.candidates%ROWTYPE;
BEGIN
  FOR pair IN SELECT * FROM (VALUES (95, 88), (113, 103)) AS pairs(keep_id, remove_id)
  LOOP
    SELECT * INTO STRICT kept FROM public.candidates WHERE id = pair.keep_id;
    SELECT * INTO STRICT duplicate FROM public.candidates WHERE id = pair.remove_id;

    IF lower(trim(kept.full_name)) IS DISTINCT FROM lower(trim(duplicate.full_name))
      OR kept.birth_date IS NULL OR kept.birth_date IS DISTINCT FROM duplicate.birth_date
      OR public.candidate_contact_number(kept.phone) IS NULL
      OR public.candidate_contact_number(kept.phone) IS DISTINCT FROM public.candidate_contact_number(duplicate.phone)
      OR (duplicate.whatsapp_phone IS NOT NULL AND duplicate.whatsapp_phone IS DISTINCT FROM kept.whatsapp_phone)
    THEN
      RAISE EXCEPTION 'Candidate pair % / % requires review', pair.keep_id, pair.remove_id;
    END IF;

    UPDATE public.candidates
    SET work_type = coalesce(nullif(kept.work_type, ''), duplicate.work_type),
        availability = coalesce(nullif(kept.availability, ''), duplicate.availability),
        agent_id = coalesce(kept.agent_id, duplicate.agent_id),
        skills = ARRAY(SELECT DISTINCT item FROM unnest(kept.skills || duplicate.skills) AS items(item) ORDER BY item),
        languages = ARRAY(SELECT DISTINCT item FROM unnest(kept.languages || duplicate.languages) AS items(item) ORDER BY item),
        documents_url = coalesce(nullif(kept.documents_url, ''), duplicate.documents_url),
        notes = nullif(concat_ws(E'\n\n',
          nullif(kept.notes, ''),
          CASE WHEN duplicate.notes IS DISTINCT FROM kept.notes THEN nullif(duplicate.notes, '') END,
          CASE WHEN nullif(kept.documents_url, '') IS NOT NULL
            AND duplicate.documents_url IS DISTINCT FROM kept.documents_url AND nullif(duplicate.documents_url, '') IS NOT NULL
            THEN 'Drive (#' || duplicate.id || '): ' || duplicate.documents_url END
        ), '')
    WHERE id = kept.id;

    UPDATE public.matches SET candidate_id = kept.id WHERE candidate_id = duplicate.id;
    UPDATE public.request_candidates SET candidate_id = kept.id WHERE candidate_id = duplicate.id;
    DELETE FROM public.candidates WHERE id = duplicate.id;
  END LOOP;
END;
$$;
