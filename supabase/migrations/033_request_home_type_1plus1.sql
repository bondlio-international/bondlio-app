-- Talep konut tipine '1+1' eklenir. Mevcut veriye dokunmaz; sadece izin verilen değer listesi genişler.
ALTER TABLE public.requests DROP CONSTRAINT requests_home_type_check;
ALTER TABLE public.requests
  ADD CONSTRAINT requests_home_type_check
    CHECK (home_type IS NULL OR home_type IN ('1+1','2+1','3+1','4+1','5+1','Villa (1 kat)','Villa (2 kat)','Villa (3 kat)','Villa (4 kat)'));
