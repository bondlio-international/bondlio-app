-- Bakıcı talebi formu: evcil hayvan (none / cat / dog / other) ve gündüzlü çalışma saatleri ("09:00")
-- Sadece yeni sütun ekler; eski talepler boş kalır (sorular sorulmamıştı).

ALTER TABLE public.web_leads
  ADD COLUMN pets text[],
  ADD COLUMN work_start text,
  ADD COLUMN work_end text;

NOTIFY pgrst, 'reload schema';
