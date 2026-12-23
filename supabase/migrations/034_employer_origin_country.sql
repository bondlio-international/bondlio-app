-- İşverenin uyruğu / memleketi (adaylardaki origin_country ile aynı: "countries" listesinden ülke adı).
-- Sadece yeni sütun eklenir; mevcut işverenler boş (NULL) kalır.

ALTER TABLE public.employers ADD COLUMN origin_country text;

NOTIFY pgrst, 'reload schema';
