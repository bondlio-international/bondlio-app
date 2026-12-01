-- Faz 2d — Veritabanı temizliği (önce kurtarılacak veri taşınır, sonra kullanılmayanlar silinir)
-- Tek transaction. Tam yedek: D:\Bondlio Documents\supabase-yedek-*-006-oncesi

-- ===== 1. Kurtar: 56 adayın doğum tarihi eski sütunda kalmıştı (uygulama birth_date okuyor) =====
UPDATE public.candidates SET birth_date = date_of_birth
WHERE birth_date IS NULL AND date_of_birth IS NOT NULL;

UPDATE public.matches SET departure_reason = NULL WHERE departure_reason = '';

-- ===== 2. Kullanılmayan / taşınmış sütunlar =====
-- Not: references_info, reference_name, reference_contact ve apply_date kullanıcının isteğiyle KALIYOR.
ALTER TABLE public.candidates
  DROP COLUMN date_of_birth;        -- birth_date'e taşındı
ALTER TABLE public.expenses
  DROP COLUMN date,                 -- hiç dolu değil (expense_date kullanılıyor)
  DROP COLUMN vendor;               -- hiç dolu değil
ALTER TABLE public.matches
  DROP COLUMN outcome,              -- hiç dolu değil
  DROP COLUMN agent_paid;           -- eski; employer_agent_paid / candidate_agent_paid kullanılıyor
ALTER TABLE public.requests
  DROP COLUMN home_type,            -- hiç dolu değil
  DROP COLUMN suggested_candidate_1,  -- request_candidates'a taşındı
  DROP COLUMN suggested_candidate_2,
  DROP COLUMN suggested_candidate_3,
  DROP COLUMN legacy_match_id;      -- taşıma izi
ALTER TABLE public.installments DROP COLUMN legacy_income_id;   -- taşıma izi
ALTER TABLE public.lookups DROP COLUMN legacy_table, DROP COLUMN legacy_id;  -- taşıma izi

-- ===== 3. Kullanılmayan tablolar =====
DROP TABLE public.income;           -- 16 kayıt → 27 taksite (installments) taşındı
DROP TABLE public.lookup_accounts, public.lookup_availability, public.lookup_categories, public.lookup_cities,
  public.lookup_countries, public.lookup_currencies, public.lookup_departure_reasons, public.lookup_languages,
  public.lookup_legal_status, public.lookup_match_stages, public.lookup_match_status, public.lookup_nationalities,
  public.lookup_religions, public.lookup_request_stages, public.lookup_responsibilities, public.lookup_services,
  public.lookup_sources, public.lookup_work_types CASCADE;   -- hepsi "lookups" tablosuna taşındı
DROP FUNCTION public.sync_lookup_name_change();               -- eski tabloların tetikleyicisiydi

-- ===== 4. Artık kullanılmayan liste kalemleri =====
DELETE FROM public.lookups WHERE type IN ('responsibilities', 'match_stages');
-- responsibilities → Hizmetler ile birleşti; match_stages → talepteki aday durumu (Önerildi…Yerleşti) yerine geçti
