-- Değişim talebinin hangi gün istendiği. Mevcut işaretli kayıtlarda tarih bilinmediği için boş kalır.
ALTER TABLE public.matches ADD COLUMN replacement_requested_on date;

NOTIFY pgrst, 'reload schema';
