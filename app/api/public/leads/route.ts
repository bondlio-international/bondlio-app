import { createHash } from 'node:crypto'
import { supabaseAdmin } from '@/lib/supabase/admin'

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

  const { error } = await db.from('web_leads').insert({
    who,
    arrangement: pick(body.arrangement, ARRANGEMENT),
    condition: pick(body.condition, CONDITION),
    frequency: pick(body.frequency, FREQUENCY),
    timing: pick(body.timing, TIMING),
    city,
    name,
    phone,
    page: text(body.page, 200) || null,
    ip_hash: ipHash,
  })
  if (error) return reply(origin, 500, { error: 'unavailable' })

  return reply(origin, 201, { ok: true })
}
