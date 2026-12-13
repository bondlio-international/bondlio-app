// bondlio.com iş başvuru formu: tipler, izin verilen değerler ve etiketler.
// API, Web Başvuruları sayfası ve bilgi e-postası aynı adları kullansın diye tek yerde.
import type { Txt } from '@/lib/web-leads'

export type AppStatus = 'new' | 'contacted' | 'converted' | 'spam'

export type Application = {
  id: number
  created_at: string
  lang: 'tr' | 'en' | 'tl' | null
  full_name: string
  phone: string
  email: string | null
  nationality: string
  in_turkey: boolean
  current_city: string | null
  current_country: string | null
  legal_status: string | null
  work_type: string | null
  skills: string[]
  languages: string[]
  experience: string | null
  availability: string | null
  smokes: boolean | null
  drinks: boolean | null
  tattoo: boolean | null
  message: string | null
  page: string | null
  status: AppStatus
  candidate_id: number | null
}

// Formda sorulan işler: değerler programdaki hizmet adlarıyla (lookups.services) birebir aynı
export const APP_SKILLS = [
  'Çocuk Bakımı', 'Yeni Doğan Bakımı', 'Yaşlı Bakımı', 'Hasta Bakımı',
  'Ev Yardımcısı', 'Temizlik', 'Yemek', 'Ütü', 'İngilizce Öğretimi',
]
export const APP_CITIES = ['İstanbul', 'Ankara', 'İzmir', 'Antalya', 'Bursa', 'Diğer']

export const LEGAL: Record<string, Txt & { program: string | null }> = {
  work_permit: { tr: 'Çalışma izni var', en: 'Has work permit', program: 'Çalışma İzni' },
  residence: { tr: 'Oturma izni var', en: 'Has residence permit', program: 'Oturma izni' },
  in_progress: { tr: 'İşlemleri devam ediyor', en: 'In progress', program: 'İşlemleri Devam' },
  none: { tr: 'Henüz izni yok', en: 'No permit yet', program: null },
}

export const WORK: Record<string, Txt & { program: string }> = {
  live_in: { tr: 'Yatılı', en: 'Live-in', program: 'Yatılı' },
  daytime: { tr: 'Gündüzlü', en: 'Live-out', program: 'Gündüzlü' },
  both: { tr: 'Yatılı veya Gündüzlü', en: 'Either', program: 'Yatılı & Gündüzlü' },
}

export const EXPERIENCE: Record<string, Txt> = {
  none: { tr: 'Deneyim yok', en: 'No experience' },
  one_three: { tr: '1–3 yıl', en: '1–3 years' },
  three_five: { tr: '3–5 yıl', en: '3–5 years' },
  five_plus: { tr: '5 yıl +', en: '5+ years' },
}

export const AVAILABILITY: Record<string, Txt> = {
  now: { tr: 'Hemen başlayabilir', en: 'Can start now' },
  within_month: { tr: '1 ay içinde', en: 'Within a month' },
  later: { tr: 'Daha sonra', en: 'Later' },
}

export const LANG_LABEL: Record<string, string> = { tr: 'Türkçe', en: 'English', tl: 'Tagalog' }

export const appLocation = (a: Application) =>
  a.in_turkey ? ['Türkiye', a.current_city].filter(Boolean).join(' / ') : (a.current_country ?? 'Yurt dışı')

export const yesNo = (v: boolean | null) => (v == null ? null : v ? 'Evet' : 'Hayır')

/** Aday notuna ve e-postaya yazılacak satırlar (Türkçe) */
export function appRows(a: Application): [string, string | null][] {
  return [
    ['Uyruk', a.nationality],
    ['Şu an', appLocation(a)],
    ['Yasal durum', a.legal_status ? LEGAL[a.legal_status]?.tr ?? a.legal_status : null],
    ['Çalışma şekli', a.work_type ? WORK[a.work_type]?.tr ?? a.work_type : null],
    ['Yapabildiği işler', a.skills.length ? a.skills.join(', ') : null],
    ['Bildiği diller', a.languages.length ? a.languages.join(', ') : null],
    ['Deneyim', a.experience ? EXPERIENCE[a.experience]?.tr ?? a.experience : null],
    ['Ne zaman', a.availability ? AVAILABILITY[a.availability]?.tr ?? a.availability : null],
    ['Sigara', yesNo(a.smokes)],
    ['Alkol', yesNo(a.drinks)],
    ['Dövme', yesNo(a.tattoo)],
    ['E-posta', a.email],
    ['Not', a.message],
  ]
}
