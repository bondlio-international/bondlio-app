import { after } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { sendApplicationEmail } from '@/lib/lead-email'
import {
  type Application, APP_SKILLS, APP_CITIES, LEGAL, WORK, EXPERIENCE, AVAILABILITY, WORK_COUNTRIES, EMPLOYER_COUNTS, AGE_GROUPS,
  SALARY_CURRENCIES,
} from '@/lib/web-applications'
import { reply, preflight, isAllowedOrigin, pick, text, bool, fromList, clientIp, ipHashOf, verifyTurnstile } from '@/lib/public-api'

/**
 * bondlio.com iş başvuru formu buraya gönderir.
 * Tek iş yapar: web_applications tablosuna yeni başvuru ekler. Okuma/listeleme/silme yok.
 * Koruma hızlı talep formuyla aynı: bondlio.com kaynağı, Turnstile, alan kontrolü, IP sınırı.
 */

const MAX_PER_IP_PER_HOUR = 5
const LANGS = ['tr', 'en', 'tl']

/** "YYYY-MM", son 40 yıl ve gelecek değil */
function yearMonth(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) return null
  const [y, m] = value.split('-').map(Number)
  const now = new Date()
  if (m < 1 || m > 12 || y < now.getFullYear() - 40 || y * 12 + m > now.getFullYear() * 12 + now.getMonth() + 1) return null
  return value
}
function birthDate(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const d = new Date(value + 'T00:00:00Z')
  if (Number.isNaN(d.getTime()) || value < '1950-01-01' || value > '2010-12-31') return null
  return value
}
function intIn(value: unknown, min: number, max: number) {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
  return Number.isInteger(n) && n >= min && n <= max ? n : null
}

export async function OPTIONS(request: Request) {
  return preflight(request)
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (!isAllowedOrigin(origin)) return reply(origin, 403, { error: 'forbidden' })

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return reply(origin, 400, { error: 'invalid' })
  }

  const db = supabaseAdmin()
  if (!db) return reply(origin, 503, { error: 'unavailable' })

  // Uyruk, ülke ve diller programın kendi listelerinden doğrulanır
  const { data: lookups } = await db.from('lookups').select('type, name').in('type', ['nationalities', 'countries', 'languages', 'religions'])
  const list = (type: string) => new Set((lookups ?? []).filter(l => l.type === type).map(l => l.name))

  const fullName = text(body.full_name, 80)
  const phone = text(body.phone, 24)
  const digits = phone.replace(/\D/g, '')
  const nationality = pick(body.nationality, [...list('nationalities')])
  const inTurkey = bool(body.in_turkey)
  const currentCity = inTurkey ? pick(body.current_city, APP_CITIES) : null
  const currentCountry = inTurkey === false ? pick(body.current_country, [...list('countries')].filter(c => c !== 'Türkiye')) : null
  const email = text(body.email, 120)
  if (fullName.length < 2 || digits.length < 7 || digits.length > 15 || !nationality || inTurkey == null
    || (inTurkey && !currentCity) || (inTurkey === false && !currentCountry)
    || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return reply(origin, 400, { error: 'invalid' })
  }

  const ip = clientIp(request)
  if (!(await verifyTurnstile(text(body.turnstileToken, 2048), ip))) {
    return reply(origin, 403, { error: 'verification' })
  }

  const ipHash = ipHashOf(ip)
  if (ipHash) {
    const since = new Date(Date.now() - 3600_000).toISOString()
    const { count } = await db.from('web_applications').select('id', { count: 'exact', head: true })
      .eq('ip_hash', ipHash).gte('created_at', since)
    if ((count ?? 0) >= MAX_PER_IP_PER_HOUR) return reply(origin, 429, { error: 'rate_limited' })
  }

  const { data: app, error } = await db.from('web_applications').insert({
    lang: pick(body.lang, LANGS),
    full_name: fullName,
    phone,
    email: email || null,
    nationality,
    in_turkey: inTurkey,
    current_city: currentCity,
    current_country: currentCountry,
    legal_status: inTurkey ? pick(body.legal_status, Object.keys(LEGAL)) : null,
    work_type: pick(body.work_type, Object.keys(WORK)),
    skills: fromList(body.skills, new Set(APP_SKILLS)),
    languages: fromList(body.languages, list('languages')),
    experience: pick(body.experience, Object.keys(EXPERIENCE)),
    availability: pick(body.availability, Object.keys(AVAILABILITY)),
    smokes: bool(body.smokes),
    drinks: bool(body.drinks),
    tattoo: bool(body.tattoo),
    can_swim: bool(body.can_swim),
    married: bool(body.married),
    message: text(body.message, 600) || null,
    employer_count: pick(body.employer_count, EMPLOYER_COUNTS),
    work_countries: fromList(body.work_countries, new Set(WORK_COUNTRIES)),
    age_groups: fromList(body.age_groups, new Set(Object.keys(AGE_GROUPS))),
    has_reference: bool(body.has_reference),
    reference_name: bool(body.has_reference) ? text(body.reference_name, 80) || null : null,
    reference_contact: bool(body.has_reference) ? text(body.reference_contact, 80) || null : null,
    turkey_arrival: inTurkey ? yearMonth(body.turkey_arrival) : null,
    current_district: inTurkey ? text(body.current_district, 60) || null : null,
    birth_date: birthDate(body.birth_date),
    religion: pick(body.religion, [...list('religions')]),
    // Onay anını sunucu yazar; formdan yalnızca kutunun işaretli olduğu gelir
    religion_consent_at: body.religion && body.religion_consent === true ? new Date().toISOString() : null,
    expected_salary: intIn(body.expected_salary, 1, 999999),
    salary_currency: intIn(body.expected_salary, 1, 999999) ? pick(body.salary_currency, SALARY_CURRENCIES) : null,
    num_children: intIn(body.num_children, 0, 15),
    children_ages: (intIn(body.num_children, 1, 15) && text(body.children_ages, 80)) || null,
    ok_to_relocate: bool(body.ok_to_relocate),
    pet_ok: bool(body.pet_ok),
    page: text(body.page, 200) || null,
    ip_hash: ipHash,
  }).select('*').single()
  if (error || !app) return reply(origin, 500, { error: 'unavailable' })

  // Bilgi e-postası yanıttan sonra gider; başarısız olsa da başvuru kayıtlı kalır
  after(() => sendApplicationEmail(app as Application))

  return reply(origin, 201, { ok: true })
}
