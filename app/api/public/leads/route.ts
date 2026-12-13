import { createHash } from 'node:crypto'
import { after } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { sendLeadEmail } from '@/lib/lead-email'
import type { Lead } from '@/lib/web-leads'

/**
 * bondlio.com hızlı talep formu buraya gönderir.
 * Tek iş yapar: web_leads tablosuna yeni talep ekler. Okuma/listeleme/silme yok.
 * Koruma: sadece bondlio.com kaynağı, Cloudflare Turnstile, alan kontrolü,
 * IP başına saatlik sınır. Gizli anahtarlar sadece Vercel ortamında durur.
 */

const ALLOWED_ORIGINS = ['https://bondlio.com', 'https://www.bondlio.com']
const MAX_PER_IP_PER_HOUR = 5

const WHO = ['baby', 'child', 'elderly', 'cleaning']
const ARRANGEMENT = ['live_in', 'daytime', 'undecided']
const CONDITION = ['independent', 'partial', 'full']
const FREQUENCY = ['weekly', 'few_days', 'daily']
const TIMING = ['asap', 'within_month', 'one_three_months', 'researching']
const CITIES = ['İstanbul', 'Ankara', 'İzmir', 'Antalya', 'Bursa', 'Diğer']
const HOME_TYPES = ['Apartman', 'Villa', 'Ofis']
const HOME_ROOMS = ['1+1', '2+1', '3+1', '4+1', '5+1', '6+1 ve üzeri']
const ANY = 'Fark etmez'
const MAIN_TASKS: Record<string, string[]> = {
  baby: ['newborn', 'care', 'care_house', 'house_only'],
  child: ['care', 'care_house', 'care_english', 'house_only'],
  elderly: ['elderly_care', 'patient_care', 'elderly_care_house', 'house_only'],
  cleaning: [],
}

function cors(origin: string | null) {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function reply(origin: string | null, status: number, body: object) {
  return Response.json(body, { status, headers: cors(origin) })
}

export async function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: cors(request.headers.get('origin')) })
}

const pick = (value: unknown, allowed: string[]) =>
  typeof value === 'string' && allowed.includes(value) ? value : null
const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''
const bool = (value: unknown) => (typeof value === 'boolean' ? value : null)
/** Programdaki listelerde (lookups) olan değerleri tutar; gerisini atar. */
const fromList = (value: unknown, allowed: Set<string>, max = 12) =>
  Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === 'string' && allowed.has(v)))].slice(0, max) : []

async function verifyTurnstile(token: string, ip: string | null) {
  const secret = process.env.TURNSTILE_SECRET_KEY
  if (!secret) return false
  const form = new URLSearchParams({ secret, response: token })
  if (ip) form.set('remoteip', ip)
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(8000),
    })
    const data = await res.json()
    return data.success === true
  } catch {
    return false
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) {
    return reply(origin, 403, { error: 'forbidden' })
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return reply(origin, 400, { error: 'invalid' })
  }

  const who = pick(body.who, WHO)
  const city = pick(body.city, CITIES)
  const name = text(body.name, 80)
  const phone = text(body.phone, 20)
  const digits = phone.replace(/\D/g, '')
  if (!who || !city || name.length < 2 || digits.length < 10 || digits.length > 13) {
    return reply(origin, 400, { error: 'invalid' })
  }

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null
  const token = text(body.turnstileToken, 2048)
  if (!token || !(await verifyTurnstile(token, ip))) {
    return reply(origin, 403, { error: 'verification' })
  }

  const db = supabaseAdmin()
  if (!db) return reply(origin, 503, { error: 'unavailable' })

  const ipHash = ip
    ? createHash('sha256').update(`${ip}:${process.env.SUPABASE_SECRET_KEY ?? ''}`).digest('hex').slice(0, 32)
    : null
  if (ipHash) {
    const since = new Date(Date.now() - 3600_000).toISOString()
    const { count } = await db
      .from('web_leads')
      .select('id', { count: 'exact', head: true })
      .eq('ip_hash', ipHash)
      .gte('created_at', since)
    if ((count ?? 0) >= MAX_PER_IP_PER_HOUR) return reply(origin, 429, { error: 'rate_limited' })
  }

  // Seçenekler programın kendi listelerinden doğrulanır (hizmet, uyruk, dil)
  const { data: lookups } = await db.from('lookups').select('type, name').in('type', ['services', 'nationalities', 'languages'])
  const list = (type: string) => new Set((lookups ?? []).filter(l => l.type === type).map(l => l.name))
  const services = list('services')
  const nationalities = list('nationalities')
  nationalities.add(ANY)
  const languages = list('languages')

  const { data: lead, error } = await db.from('web_leads').insert({
    who,
    arrangement: pick(body.arrangement, ARRANGEMENT),
    condition: pick(body.condition, CONDITION),
    frequency: pick(body.frequency, FREQUENCY),
    timing: pick(body.timing, TIMING),
    city,
    name,
    phone,
    page: text(body.page, 200) || null,
    district: text(body.district, 60) || null,
    message: text(body.message, 600) || null,
    main_tasks: fromList(body.main_tasks, new Set(MAIN_TASKS[who])),
    extra_services: fromList(body.extra_services, services),
    private_room: bool(body.private_room),
    no_smoking: bool(body.no_smoking),
    no_alcohol: bool(body.no_alcohol),
    no_tattoo: bool(body.no_tattoo),
    red_lines_other: text(body.red_lines_other, 200) || null,
    nationality_pref: fromList(body.nationality_pref, nationalities),
    language_pref: fromList(body.language_pref, languages),
    home_type: pick(body.home_type, HOME_TYPES),
    home_rooms: pick(body.home_rooms, HOME_ROOMS),
    ip_hash: ipHash,
  }).select('*').single()
  if (error || !lead) return reply(origin, 500, { error: 'unavailable' })

  // Bilgi e-postası yanıt gönderildikten sonra gider; ziyaretçi beklemez, hata talebi etkilemez
  after(() => sendLeadEmail(lead as Lead))

  return reply(origin, 201, { ok: true })
}
