// Bondlio takvim olayları — ayrı bir tablo yok; mevcut kayıtlardan üretilir.
// Aynı kod takvim sayfasında (tarayıcı) ve Google Calendar senkronunda (sunucu) kullanılır.
import type { SupabaseClient } from '@supabase/supabase-js'

export type CalType = 'call' | 'alert' | 'start' | 'followup' | 'guarantee' | 'installment'

export type CalEvent = {
  key: string                 // kalıcı anahtar (Google eşleştirmesi için)
  type: CalType
  title: string
  date: string                // YYYY-MM-DD
  time?: string | null        // HH:MM (varsa saatli olay)
  done?: boolean
  employerId: number | null
  money?: boolean             // sadece admin / personel görür
  /** İş Planı satırı için: adım adı, kişi, iletişim ve kayıttaki alan */
  task?: { label: string; name: string; info: string; phone: string | null; whatsapp: string | null; table: 'requests' | 'matches'; id: number; dateField?: string; doneField?: string }
}

/**
 * in: 'plan' → İş Planı sayfası (yapılacak aramalar), 'calendar' → takvim ve Google Takvim (önemli tarihler).
 * Alarmlar ikisinde de görünür. gcolor: Google Takvim'in hazır renk numarası.
 */
export const CAL_TYPES: { type: CalType; tr: string; en: string; color: string; gcolor: string; in: ('plan' | 'calendar')[]; money?: boolean }[] = [
  { type: 'call', tr: 'Satış aramaları', en: 'Sales calls', color: '#F6C48A', gcolor: '6', in: ['plan'] },
  { type: 'followup', tr: 'Yerleşme takibi', en: 'Placement follow-up', color: '#A9DBA8', gcolor: '9', in: ['plan'] },
  { type: 'alert', tr: 'Alarmlar', en: 'Alerts', color: '#F4A6A6', gcolor: '4', in: ['plan', 'calendar'] },           // Flamingo
  { type: 'start', tr: 'İstenen başlangıç', en: 'Wanted start', color: '#84D8CF', gcolor: '2', in: ['calendar'] },    // Sage
  { type: 'guarantee', tr: 'Garanti bitişi', en: 'Guarantee ends', color: '#A3C8F7', gcolor: '7', in: ['calendar'] }, // Peacock
  { type: 'installment', tr: 'Taksit vadeleri', en: 'Instalments due', color: '#CDB8F7', gcolor: '1', in: ['calendar'], money: true }, // Lavender
]
export const CALENDAR_TYPES = CAL_TYPES.filter(c => c.in.includes('calendar'))
export const PLAN_TYPES = CAL_TYPES.filter(c => c.in.includes('plan'))
const calendarSet = new Set(CALENDAR_TYPES.map(c => c.type))
const planSet = new Set(PLAN_TYPES.map(c => c.type))
export const inCalendar = (e: CalEvent) => calendarSet.has(e.type)
export const inPlan = (e: CalEvent) => planSet.has(e.type)

const t = (lang: string, tr: string, en: string) => (lang === 'en' ? en : tr)
const addDays = (d: string, n: number) => {
  const [y, m, day] = d.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10)
}
const addMonths = (d: string, n: number) => {
  const [y, m, day] = d.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n, day)).toISOString().slice(0, 10)
}

type Named = { name: string; name_en?: string | null }
type Person = { full_name: string; phone: string | null; whatsapp_phone: string | null }
export type Raw = {
  requests: {
    id: number; employer_id: number; service: string | null; stage: string | null; is_active: boolean | null
    followup_1: string | null; followup_2: string | null; followup_3: string | null
    followup_1_done: boolean | null; followup_2_done: boolean | null; followup_3_done: boolean | null
    alert_date: string | null; alert_time: string | null; desired_start: string | null
    employers: Person | null
  }[]
  matches: {
    id: number; employer_id: number | null; start_date: string | null; is_active: boolean | null
    followup_week1: boolean | null; followup_month1: boolean | null; followup_month3: boolean | null
    employers: Person | null; candidates: { full_name: string } | null
  }[]
  installments: { id: number; match_id: number; seq: number; amount: number; currency: string; due_date: string | null; paid: boolean }[]
  services: Named[]
}

const CLOSED = ['Yerleşti', 'Anlaşamadılar', 'Vazgeçti']

/** Load everything the calendar needs (RLS decides whether instalments come back). */
export async function fetchCalendarRaw(sb: SupabaseClient): Promise<Raw> {
  const [{ data: r }, { data: m }, { data: i }, { data: s }] = await Promise.all([
    sb.from('requests').select('id, employer_id, service, stage, is_active, followup_1, followup_2, followup_3, followup_1_done, followup_2_done, followup_3_done, alert_date, alert_time, desired_start, employers(full_name, phone, whatsapp_phone)'),
    sb.from('matches').select('id, employer_id, start_date, is_active, followup_week1, followup_month1, followup_month3, employers(full_name, phone, whatsapp_phone), candidates(full_name)'),
    sb.from('installments').select('id, match_id, seq, amount, currency, due_date, paid'),
    sb.from('lookups').select('name, name_en').eq('type', 'services'),
  ])
  return { requests: (r ?? []) as unknown as Raw['requests'], matches: (m ?? []) as unknown as Raw['matches'], installments: (i ?? []) as Raw['installments'], services: (s ?? []) as Named[] }
}

