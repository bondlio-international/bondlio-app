import { after } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { sendApplicationEmail } from '@/lib/lead-email'
import { type Application, APP_SKILLS, APP_CITIES, LEGAL, WORK, EXPERIENCE, AVAILABILITY } from '@/lib/web-applications'
import { reply, preflight, isAllowedOrigin, pick, text, bool, fromList, clientIp, ipHashOf, verifyTurnstile } from '@/lib/public-api'

/**
 * bondlio.com iş başvuru formu buraya gönderir.
 * Tek iş yapar: web_applications tablosuna yeni başvuru ekler. Okuma/listeleme/silme yok.
 * Koruma hızlı talep formuyla aynı: bondlio.com kaynağı, Turnstile, alan kontrolü, IP sınırı.
 */

const MAX_PER_IP_PER_HOUR = 5
const LANGS = ['tr', 'en', 'tl']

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
  const { data: lookups } = await db.from('lookups').select('type, name').in('type', ['nationalities', 'countries', 'languages'])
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
    message: text(body.message, 600) || null,
    page: text(body.page, 200) || null,
    ip_hash: ipHash,
  }).select('*').single()
  if (error || !app) return reply(origin, 500, { error: 'unavailable' })

  // Bilgi e-postası yanıttan sonra gider; başarısız olsa da başvuru kayıtlı kalır
  after(() => sendApplicationEmail(app as Application))

  return reply(origin, 201, { ok: true })
}
