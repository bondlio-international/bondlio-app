// bondlio.com iş başvuru formu: tipler, izin verilen değerler ve etiketler.
// API, Web Başvuruları sayfası ve bilgi e-postası aynı adları kullansın diye tek yerde.
import { type Txt, monthsAfter } from '@/lib/web-leads'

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
  employer_count: string | null
  work_countries: string[]
  age_groups: string[]
  has_reference: boolean | null
  reference_name: string | null
  reference_contact: string | null
  turkey_arrival: string | null
  current_district: string | null
  birth_date: string | null
  religion: string | null
  religion_consent_at: string | null
  married: boolean | null
  can_swim: boolean | null
  expected_salary: number | null
  salary_currency: string | null
  num_children: number | null
  children_ages: string | null
  ok_to_relocate: boolean | null
  pet_ok: boolean | null
  page: string | null
  status: AppStatus
  candidate_id: number | null
  notes: string | null
}

// Formda sorulan işler: değerler programdaki hizmet adlarıyla (lookups.services) birebir aynı
export const APP_SKILLS = [
  'Çocuk Bakımı', 'Yeni Doğan Bakımı', 'Yaşlı Bakımı', 'Hasta Bakımı',
  'Ev Yardımcısı', 'Temizlik', 'Yemek', 'Ütü', 'İngilizce Öğretimi',
]
// Daha önce çalıştığı ülkeler (Türkçe adlar; aday notuna aynen yazılır)
export const WORK_COUNTRIES = [
  'Türkiye', 'Kendi ülkemde', 'Suudi Arabistan', 'Birleşik Arap Emirlikleri', 'Katar', 'Kuveyt', 'Umman',
  'Bahreyn', 'Lübnan', 'Hong Kong', 'Singapur', 'Malezya', 'Tayvan', 'Kıbrıs', 'Diğer',
]
export const EMPLOYER_COUNTS = ['0', '1', '2', '3', '4+']

export const AGE_GROUPS: Record<string, Txt> = {
  newborn: { tr: 'Yeni doğan (0–1)', en: 'Newborn (0–1)' },
  toddler: { tr: 'Bebek (1–3)', en: 'Toddler (1–3)' },
  child: { tr: 'Çocuk (4–12)', en: 'Child (4–12)' },
  teen: { tr: 'Genç (13–17)', en: 'Teen (13–17)' },
  adult: { tr: 'Yetişkin', en: 'Adult' },
  elderly: { tr: 'Yaşlı', en: 'Elderly' },
  patient: { tr: 'Hasta / yatağa bağlı', en: 'Patient / bedridden' },
}

export const SALARY_CURRENCIES = ['USD', 'TRY', 'EUR']

export const APP_CITIES = ['İstanbul', 'Ankara', 'İzmir', 'Antalya', 'Bursa', 'Diğer']

export const LEGAL: Record<string, Txt & { program: string | null }> = {
  work_permit: { tr: 'Çalışma izni var', en: 'Has work permit', program: 'Çalışma İzni' },
  residence: { tr: 'Oturma izni var', en: 'Has residence permit', program: 'Oturma izni' },
  in_progress: { tr: 'İşlemleri devam ediyor', en: 'In progress', program: 'İşlemleri Devam' },
  tourist_visa: { tr: 'Turist vizesi var', en: 'Has tourist visa', program: 'Turist Vizesi' },
  amnesty: { tr: 'Legal olabilir (af)', en: 'Can become legal (amnesty)', program: "Af'tan faydalanabilir" },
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

/** "Ne zaman başlayabilirsiniz?" cevabından tahmini uygunluk tarihi: hemen → başvuru günü, 1 ay içinde → 1 ay sonra, daha sonra → 2 ay sonra */
export const availableFrom = (a: Pick<Application, 'availability' | 'created_at'>) => {
  const months = a.availability === 'now' ? 0 : a.availability === 'within_month' ? 1 : a.availability === 'later' ? 2 : null
  return months == null ? null : monthsAfter(a.created_at, months)
}

export const LANG_LABEL: Record<string, string> = { tr: 'Türkçe', en: 'English', tl: 'Tagalog' }

export const appLocation = (a: Application) =>
  a.in_turkey ? ['Türkiye', a.current_city, a.current_district].filter(Boolean).join(' / ') : (a.current_country ?? 'Yurt dışı')

/** "2024-03" → "Mart 2024" */
export const monthYear = (ym: string | null) => {
  if (!ym) return null
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })
}
export const ageOf = (birth: string | null) => {
  if (!birth) return null
  const b = new Date(birth), n = new Date()
  return n.getFullYear() - b.getFullYear() - (n < new Date(n.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0)
}

export const yesNo = (v: boolean | null) => (v == null ? null : v ? 'Evet' : 'Hayır')

/** Aday notuna ve e-postaya yazılacak satırlar (Türkçe) */
export function appRows(a: Application): [string, string | null][] {
  return [
    ['Uyruk', a.nationality],
    ['Şu an', appLocation(a)],
    ['Türkiye\'ye geliş', a.in_turkey ? monthYear(a.turkey_arrival) : null],
    ['Doğum tarihi', a.birth_date ? `${new Date(a.birth_date).toLocaleDateString('tr-TR')} (${ageOf(a.birth_date)} yaş)` : null],
    ['Medeni hal', a.married == null ? null : a.married ? 'Evli' : 'Bekar'],
    ['Din', a.religion],
    ['Maaş beklentisi', a.expected_salary ? `${Number(a.expected_salary).toLocaleString('tr-TR')} ${a.salary_currency ?? ''}`.trim() : null],
    ['Çocukları', a.num_children == null ? null : a.num_children === 0 ? 'Yok' : [`${a.num_children} çocuk`, a.children_ages].filter(Boolean).join(', yaşları: ')],
    ['Şehir değiştirebilir', yesNo(a.ok_to_relocate)],
    ['Evcil hayvan (kedi/köpek) olur', yesNo(a.pet_ok)],
    ['Yasal durum', a.legal_status ? LEGAL[a.legal_status]?.tr ?? a.legal_status : null],
    ['Çalışma şekli', a.work_type ? WORK[a.work_type]?.tr ?? a.work_type : null],
    ['Yapabildiği işler', a.skills.length ? a.skills.join(', ') : null],
    ['Bildiği diller', a.languages.length ? a.languages.join(', ') : null],
    ['Deneyim', a.experience ? EXPERIENCE[a.experience]?.tr ?? a.experience : null],
    ['Kaç işverenle çalıştı', a.employer_count],
    ['Çalıştığı ülkeler', a.work_countries?.length ? a.work_countries.join(', ') : null],
    ['Baktığı yaş grupları', a.age_groups?.length ? a.age_groups.map(g => AGE_GROUPS[g]?.tr ?? g).join(', ') : null],
    ['Referans', a.has_reference == null ? null : a.has_reference
      ? ['Var', [a.reference_name, a.reference_contact].filter(Boolean).join(' · ')].filter(Boolean).join(': ')
      : 'Yok'],
    ['Ne zaman', a.availability ? AVAILABILITY[a.availability]?.tr ?? a.availability : null],
    ['Sigara', yesNo(a.smokes)],
    ['Alkol', yesNo(a.drinks)],
    ['Dövme', yesNo(a.tattoo)],
    ['Yüzme', a.can_swim == null ? null : a.can_swim ? 'Biliyor' : 'Bilmiyor'],
    ['E-posta', a.email],
    ['Notlar', a.message],
  ]
}
