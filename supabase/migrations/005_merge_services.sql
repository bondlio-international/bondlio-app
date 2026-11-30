-- Faz 2c — Hizmetler + Sorumluluklar = tek "Hizmetler" listesi
-- * Hizmet adları beceri gibi adlandırılır; isim değişince adaylar/işler/yerleşmeler tetikleyiciyle (sync_lookups_name_change) güncellenir.
-- * "Çocuk Bakımı + Ev Yardımcısı" özel kalem olarak kalır.
-- * Sorumluluklardaki fazlalar (Ütü, Çamaşır…) hizmet olarak eklenir; işlerdeki sorumluluk adları yeni adlara çevrilir.
-- * İşte: service = başlık (ilk seçilen), responsibilities = diğer istenen hizmetler. Sorumluluklar listesi pasif yapılır (silinmez).
-- Tek transaction.

-- 1) Yeniden adlandır (Türkçe ad + İngilizce)
UPDATE public.lookups l SET name = v.new_tr, name_en = v.new_en
FROM (VALUES
  ('Çocuk Bakıcı',                    'Çocuk Bakımı',                  'Childcare',            1),
  ('Yeni Doğan',                      'Yeni Doğan Bakımı',             'Newborn Care',         2),
  ('Çocuk Bakıcısı + Ev Yardımcısı',  'Çocuk Bakımı + Ev Yardımcısı',  'Nanny & Housekeeper',  3),
  ('Yaşlı Bakıcı',                    'Yaşlı Bakımı',                  'Elderly Care',         4),
  ('Hasta Bakıcı',                    'Hasta Bakımı',                  'Patient Care',         5),
  ('Temizlik',                        'Temizlik',                      'Cleaning',             6),
  ('Aşçı',                            'Yemek',                         'Cooking',              8),
  ('Bahçıvan',                        'Bahçe',                         'Gardening',           14),
  ('Fizyoterapist',                   'Fizyoterapi',                   'Physiotherapy',       15),
  ('Medical Assistan',                'Medikal Asistanlık',            'Medical Assistance',  16)
) AS v(old_tr, new_tr, new_en, ord)
WHERE l.type = 'services' AND l.name = v.old_tr;

UPDATE public.lookups l SET sort_order = v.ord
FROM (VALUES ('Çocuk Bakımı', 1), ('Yeni Doğan Bakımı', 2), ('Çocuk Bakımı + Ev Yardımcısı', 3), ('Yaşlı Bakımı', 4),
             ('Hasta Bakımı', 5), ('Temizlik', 6), ('Yemek', 8), ('Bahçe', 14), ('Fizyoterapi', 15), ('Medikal Asistanlık', 16)) AS v(n, ord)
WHERE l.type = 'services' AND l.name = v.n;

-- 2) Sorumluluklardan gelen yeni hizmetler
INSERT INTO public.lookups (type, name, name_en, sort_order) VALUES
  ('services', 'Derin Temizlik',      'Deep Cleaning',     7),
  ('services', 'Ütü',                 'Ironing',           9),
  ('services', 'Çamaşır',             'Laundry',          10),
  ('services', 'Alışveriş',           'Shopping',         11),
  ('services', 'Araç Kullanımı',      'Driving',          12),
  ('services', 'İngilizce Öğretimi',  'Teaching English', 13)
ON CONFLICT DO NOTHING;

-- 3) İşlerdeki sorumluluk adlarını yeni hizmet adlarına çevir, başlıkla aynı olanı çıkar
UPDATE public.requests r SET responsibilities = (
  SELECT coalesce(array_agg(DISTINCT m.new ORDER BY m.new) FILTER (WHERE m.new IS DISTINCT FROM r.service), '{}')
  FROM unnest(r.responsibilities) AS x(old)
  CROSS JOIN LATERAL (SELECT CASE x.old
      WHEN 'Çocuk Bakımı'              THEN 'Çocuk Bakımı'
      WHEN 'Yaşlı Bakımı'              THEN 'Yaşlı Bakımı'
      WHEN 'Yemek Pişirme'             THEN 'Yemek'
      WHEN 'Temel İngilizce Öğretimi'  THEN 'İngilizce Öğretimi'
      ELSE x.old END AS new) m
)
WHERE r.responsibilities IS NOT NULL AND cardinality(r.responsibilities) > 0;

-- 4) Sorumluluklar listesi artık kullanılmıyor
UPDATE public.lookups SET active = false WHERE type = 'responsibilities';
