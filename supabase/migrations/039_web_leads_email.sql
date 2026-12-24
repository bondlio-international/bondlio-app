-- Bakıcı talebi formunda isteğe bağlı e-posta
-- Sadece yeni sütun ekler; mevcut veriye dokunmaz. (employers tablosunda email zaten var)

ALTER TABLE public.web_leads ADD COLUMN email text;

NOTIFY pgrst, 'reload schema';
