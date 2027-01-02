// bondlio.com hızlı talep formu: tipler ve etiketler.
// Web Talepleri sayfası ve yeni talep e-postası aynı adları kullansın diye tek yerde.

export type Status = 'new' | 'contacted' | 'converted' | 'spam'

export type Lead = {
  id: number
  created_at: string
  who: 'baby' | 'child' | 'elderly' | 'cleaning'
  arrangement: string | null
  work_start: string | null
  work_end: string | null
  condition: string | null
  frequency: string | null
  timing: string | null
  city: string
  district: string | null
  name: string
  phone: string
  email: string | null
  message: string | null
  main_tasks: string[] | null
  extra_services: string[] | null
  private_room: boolean | null
  pets: string[] | null
  no_smoking: boolean | null
  no_alcohol: boolean | null
  no_tattoo: boolean | null
  red_lines_other: string | null
  nationality_pref: string[] | null
  language_pref: string[] | null
  home_type: string | null
  home_rooms: string | null
  max_budget: number | null
  budget_currency: string | null
  caregiver_history: string | null
  other_caregiver: boolean | null
  page: string | null
  status: Status
  employer_id: number | null
}

export type Txt = { tr: string; en: string }

// bondlio.com hızlı talep formundaki seçeneklerin karşılıkları
export const WHO: Record<Lead['who'], Txt & { color: string }> = {
  baby: { tr: 'Bebek (0–2 yaş)', en: 'Baby (0–2)', color: '#DB2777' },
  child: { tr: 'Çocuk (3 yaş +)', en: 'Child (3+)', color: '#E8673A' },
  elderly: { tr: 'Yaşlı yakını', en: 'Elderly relative', color: '#7C3AED' },
  cleaning: { tr: 'Ev/Ofis temizliği', en: 'Home/office cleaning', color: '#0891B2' },
}

export const OPTION: Record<string, Txt> = {
  live_in: { tr: 'Yatılı', en: 'Live-in' },
  daytime: { tr: 'Gündüzlü', en: 'Live-out' },
  undecided: { tr: 'Düzen belirsiz', en: 'Undecided' },
  independent: { tr: 'Kendi işini görüyor', en: 'Independent' },
  partial: { tr: 'Kısmen destek', en: 'Partial support' },
  full: { tr: 'Tam bakım', en: 'Full care' },
  weekly: { tr: 'Haftada 1', en: 'Once a week' },
  few_days: { tr: 'Haftada birkaç gün', en: 'Few days a week' },
  daily: { tr: 'Her gün', en: 'Daily' },
  asap: { tr: 'Hemen', en: 'ASAP' },
  within_month: { tr: '1 ay içinde', en: 'Within a month' },
  one_three_months: { tr: '1–3 ay', en: '1–3 months' },
  researching: { tr: 'Araştırıyor', en: 'Researching' },
}

// Asıl görevler → programdaki hizmet (lookups.services) + ek sorumluluk
export const TASK: Record<string, Txt & { service: string; also?: string }> = {
  newborn: { tr: 'Yeni Doğan Bakımı', en: 'Newborn Care', service: 'Yeni Doğan Bakımı' },
  care: { tr: 'Çocuk Bakımı', en: 'Childcare', service: 'Çocuk Bakımı' },
  care_house: { tr: 'Çocuk Bakımı + Ev Yardımcısı', en: 'Nanny & Housekeeper', service: 'Çocuk Bakımı + Ev Yardımcısı' },
  care_english: { tr: 'Çocuk Bakımı + İngilizce Öğretimi', en: 'Childcare + Teaching English', service: 'Çocuk Bakımı', also: 'İngilizce Öğretimi' },
  house_only: { tr: 'Ev Yardımcısı', en: 'Housekeeper', service: 'Ev Yardımcısı' },
  elderly_care: { tr: 'Yaşlı Bakımı', en: 'Elderly Care', service: 'Yaşlı Bakımı' },
  patient_care: { tr: 'Hasta Bakımı', en: 'Patient Care', service: 'Hasta Bakımı' },
  elderly_care_house: { tr: 'Yaşlı Bakımı + Ev Yardımcısı', en: 'Elderly Care + Housekeeper', service: 'Yaşlı Bakımı', also: 'Ev Yardımcısı' },
}

export const STATUS: Record<Status, Txt & { color: string }> = {
  new: { tr: 'Yeni', en: 'New', color: '#E8673A' },
  contacted: { tr: 'Arandı', en: 'Contacted', color: '#2563EB' },
  converted: { tr: 'İşverenlere eklendi', en: 'Added to employers', color: '#16A34A' },
  spam: { tr: 'Spam', en: 'Spam', color: '#9CA3AF' },
}

export const BUDGET_CURRENCIES = ['USD', 'TRY', 'EUR']

/** "1.200 USD" gibi; bütçe yoksa null */
export const budgetText = (l: Pick<Lead, 'max_budget' | 'budget_currency'>) =>
  l.max_budget == null ? null : `${Number(l.max_budget).toLocaleString('tr-TR')} ${l.budget_currency ?? ''}`.trim()

