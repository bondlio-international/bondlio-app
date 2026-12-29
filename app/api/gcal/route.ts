import { deleteEvent, gcalConfigured, listEvents, upsertEvent, type GEvent } from '@/lib/google-calendar'
import { supabaseServer } from '@/lib/supabase/server'
import { buildEvents, fetchCalendarRaw, CAL_TYPES, inCalendar, type CalEvent } from '@/lib/calendar'

/**
 * Google Calendar senkronu — panel asıl kaynak, ortak "Bondlio" Google takvimi onun aynası.
 * Bondlio olayları ayrı tabloda tutulmaz; her senkronda kayıtlardan yeniden üretilir ve
 * Google'daki "bondlio" etiketli olaylarla karşılaştırılır (ekle / güncelle / sil).
 *
 * POST { action: 'status' }  → { configured }
 * POST { action: 'syncAll' } → { created, updated, deleted }   (sadece admin / personel)
 */

const WINDOW_PAST_DAYS = 30
const WINDOW_FUTURE_DAYS = 400

const iso = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (d: string, n: number) => {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10)
}
const addMinutes = (date: string, time: string, n: number) => {
  const [h, mi] = time.split(':').map(Number)
  const total = h * 60 + mi + n
  const day = Math.floor(total / 1440)
  const rest = ((total % 1440) + 1440) % 1440
  return `${addDays(date, day)}T${String(Math.floor(rest / 60)).padStart(2, '0')}:${String(rest % 60).padStart(2, '0')}:00`
}

const TZ = 'Europe/Istanbul'

function body(e: CalEvent, origin: string) {
  const def = CAL_TYPES.find(c => c.type === e.type)!
  const timed = !!e.time
  return {
    summary: (e.done ? '✓ ' : '') + e.title,
    description: e.employerId ? `${origin}/dashboard/employers/${e.employerId}` : origin,
    start: timed ? { dateTime: `${e.date}T${e.time}:00`, timeZone: TZ } : { date: e.date },
    end: timed ? { dateTime: addMinutes(e.date, e.time!, 30), timeZone: TZ } : { date: addDays(e.date, 1) },
    colorId: e.done ? '10' : def.gcolor,   // 10 = Basil (yeşil)
    // Saatli olay: 30 dk önce · Tüm gün: bir önceki gün 09:00 (15 saat önce)
    reminders: { useDefault: false, overrides: e.done ? [] : [{ method: 'popup', minutes: timed ? 30 : 15 * 60 }] },
    extendedProperties: { private: { bondlio: '1', bondlioKey: e.key } },
  }
}

/** Same content already in Google? (avoid needless PATCH calls) */
function same(g: GEvent, b: ReturnType<typeof body>) {
  const gs = g.start.date ?? g.start.dateTime?.slice(0, 19)
  const bs = 'date' in b.start ? b.start.date : b.start.dateTime
  return g.summary === b.summary && (g.colorId ?? '') === b.colorId && gs === bs && (g.description ?? '') === b.description
}

export async function POST(request: Request) {
  const sb = await supabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 })

  const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>
  if (payload.action === 'status') return Response.json({ configured: gcalConfigured() })
  if (!gcalConfigured()) return Response.json({ error: 'not_configured' }, { status: 501 })

  // Taksitler RLS ile sadece admin / personele döner. Agent tetiklerse Google'daki taksit olayları
  // silinmesin diye senkronu sadece bu roller çalıştırır.
  const { data: profile } = await sb.from('profiles').select('user_role').eq('id', user.id).single()
  if (!['admin', 'staff'].includes(String(profile?.user_role))) return Response.json({ error: 'forbidden' }, { status: 403 })

  if (payload.action !== 'syncAll') return Response.json({ error: 'unknown action' }, { status: 400 })

  try {
    const origin = new URL(request.url).origin
    const from = addDays(iso(new Date()), -WINDOW_PAST_DAYS)
    const to = addDays(iso(new Date()), WINDOW_FUTURE_DAYS)
    const lang = payload.lang === 'en' ? 'en' : 'tr'

    const wanted = buildEvents(await fetchCalendarRaw(sb), lang).filter(e => inCalendar(e) && e.date >= from && e.date <= to)
    const existing = await listEvents(`${from}T00:00:00Z`, `${to}T23:59:59Z`, 'bondlio=1')
    const byKey = new Map(existing.map(g => [g.extendedProperties?.private?.bondlioKey ?? '', g]))

    let created = 0, updated = 0, deleted = 0
    const keep = new Set<string>()
    for (const e of wanted) {
      keep.add(e.key)
      const g = byKey.get(e.key)
      const b = body(e, origin)
      if (!g) { await upsertEvent(null, b); created++ }
      else if (!same(g, b)) { await upsertEvent(g.id, b); updated++ }
    }
    for (const g of existing) {
      const k = g.extendedProperties?.private?.bondlioKey
      if (!k || !keep.has(k)) { await deleteEvent(g.id); deleted++ }
    }
    return Response.json({ created, updated, deleted, total: wanted.length })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 })
  }
}
