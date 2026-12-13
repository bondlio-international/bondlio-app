-- Web sitesi (bondlio.com) iş başvuru formundan gelen bakıcı adayı başvuruları.
-- Kayıtlar aday tablosuna değil önce bu "gelen kutusuna" düşer;
-- ekipten biri inceleyip "Adaya dönüştür" ile aday kaydı açar.
--
-- Güvenlik (web_leads ile aynı):
--   * Tabloya internetten (anon) hiçbir erişim yok. Ekleme sadece
--     app.bondlio.com/api/public/applications üzerinden, sunucudaki gizli anahtarla yapılır.
--   * Giriş yapmış ekip görür ve günceller, sadece admin siler.
-- Sadece yeni tablo ekler; mevcut tablolara dokunmaz.

CREATE TABLE public.web_applications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  lang text CHECK (lang IN ('tr', 'en', 'tl')),
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 80),
  phone text NOT NULL CHECK (length(phone) BETWEEN 7 AND 24),
  email text CHECK (length(email) <= 120),
  nationality text NOT NULL CHECK (length(nationality) <= 40),
  in_turkey boolean NOT NULL,
  current_city text CHECK (length(current_city) <= 40),
  current_country text CHECK (length(current_country) <= 40),
  legal_status text CHECK (legal_status IN ('work_permit', 'residence', 'in_progress', 'none')),
  work_type text CHECK (work_type IN ('live_in', 'daytime', 'both')),
  skills text[] NOT NULL DEFAULT '{}',
  languages text[] NOT NULL DEFAULT '{}',
  experience text CHECK (experience IN ('none', 'one_three', 'three_five', 'five_plus')),
  availability text CHECK (availability IN ('now', 'within_month', 'later')),
  smokes boolean,
  drinks boolean,
  tattoo boolean,
  message text CHECK (length(message) <= 600),
  page text CHECK (length(page) <= 200),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'converted', 'spam')),
  candidate_id bigint REFERENCES public.candidates(id) ON DELETE SET NULL,
  notes text,
  ip_hash text
);

CREATE INDEX web_applications_created_at_idx ON public.web_applications (created_at DESC);
CREATE INDEX web_applications_ip_hash_idx ON public.web_applications (ip_hash, created_at);

ALTER TABLE public.web_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read: signed in" ON public.web_applications FOR SELECT TO authenticated USING (true);
CREATE POLICY "update: signed in" ON public.web_applications FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "delete: admin" ON public.web_applications FOR DELETE TO authenticated USING (public.is_admin());

REVOKE ALL ON public.web_applications FROM anon;

NOTIFY pgrst, 'reload schema';
