-- Faz 0 — Yetki güvenliği
-- Hedef:
--   * admin    : her şey
--   * staff    : (personel) para tarafını görür/girer, silemez, Admin'e giremez
--   * agent    : kişi/talep/eşleşme kayıtlarını görür ve girer; gelir/gider göremez; silemez
--   * kimse kendi rolünü değiştiremez (bugün agent kendini admin yapabiliyor)
-- Bu dosya iki adımda çalışır: önce 1. blok (enum), sonra geri kalanı tek transaction içinde.

-- ===== 1. blok: yeni rol (ayrı transaction olmak zorunda) =====
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'staff';

-- ===== 2. blok =====
-- Rol fonksiyonu bozuktu: olmayan "role" sütununu okuyordu.
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS public.user_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ select user_role from public.profiles where id = auth.uid() and coalesce(active, true) $$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ select coalesce(public.get_my_role()::text = 'admin', false) $$;

CREATE OR REPLACE FUNCTION public.can_see_money()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ select coalesce(public.get_my_role()::text in ('admin', 'staff'), false) $$;

-- Tüm eski kuralları temizle (çoğu birbirini geçersiz kılıyordu)
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT tablename, policyname FROM pg_policies
           WHERE schemaname = 'public'
             AND (tablename IN ('agents','candidates','employers','requests','matches','income','expenses','profiles')
                  OR tablename LIKE 'lookup\_%')
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
  END LOOP;
END $$;

-- Kişiler ve iş akışı: giriş yapan herkes görür/ekler/günceller, sadece admin siler
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['agents','candidates','employers','requests','matches'] LOOP
    EXECUTE format('CREATE POLICY "read: signed in" ON public.%I FOR SELECT TO authenticated USING (true)', t);
    EXECUTE format('CREATE POLICY "insert: signed in" ON public.%I FOR INSERT TO authenticated WITH CHECK (true)', t);
    EXECUTE format('CREATE POLICY "update: signed in" ON public.%I FOR UPDATE TO authenticated USING (true) WITH CHECK (true)', t);
    EXECUTE format('CREATE POLICY "delete: admin" ON public.%I FOR DELETE TO authenticated USING (public.is_admin())', t);
  END LOOP;
END $$;

-- Para: sadece admin + personel; silme sadece admin
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['income','expenses'] LOOP
    EXECUTE format('CREATE POLICY "read: money" ON public.%I FOR SELECT TO authenticated USING (public.can_see_money())', t);
    EXECUTE format('CREATE POLICY "insert: money" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.can_see_money())', t);
    EXECUTE format('CREATE POLICY "update: money" ON public.%I FOR UPDATE TO authenticated USING (public.can_see_money()) WITH CHECK (public.can_see_money())', t);
    EXECUTE format('CREATE POLICY "delete: admin" ON public.%I FOR DELETE TO authenticated USING (public.is_admin())', t);
  END LOOP;
END $$;

-- Lookup listeleri: herkes okur (giriş yapmış), sadece admin değiştirir
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'lookup\_%' LOOP
    EXECUTE format('CREATE POLICY "read: signed in" ON public.%I FOR SELECT TO authenticated USING (true)', t);
    EXECUTE format('CREATE POLICY "write: admin" ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())', t);
  END LOOP;
END $$;

-- Profiller: herkes isimleri görebilir (takvimde "kim" bilgisi için), sadece admin değiştirir
CREATE POLICY "read: signed in" ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "write: admin" ON public.profiles FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Giriş yapmamış (anon) hiçbir tabloya dokunamasın
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
  END LOOP;
END $$;
