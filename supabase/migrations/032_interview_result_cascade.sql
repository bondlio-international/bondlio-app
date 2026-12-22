-- Aday "Müsait Değil" olunca açık taleplerde otomatik kapanan durumlara 'Görüşme - Olumlu' eklenir.
-- Sadece kural (fonksiyon) güncellenir; mevcut kayıtlara dokunmaz.
CREATE OR REPLACE FUNCTION public.cascade_candidate_unavailable()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.availability = 'Müsait Değil' AND OLD.availability IS DISTINCT FROM NEW.availability THEN
    UPDATE request_candidates
       SET status = 'Müsait Değil', updated_at = now()
     WHERE candidate_id = NEW.id
       AND status IN ('Önerildi', 'Sunuldu', 'Görüşme', 'Görüşme - Olumlu', 'Seçildi');
  END IF;
  RETURN NEW;
END $$;