export function buildEvents(raw: Raw, lang: string): CalEvent[] {
  const svc = (n: string | null) => {
    if (!n) return ''
    const f = raw.services.find(x => x.name === n)
    return lang === 'en' ? f?.name_en || n : n
  }
  const out: CalEvent[] = []
  for (const r of raw.requests) {
    const emp = r.employers?.full_name ?? '—'
    const contact = { name: emp, info: svc(r.service), phone: r.employers?.phone ?? null, whatsapp: r.employers?.whatsapp_phone ?? null, table: 'requests' as const, id: r.id }
    const open = r.is_active !== false && !CLOSED.includes(r.stage ?? '')
    ;([1, 2, 3] as const).forEach(n => {
      const d = r[`followup_${n}`]
      if (!d) return
      const done = !!r[`followup_${n}_done`]
      if (!open && !done) return
      out.push({ key: `call:${r.id}:${n}`, type: 'call', date: d, done, employerId: r.employer_id,
        task: { ...contact, label: t(lang, `${n}. arama`, `Call ${n}`), dateField: `followup_${n}`, doneField: `followup_${n}_done` },
        title: `📞 ${t(lang, `${n}. arama`, `Call ${n}`)}: ${emp}${r.service ? ` — ${svc(r.service)}` : ''}` })
    })
    if (r.alert_date && open) {
      out.push({ key: `alert:${r.id}`, type: 'alert', date: r.alert_date, time: r.alert_time?.slice(0, 5) ?? null, employerId: r.employer_id,
        task: { ...contact, label: t(lang, 'Alarm', 'Alert'), dateField: 'alert_date' },
        title: `🔔 ${t(lang, 'Alarm', 'Alert')}: ${emp}${r.service ? ` — ${svc(r.service)}` : ''}` })
    }
    if (r.desired_start && open) {
      out.push({ key: `start:${r.id}`, type: 'start', date: r.desired_start, employerId: r.employer_id,
        title: `🚀 ${t(lang, 'İstenen başlangıç', 'Wanted start')}: ${emp}${r.service ? ` — ${svc(r.service)}` : ''}` })
    }
  }
  // Çok eski, hiç işaretlenmemiş takip aramaları takvimi doldurmasın: son 45 gün + gelecek
  const cutoff = addDays(new Date().toISOString().slice(0, 10), -45)
  for (const m of raw.matches) {
    if (!m.start_date || !m.is_active) continue
    const who = `${m.employers?.full_name ?? '—'} → ${m.candidates?.full_name ?? '—'}`
    const steps = [
      { f: m.followup_week1, field: 'followup_week1', d: addDays(m.start_date, 7), tr: '1. hafta takibi', en: 'Week 1 follow-up', k: 'w1' },
      { f: m.followup_month1, field: 'followup_month1', d: addMonths(m.start_date, 1), tr: '1. ay takibi', en: 'Month 1 follow-up', k: 'm1' },
      { f: m.followup_month3, field: 'followup_month3', d: addMonths(m.start_date, 3), tr: '3. ay takibi', en: 'Month 3 follow-up', k: 'm3' },
    ]
    for (const st of steps) {
      if (st.f || st.d < cutoff) continue
      out.push({ key: `followup:${m.id}:${st.k}`, type: 'followup', date: st.d, employerId: m.employer_id,
        task: { label: t(lang, st.tr, st.en), name: m.employers?.full_name ?? '—', info: m.candidates?.full_name ?? '', phone: m.employers?.phone ?? null, whatsapp: m.employers?.whatsapp_phone ?? null, table: 'matches', id: m.id, doneField: st.field },
        title: `📞 ${t(lang, st.tr, st.en)}: ${who}` })
    }
    out.push({ key: `guarantee:${m.id}`, type: 'guarantee', date: addMonths(m.start_date, 3), employerId: m.employer_id,
      title: `🛡 ${t(lang, 'Garanti bitiyor', 'Guarantee ends')}: ${who}` })
  }
  const byMatch = new Map(raw.matches.map(m => [m.id, m]))
  for (const i of raw.installments) {
    if (!i.due_date || i.paid) continue
    const m = byMatch.get(i.match_id)
    out.push({ key: `installment:${i.id}`, type: 'installment', date: i.due_date, employerId: m?.employer_id ?? null, money: true,
      title: `💰 ${t(lang, `${i.seq}. taksit`, `Instalment ${i.seq}`)}: ${m?.employers?.full_name ?? '—'} — ${Number(i.amount).toLocaleString('tr-TR')} ${i.currency}` })
  }
  return out
}
