-- Talebin çalışma saatleri (gündüzlü / yatılı & gündüzlü işlerde). Mevcut kayıtlar boş kalır.
ALTER TABLE public.requests ADD COLUMN work_start time, ADD COLUMN work_end time;

NOTIFY pgrst, 'reload schema';
