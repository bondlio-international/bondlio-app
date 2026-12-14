-- İş başvuru formuna kişisel sorular: Türkiye'ye geliş, semt, doğum tarihi, din,
-- maaş beklentisi, çocuklar, şehir değiştirme ve evcil hayvan.
-- Sadece yeni, boş bırakılabilir sütunlar ekler; mevcut kayıtlara ve güvenlik ayarlarına dokunmaz.

ALTER TABLE public.web_applications
  ADD COLUMN turkey_arrival text CHECK (turkey_arrival ~ '^\d{4}-\d{2}$'),
  ADD COLUMN current_district text CHECK (length(current_district) <= 60),
  ADD COLUMN birth_date date CHECK (birth_date BETWEEN '1950-01-01' AND '2010-12-31'),
  ADD COLUMN religion text CHECK (length(religion) <= 40),
  ADD COLUMN expected_salary numeric CHECK (expected_salary > 0 AND expected_salary < 1000000),
  ADD COLUMN salary_currency text CHECK (salary_currency IN ('USD', 'TRY', 'EUR')),
  ADD COLUMN num_children integer CHECK (num_children BETWEEN 0 AND 15),
  ADD COLUMN children_ages text CHECK (length(children_ages) <= 80),
  ADD COLUMN ok_to_relocate boolean,
  ADD COLUMN pet_ok boolean;

NOTIFY pgrst, 'reload schema';