/** Formun gönderildiği bondlio.com sayfası; adres dışarıdan geldiği için yalnızca "/..." biçimi kabul edilir */
export const leadPage = (page: string | null) => {
  if (!page || !/^\/(?!\/)/.test(page)) return null
  const home = page === '/' ? { tr: 'Ana sayfa', en: 'Home page' } : page === '/en/' ? { tr: 'Ana sayfa (İngilizce)', en: 'Home page (English)' } : null
  return { url: `https://bondlio.com${page}`, label: home ?? { tr: page, en: page } }
}

/**
 * Formdaki "ne zaman" cevabından tahmini istenen başlangıç (YYYY-AA-GG), formun gönderildiği güne göre:
 * hemen → o gün, 1 ay içinde → 1 ay sonra, 1–3 ay → 2 ay sonra, araştırıyor / boş → tarih yok.
 */
export const startFromTiming = (l: Pick<Lead, 'timing' | 'created_at'>) => {
  const months = l.timing === 'asap' ? 0 : l.timing === 'within_month' ? 1 : l.timing === 'one_three_months' ? 2 : null
  return months == null ? null : monthsAfter(l.created_at, months)
}

/** Verilen andan (Türkiye saatiyle) n ay sonrası, YYYY-AA-GG */
export const monthsAfter = (at: string, months: number) => {
  const [y, m, d] = new Date(at).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }).split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10)
}

// İşverenin bakıcı geçmişi: hiç olmadı ya da olduysa kaç bakıcı değiştirdi (web_leads ve employers aynı değerleri kullanır)
export const CAREGIVER_HISTORY: Record<string, Txt> = {
  never: { tr: 'Daha önce bakıcısı olmadı', en: 'No caregiver before' },
  '0': { tr: 'Bakıcısı oldu, hiç değiştirmedi', en: 'Had a caregiver, never changed' },
  '1': { tr: '1 bakıcı değiştirdi', en: 'Changed 1 caregiver' },
  '2': { tr: '2 bakıcı değiştirdi', en: 'Changed 2 caregivers' },
  '3': { tr: '3 bakıcı değiştirdi', en: 'Changed 3 caregivers' },
  '4': { tr: '4 bakıcı değiştirdi', en: 'Changed 4 caregivers' },
  '5+': { tr: '5 veya daha fazla bakıcı değiştirdi', en: 'Changed 5 or more caregivers' },
}
/** Sayı anahtarları JS'te öne geçtiği için sıra burada sabit */
export const CAREGIVER_HISTORY_KEYS = ['never', '0', '1', '2', '3', '4', '5+']

/** Evde şu an başka bakıcı var mı; sorulmadıysa null */
export const otherCaregiverText = (v: boolean | null | undefined): Txt | null =>
  v == null ? null : v ? { tr: 'Evde başka bakıcı var', en: 'Another caregiver at home' } : { tr: 'Evde başka bakıcı yok', en: 'No other caregiver at home' }

/** Gündüzlü çalışma saatleri: 06:00 - 23:30, yarım saat arayla */
export const WORK_HOURS = Array.from({ length: 36 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
/** "09:00–18:00"; gündüzlü değilse ya da saat yoksa null */
export const hoursText = (l: Pick<Lead, 'arrangement' | 'work_start' | 'work_end'>) =>
  l.arrangement === 'daytime' && l.work_start && l.work_end ? `${l.work_start}–${l.work_end}` : null

const PET: Record<string, Txt> = {
  cat: { tr: 'Kedi', en: 'Cat' },
  dog: { tr: 'Köpek', en: 'Dog' },
  other: { tr: 'Diğer', en: 'Other' },
}
export const PET_KEYS = ['none', ...Object.keys(PET)]
/** Evde evcil hayvan var mı; sorulmadıysa null */
export const hasPet = (l: Pick<Lead, 'pets'>) => (l.pets?.length ? l.pets.some(p => p !== 'none') : null)
export const petText = (l: Pick<Lead, 'pets'>): Txt | null => {
  const has = hasPet(l)
  if (has == null) return null
  if (!has) return { tr: 'Evcil hayvan yok', en: 'No pets' }
  const names = (k: keyof Txt) => l.pets!.filter(p => PET[p]).map(p => PET[p][k]).join(', ')
  return { tr: `Evcil hayvan: ${names('tr')}`, en: `Pets: ${names('en')}` }
}

export const PROGRAM_HOME_TYPES = ['1+1', '2+1', '3+1', '4+1', '5+1']
export const ANY = 'Fark etmez'

export const waLink = (phone: string) => {
  let d = phone.replace(/\D/g, '')
  if (d.startsWith('0')) d = '90' + d.slice(1)
  else if (d.length === 10) d = '90' + d
  return `https://wa.me/${d}`
}

export const redLines = (l: Lead) =>
  [l.no_smoking && 'Sigara içmesin', l.no_alcohol && 'Alkol kullanmasın', l.no_tattoo && 'Dövmesi olmasın', l.red_lines_other]
    .filter(Boolean) as string[]
