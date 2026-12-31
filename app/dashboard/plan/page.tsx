'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, Bell, CalendarClock, CalendarDays, Check, CircleCheck, Phone, PhoneCall, Undo2, X, type LucideIcon } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { buildEvents, fetchCalendarRaw, inPlan, PLAN_TYPES, type CalEvent, type CalType, type Raw } from '@/lib/calendar'
import { gcalSyncSoon } from '@/lib/gcal-client'
import { C, tx, daysUntil, fmtDate } from '@/components/ui'
import { ContactLine } from '@/components/ContactLine'
import { DateInput } from '@/components/DateInput'
import { notify } from '@/components/Dialogs'

type Task = CalEvent & { task: NonNullable<CalEvent['task']> }
type Patch = Record<string, string | boolean | null>

const ICON: Partial<Record<CalType, LucideIcon>> = { call: Phone, followup: PhoneCall, alert: Bell }
const readable = (color: string) => `color-mix(in srgb, ${color} 55%, var(--tx))`
const inDays = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** İş Planı: bugün kimin aranacağı. Tarihler talep ve yerleşme kartlarından gelir, ayrı bir tablo yoktur. */
export default function PlanPage() {
  const { lang, canSeeMoney } = useLang()
  const [raw, setRaw] = useState<Raw | null>(null)
  const [type, setType] = useState<CalType | ''>('')
  const [busy, setBusy] = useState<string | null>(null)
  const [moving, setMoving] = useState<string | null>(null)
  const [undo, setUndo] = useState<{ task: Task; patch: Patch; text: string } | null>(null)

  useEffect(() => {
    let alive = true
    fetchCalendarRaw(createClient()).then(r => { if (alive) setRaw(r) })
    return () => { alive = false }
  }, [])

  const tasks = useMemo(() => (raw ? buildEvents(raw, lang) : [])
    .filter((e): e is Task => inPlan(e) && !e.done && !!e.task)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '')), [raw, lang])
  const shown = type ? tasks.filter(t => t.type === type) : tasks

  const groups = [
    { key: 'late', label: tx(lang, 'Gecikenler', 'Overdue'), color: '#F4A6A6', icon: AlertCircle, rows: shown.filter(t => daysUntil(t.date)! < 0) },
    { key: 'today', label: tx(lang, 'Bugün', 'Today'), color: '#F6B896', icon: CircleCheck, rows: shown.filter(t => daysUntil(t.date) === 0) },
    { key: 'week', label: tx(lang, 'Önümüzdeki 7 gün', 'Next 7 days'), color: '#84D8CF', icon: CalendarDays, rows: shown.filter(t => { const d = daysUntil(t.date)!; return d > 0 && d <= 7 }) },
    { key: 'later', label: tx(lang, 'Daha sonra', 'Later'), color: '#A3C8F7', icon: CalendarClock, rows: shown.filter(t => daysUntil(t.date)! > 7) },
  ]

  /** Kaydı günceller; başarılıysa listeyi yeniler ve geri alma bilgisini tutar. */
  async function apply(t: Task, patch: Patch, back: { patch: Patch; text: string } | null) {
    if (busy) return
    setBusy(t.key)
    const sb = createClient()
    const { data, error } = await sb.from(t.task.table).update(patch).eq('id', t.task.id).select('id')
    if (error || !data?.length) {
      setBusy(null)
      return notify(error?.message ?? tx(lang, 'Kaydedilemedi.', 'Could not save.'))
    }
    setRaw(await fetchCalendarRaw(sb))
    setUndo(back && { task: t, ...back })
    setMoving(null)
    setBusy(null)
    if (t.type === 'alert') gcalSyncSoon()
  }

  function done(t: Task) {
    const text = `${t.task.name}, ${t.task.label}: ${tx(lang, 'yapıldı', 'done')}`
    // Alarmın "yapıldı" alanı yok: kapatmak tarihini temizler
    if (t.type === 'alert') return apply(t, { alert_date: null, alert_time: null }, { patch: { alert_date: t.date, alert_time: t.time ?? null }, text })
    return apply(t, { [t.task.doneField!]: true }, { patch: { [t.task.doneField!]: false }, text })
  }
  function move(t: Task, date: string) {
    if (!date || date === t.date) return setMoving(null)
    return apply(t, { [t.task.dateField!]: date }, { patch: { [t.task.dateField!]: t.date }, text: `${t.task.name}, ${t.task.label}: ${fmtDate(date)}` })
  }

  const when = (t: Task) => {
    const d = daysUntil(t.date)!
    if (d < 0) return tx(lang, `${-d} gün gecikti`, `${-d} days late`)
    if (d === 0) return tx(lang, 'bugün', 'today')
    return d === 1 ? tx(lang, 'yarın', 'tomorrow') : tx(lang, `${d} gün sonra`, `in ${d} days`)
  }
  const btn = 'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap disabled:opacity-50'

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl px-4 py-3 flex flex-wrap items-center gap-2" style={{ border: `1px solid ${C.border}` }}>
        <h2 className="text-lg font-bold mr-2" style={{ color: C.text }}>
          {tx(lang, 'İş Planı', 'Work Plan')} <span className="text-sm font-semibold" style={{ color: C.muted }}>({shown.length})</span>
        </h2>
        {PLAN_TYPES.map(p => (
          <button key={p.type} type="button" aria-pressed={type === p.type} onClick={() => setType(type === p.type ? '' : p.type)}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors"
            style={{ background: `color-mix(in srgb, ${p.color} ${type === p.type ? 38 : 10}%, transparent)`, color: type === p.type ? C.text : readable(p.color), border: `1px solid color-mix(in srgb, ${p.color} ${type === p.type ? 90 : 35}%, transparent)` }}>
            {lang === 'en' ? p.en : p.tr} <span className="text-[10px] font-bold opacity-80">{tasks.filter(t => t.type === p.type).length}</span>
          </button>
        ))}
      </div>

      {undo && (
        <div role="status" className="rounded-2xl px-4 py-2 flex items-center gap-3 text-sm" style={{ background: 'color-mix(in srgb, #A9DBA8 16%, transparent)', border: '1px solid color-mix(in srgb, #A9DBA8 45%, transparent)', color: C.text }}>
          <Check size={16} color={readable('#A9DBA8')} className="flex-shrink-0" />
          <span className="flex-1 min-w-0">{undo.text}</span>
          <button onClick={() => apply(undo.task, undo.patch, null)} disabled={!!busy} className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: C.brand }}>
            <Undo2 size={14} /> {tx(lang, 'Geri al', 'Undo')}
          </button>
          <button onClick={() => setUndo(null)} aria-label={tx(lang, 'Kapat', 'Close')}><X size={15} color={C.muted} /></button>
        </div>
      )}

      {!raw ? <p className="p-8 text-center text-sm" style={{ color: C.muted }}>{tx(lang, 'Yükleniyor...', 'Loading...')}</p> : groups.map(g => {
        if (!g.rows.length && g.key !== 'today') return null
        return (
          <section key={g.key}>
            <h3 className="flex items-center gap-2 px-2 pb-1.5 pt-1 text-sm font-bold" style={{ color: readable(g.color) }}>
              <g.icon size={16} /> {g.label} <span className="text-xs font-semibold" style={{ color: C.muted }}>{g.rows.length}</span>
            </h3>
            {!g.rows.length && (
              <p className="rounded-[1.25rem] px-4 py-3 text-sm" style={{ background: 'var(--row-card)', border: `1px solid ${C.border}`, color: C.muted }}>
                {tx(lang, 'Bugün için planlı iş yok.', 'Nothing planned for today.')}
              </p>
            )}
            <ul className="space-y-1">
              {g.rows.map(t => {
                const def = PLAN_TYPES.find(p => p.type === t.type)!
                const Icon = ICON[t.type] ?? Phone
                return (
                  <li key={t.key} className="rounded-[1.25rem] px-3 md:px-4 py-2 flex flex-wrap items-center gap-x-4 gap-y-1.5" style={{ background: 'var(--row-card)', border: `1px solid ${C.border}` }}>
                    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold md:w-36" style={{ background: `color-mix(in srgb, ${def.color} 18%, transparent)`, color: readable(def.color) }}>
                      <Icon size={13} className="flex-shrink-0" /> {t.task.label}
                    </span>
                    <span className="max-md:ml-auto max-md:text-right md:order-3 md:w-32 text-xs leading-tight" style={{ color: C.text }}>
                      <span className="block tabular-nums">{fmtDate(t.date)}{t.time ? ` ${t.time}` : ''}</span>
                      <span className="block" style={{ color: g.key === 'late' ? readable('#F4A6A6') : C.muted }}>{when(t)}</span>
                    </span>
                    <div className="max-md:w-full md:order-1 md:flex-1 min-w-0">
                      <Link href={`/dashboard/employers/${t.employerId}${t.task.table === 'requests' ? `#order-${t.task.id}` : ''}`}
                        className="text-sm font-semibold hover:underline" style={{ color: C.text }}>{t.task.name}</Link>
                      {t.task.info && (
                        <p className="text-xs" style={{ color: C.muted }}>{t.type === 'followup' ? `${tx(lang, 'Çalışan', 'Worker')}: ` : ''}{t.task.info}</p>
                      )}
                    </div>
                    <div className="max-md:w-full md:order-2 md:w-44"><ContactLine phone={t.task.phone} whatsapp={t.task.whatsapp} lang={lang} /></div>
                    <div className="max-md:w-full md:order-4 flex flex-wrap items-center justify-end gap-1.5 md:min-w-52">
                      {t.task.table === 'matches' && !canSeeMoney ? null : moving === t.key ? (
                        <>
                          <button className={btn} disabled={!!busy} style={{ background: 'var(--bg2)', color: C.text }} onClick={() => move(t, inDays(1))}>{tx(lang, 'Yarın', 'Tomorrow')}</button>
                          <button className={btn} disabled={!!busy} style={{ background: 'var(--bg2)', color: C.text }} onClick={() => move(t, inDays(7))}>{tx(lang, '1 hafta', '1 week')}</button>
                          <DateInput value={t.date} min={inDays(0)} onValueChange={v => move(t, v)} disabled={!!busy}
                            className="rounded-lg px-2 py-1 text-xs" style={{ background: 'var(--bg2)', border: `1px solid ${C.border}`, color: C.text }} />
                          <button onClick={() => setMoving(null)} aria-label={tx(lang, 'Vazgeç', 'Cancel')} className="p-1.5"><X size={15} color={C.muted} /></button>
                        </>
                      ) : (
                        <>
                          {t.task.dateField && (
                            <button className={btn} disabled={!!busy} style={{ background: 'var(--bg2)', color: C.text, border: `1px solid ${C.border}` }} onClick={() => setMoving(t.key)}>
                              <CalendarClock size={14} /> {tx(lang, 'Ertele', 'Postpone')}
                            </button>
                          )}
                          <button className={btn} disabled={!!busy} style={{ background: 'color-mix(in srgb, #A9DBA8 20%, transparent)', color: readable('#A9DBA8'), border: '1px solid color-mix(in srgb, #A9DBA8 50%, transparent)' }} onClick={() => done(t)}>
                            <Check size={14} /> {tx(lang, 'Yapıldı', 'Done')}
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
