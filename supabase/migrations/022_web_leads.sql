-- Web sitesi (bondlio.com) hızlı talep formundan gelen talepler.
-- Kayıtlar gerçek işveren tablosuna değil önce bu "gelen kutusuna" düşer;
-- ekipten biri inceleyip "İşverene dönüştür" ile işveren + iş kartı açar.
--
-- Güvenlik:
--   * Tabloya internetten (anon) hiçbir erişim yok. Ekleme sadece
--     app.bondlio.com/api/public/leads üzerinden, sunucudaki gizli anahtarla yapılır.
--   * Giriş yapmış ekip görür ve günceller, sadece admin siler.

CREATE TABLE public.web_leads (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  who text NOT NULL CHECK (who IN ('baby', 'child', 'elderly', 'cleaning')),
  arrangement text CHECK (arrangement IN ('live_in', 'daytime', 'undecided')),
  condition text CHECK (condition IN ('independent', 'partial', 'full')),
  frequency text CHECK (frequency IN ('weekly', 'few_days', 'daily')),
  timing text CHECK (timing IN ('asap', 'within_month', 'one_three_months', 'researching')),
  city text NOT NULL CHECK (length(city) <= 40),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  phone text NOT NULL CHECK (length(phone) BETWEEN 10 AND 20),
  page text CHECK (length(page) <= 200),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'converted', 'spam')),
  employer_id bigint REFERENCES public.employers(id) ON DELETE SET NULL,
  notes text,
  ip_hash text
);

CREATE INDEX web_leads_created_at_idx ON public.web_leads (created_at DESC);
CREATE INDEX web_leads_ip_hash_idx ON public.web_leads (ip_hash, created_at);

ALTER TABLE public.web_leads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read: signed in" ON public.web_leads FOR SELECT TO authenticated USING (true);
CREATE POLICY "update: signed in" ON public.web_leads FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "delete: admin" ON public.web_leads FOR DELETE TO authenticated USING (public.is_admin());

REVOKE ALL ON public.web_leads FROM anon;

NOTIFY pgrst, 'reload schema';
