# Bondlio

Bondlio operasyon paneli: işverenler, adaylar, aracılar, talepler, eşleşmeler, gelir ve giderler.

**Stack:** Next.js (App Router) · Supabase · TanStack Table · Tailwind · Lucide · TypeScript

```bash
npm install
npm run dev   # http://localhost:3000
```

`.env.local` içinde `NEXT_PUBLIC_SUPABASE_URL` ve `NEXT_PUBLIC_SUPABASE_ANON_KEY` gerekir.
Veritabanı değişiklikleri `supabase/migrations/` altında tutulur. Yol haritası: [TASLAK.md](TASLAK.md).
