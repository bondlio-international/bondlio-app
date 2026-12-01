-- Talep (requests): konut tipi, evde başka yardımcı var mı, min maaş
-- Sadece yeni sütun ekler; mevcut veriye dokunmaz.
--   home_type   : '3+1' | '4+1' | '5+1' | 'Villa (1 kat)' | 'Villa (2 kat)' | 'Villa (3 kat)' | 'Villa (4 kat)'
--   other_help  : evde başka yardımcı desteği var mı (formda zorunlu; eski kayıtlar boş kalır)
--   min_salary  : işverenin maaş aralığının alt sınırı (max_salary = üst sınır, iş ilanında "Maaş" olarak görünür)

ALTER TABLE public.requests
  ADD COLUMN home_type  text,
  ADD COLUMN other_help boolean,
  ADD COLUMN min_salary numeric;

ALTER TABLE public.requests
  ADD CONSTRAINT requests_home_type_check
    CHECK (home_type IS NULL OR home_type IN ('3+1','4+1','5+1','Villa (1 kat)','Villa (2 kat)','Villa (3 kat)','Villa (4 kat)')),
  ADD CONSTRAINT requests_salary_range_check
    CHECK (min_salary IS NULL OR max_salary IS NULL OR min_salary <= max_salary);
