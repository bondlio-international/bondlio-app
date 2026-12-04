LOCK TABLE public.candidates, public.matches, public.request_candidates IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  pair record;
  kept public.candidates%ROWTYPE;
  duplicate public.candidates%ROWTYPE;
BEGIN
  FOR pair IN SELECT * FROM (VALUES
    (127, 110, 'Leyla Alihanova', 'Leyla Alihanova (#110) ile birleştirildi.'),
    (14, 25, 'Jennifer Lescano', 'Alya Yalçınkaya ile birleştirildi.'),
    (43, 11, 'Krizia Dela Cruz', 'Airene Varilla birleştirildi.')
  ) AS pairs(keep_id, remove_id, final_name, merge_note)
  LOOP
    SELECT * INTO STRICT kept FROM public.candidates WHERE id = pair.keep_id;
    SELECT * INTO STRICT duplicate FROM public.candidates WHERE id = pair.remove_id;

    IF public.candidate_contact_number(kept.phone) IS NULL
      OR public.candidate_contact_number(kept.phone) IS DISTINCT FROM public.candidate_contact_number(duplicate.phone)
      OR (duplicate.whatsapp_phone IS NOT NULL AND duplicate.whatsapp_phone IS DISTINCT FROM kept.whatsapp_phone)
    THEN
      RAISE EXCEPTION 'Candidate pair % / % requires review', pair.keep_id, pair.remove_id;
    END IF;

    UPDATE public.candidates
    SET full_name = pair.final_name,
        languages = ARRAY(SELECT DISTINCT item FROM unnest(kept.languages || duplicate.languages) AS items(item) ORDER BY item),
        skills = ARRAY(SELECT DISTINCT item FROM unnest(kept.skills || duplicate.skills) AS items(item) ORDER BY item),
        documents_url = coalesce(nullif(kept.documents_url, ''), duplicate.documents_url),
        notes = concat_ws(E'\n\n',
          nullif(kept.notes, ''),
          CASE WHEN duplicate.notes IS DISTINCT FROM kept.notes THEN nullif(duplicate.notes, '') END,
          pair.merge_note,
          CASE WHEN nullif(kept.documents_url, '') IS NOT NULL
            AND duplicate.documents_url IS DISTINCT FROM kept.documents_url AND nullif(duplicate.documents_url, '') IS NOT NULL
            THEN 'Drive (#' || duplicate.id || '): ' || duplicate.documents_url END
        )
    WHERE id = kept.id;

    UPDATE public.matches SET candidate_id = kept.id WHERE candidate_id = duplicate.id;
    UPDATE public.request_candidates SET candidate_id = kept.id WHERE candidate_id = duplicate.id;
    DELETE FROM public.candidates WHERE id = duplicate.id;
  END LOOP;
END;
$$;
