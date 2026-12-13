import { createHash } from 'node:crypto'

/**
 * bondlio.com'daki formların (hızlı talep, iş başvurusu) ortak korumaları:
 * sadece bondlio.com kaynağı, Cloudflare Turnstile, alan temizliği, IP özeti.
 */

export const ALLOWED_ORIGINS = ['https://bondlio.com', 'https://www.bondlio.com']

export function cors(origin: string | null) {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

export function reply(origin: string | null, status: number, body: object) {
  return Response.json(body, { status, headers: cors(origin) })
}

export function preflight(request: Request) {
  return new Response(null, { status: 204, headers: cors(request.headers.get('origin')) })
}

export const isAllowedOrigin = (origin: string | null): origin is string =>
  !!origin && ALLOWED_ORIGINS.includes(origin)

export const pick = (value: unknown, allowed: string[]) =>
  typeof value === 'string' && allowed.includes(value) ? value : null
export const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''
export const bool = (value: unknown) => (typeof value === 'boolean' ? value : null)
/** İzin verilen değerleri tutar; gerisini atar. */
export const fromList = (value: unknown, allowed: Set<string>, max = 12) =>
  Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === 'string' && allowed.has(v)))].slice(0, max) : []

export function clientIp(request: Request) {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null
}

/** IP'nin kendisi saklanmaz; sadece saatlik sınır için tek yönlü özeti */
export function ipHashOf(ip: string | null) {
  return ip
    ? createHash('sha256').update(`${ip}:${process.env.SUPABASE_SECRET_KEY ?? ''}`).digest('hex').slice(0, 32)
    : null
}

export async function verifyTurnstile(token: string, ip: string | null) {
  const secret = process.env.TURNSTILE_SECRET_KEY
  if (!secret || !token) return false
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
