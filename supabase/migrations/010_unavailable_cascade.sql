-- Aday "Müsait Değil" olunca, içinde bulunduğu açık taleplerde durumu otomatik "Müsait Değil" olur.
-- Açık durumlar: Önerildi, Sunuldu, Görüşme, Seçildi. Yerleşti / Reddedildi / Vazgeçti olanlara dokunulmaz.
-- Aday adayın kartından, listeden ya da talepten değiştirilsin fark etmez: kural veritabanında çalışır.
-- Aday tekrar müsait olursa satırlar kendiliğinden geri dönmez; gerekirse talepte elle değiştirilir.

CREATE OR REPLACE FUNCTION public.cascade_candidate_unavailable()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.availability = 'Müsait Değil' AND OLD.availability IS DISTINCT FROM NEW.availability THEN
    UPDATE request_candidates
       SET status = 'Müsait Değil', updated_at = now()
     WHERE candidate_id = NEW.id
       AND status IN ('Önerildi', 'Sunuldu', 'Görüşme', 'Seçildi');
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS candidates_unavailable_cascade ON public.candidates;
CREATE TRIGGER candidates_unavailable_cascade
  AFTER UPDATE OF availability ON public.candidates
  FOR EACH ROW EXECUTE FUNCTION public.cascade_candidate_unavailable();

-- Şu an müsait olmayıp hâlâ açık talepte görünen adaylar (bugün 1 satır)
UPDATE public.request_candidates rc
   SET status = 'Müsait Değil', updated_at = now()
  FROM public.candidates c
 WHERE c.id = rc.candidate_id
   AND c.availability = 'Müsait Değil'
   AND rc.status IN ('Önerildi', 'Sunuldu', 'Görüşme', 'Seçildi');
