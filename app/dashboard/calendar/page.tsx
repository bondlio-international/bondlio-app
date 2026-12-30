'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import listPlugin from '@fullcalendar/react/list'
import classicThemePlugin from '@fullcalendar/react/themes/classic'
import trLocale from '@fullcalendar/react/locales/tr'
import type { EventInput } from '@fullcalendar/react'
import '@fullcalendar/react/skeleton.css'
import '@fullcalendar/react/themes/classic/theme.css'
import '@fullcalendar/react/themes/classic/palette.css'
import { RefreshCw, Bell, Rocket, ShieldCheck, Wallet, AlertCircle, type LucideIcon } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useLang } from '@/lib/LangContext'
import { fetchCalendarRaw, buildEvents, inCalendar, CALENDAR_TYPES as CAL_TYPES, type CalType, type CalEvent } from '@/lib/calendar'
import { gcalSyncNow } from '@/lib/gcal-client'
import { C, tx, Tip, daysUntil, fmtDate } from '@/components/ui'

// Olay türü ikonları (başlıktaki emoji yerine; Google Takvim'e giden başlık değişmez)
const TYPE_ICON: Record<string, LucideIcon> = { alert: Bell, start: Rocket, guarantee: ShieldCheck, installment: Wallet }
const noEmoji = (s: string) => s.replace(/^[\p{Extended_Pictographic}\uFE0F]+\s*/u, '')
// Pastel renk temaya göre okunur tona çekilir (koyuda açık, açık temada koyu yazı)
const readable = (color: string) => `color-mix(in srgb, ${color} 55%, var(--tx))`
function EvIcon({ type }: { type?: string }) {
  const I = type ? TYPE_ICON[type] : undefined
  const color = CAL_TYPES.find(c => c.type === type)?.color
  return I ? <I size={12} className="flex-shrink-0" color={color && readable(color)} /> : null
}

export default function CalendarPage() {
  const router = useRouter()
  const { lang, canSeeMoney } = useLang()
  const [raw, setRaw] = useState<Awaited<ReturnType<typeof fetchCalendarRaw>> | null>(null)
  const [types, setTypes] = useState<CalType[]>(CAL_TYPES.map(c => c.type))
  const [isPhone, setIsPhone] = useState(false)
  const [phoneMonth, setPhoneMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [sync, setSync] = useState<{ state: 'idle' | 'busy' | 'ok' | 'off' | 'error'; msg?: string }>({ state: 'idle' })

  useEffect(() => {
    let alive = true
    fetchCalendarRaw(createClient()).then(r => { if (alive) setRaw(r) })
    const fit = () => setIsPhone(window.innerWidth < 768)
    fit()
    window.addEventListener('resize', fit)
    return () => { alive = false; window.removeEventListener('resize', fit) }
  }, [])

  const all = useMemo<CalEvent[]>(() => (raw ? buildEvents(raw, lang).filter(inCalendar) : []), [raw, lang])
  const visibleTypes = CAL_TYPES.filter(c => !c.money || canSeeMoney)

  const events = useMemo<EventInput[]>(() => all
    .filter(e => types.includes(e.type) && (!e.money || canSeeMoney))
    .map(e => {
      const def = CAL_TYPES.find(c => c.type === e.type)!
      const overdue = (e.type === 'alert' || e.type === 'installment') && (daysUntil(e.date) ?? 0) < 0
      return {
        id: e.key,
        title: noEmoji(e.title),
        start: e.time ? `${e.date}T${e.time}` : e.date,
        allDay: !e.time,
        color: `color-mix(in srgb, ${def.color} 26%, var(--menu-bg))`,
        contrastColor: 'var(--tx)',
        extendedProps: { employerId: e.employerId, type: e.type, overdue, dot: def.color },
      }
    }), [all, types, canSeeMoney])

  const counts = useMemo(() => {
    const mine = all.filter(e => !e.money || canSeeMoney)
    return {
      overdue: mine.filter(e => (daysUntil(e.date) ?? 0) < 0 && e.type !== 'start' && e.type !== 'guarantee').length,
      today: mine.filter(e => daysUntil(e.date) === 0).length,
      week: mine.filter(e => { const d = daysUntil(e.date) ?? -1; return d >= 0 && d <= 7 }).length,
    }
  }, [all, canSeeMoney])

  async function syncNow() {
    setSync({ state: 'busy' })
    const r = await gcalSyncNow()
    if (r.status === 501) setSync({ state: 'off' })
    else if (!r.ok) setSync({ state: 'error', msg: String((r.data as { error?: string }).error ?? r.status) })
    else {
      const d = r.data as { created?: number; updated?: number; deleted?: number }
      setSync({ state: 'ok', msg: tx(lang, `${d.created ?? 0} yeni · ${d.updated ?? 0} güncel · ${d.deleted ?? 0} silindi`, `${d.created ?? 0} new · ${d.updated ?? 0} updated · ${d.deleted ?? 0} removed`) })
    }
  }

  const toggle = (t: CalType) => setTypes(cur => (cur.includes(t) ? cur.filter(x => x !== t) : [...cur, t]))

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl px-4 py-3 flex flex-wrap items-center gap-2" style={{ border: `1px solid ${C.border}` }}>
        <h2 className="text-lg font-bold mr-2" style={{ color: C.text }}>{tx(lang, 'Takvim', 'Calendar')}</h2>
        {counts.overdue > 0 && <span className="px-2 py-0.5 rounded-full text-xs font-bold" style={{ background: 'rgba(254,226,226,0.13)', color: '#dc8e8e' }}>{counts.overdue} {tx(lang, 'gecikmiş', 'overdue')}</span>}
        <span className="px-2 py-0.5 rounded-full text-xs font-semibold" style={{ background: 'rgba(255,237,213,0.13)', color: '#e1a086' }}>{counts.today} {tx(lang, 'bugün', 'today')}</span>
        <span className="px-2 py-0.5 rounded-full text-xs font-semibold" style={{ background: C.bg, color: C.text }}>{counts.week} {tx(lang, '7 gün içinde', 'next 7 days')}</span>
        <span className="flex-1" />
        {canSeeMoney && (
          <Tip label={tx(lang, 'Ortak Bondlio Google takvimini şimdi güncelle', 'Update the shared Bondlio Google calendar now')}>
            <button onClick={syncNow} disabled={sync.state === 'busy'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold"
              style={{ background: 'rgba(232,240,254,0.13)', color: '#8db9f4' }}>
              <RefreshCw size={13} className={sync.state === 'busy' ? 'animate-spin' : ''} /> Google Calendar
            </button>
          </Tip>
        )}
        {sync.state === 'ok' && <span className="text-xs" style={{ color: C.green }}>✓ {sync.msg}</span>}
        {sync.state === 'off' && <span className="text-xs" style={{ color: C.amber }}>{tx(lang, 'Google bağlantısı henüz kurulmadı (Kaynakları Yönet → Google Calendar)', 'Google not set up yet (Manage Resources → Google Calendar)')}</span>}
        {sync.state === 'error' && <span className="text-xs" style={{ color: C.red }}>{tx(lang, 'Google hatası', 'Google error')}: {sync.msg}</span>}
      </div>

      {/* Olay türü filtreleri */}
      <div className="flex flex-wrap gap-1.5">
        {visibleTypes.map(c => {
          const on = types.includes(c.type)
          return (
            <button key={c.type} onClick={() => toggle(c.type)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border"
              style={on ? { background: `color-mix(in srgb, ${c.color} 16%, transparent)`, color: readable(c.color), borderColor: `color-mix(in srgb, ${c.color} 60%, transparent)` } : { background: 'var(--card)', color: C.muted, borderColor: C.border }}>
              <span className="w-2 h-2 rounded-full" style={{ background: on ? c.color : 'rgba(255,255,255,0.22)' }} />
              {lang === 'en' ? c.en : c.tr}
            </button>
          )
        })}
        <span className="inline-flex items-center gap-1.5 px-2 text-xs" style={{ color: C.muted }}>
          <AlertCircle size={12} color={C.red} /> {tx(lang, 'günü geçti', 'overdue')}
        </span>
      </div>

      <div className="bg-white rounded-2xl p-2 md:p-4 bondlio-calendar" style={{ border: `1px solid ${C.border}` }}>
        {!raw ? <p className="p-8 text-center text-sm" style={{ color: C.muted }}>{tx(lang, 'Yükleniyor...', 'Loading...')}</p>
          : isPhone ? (
            // Telefonda: kendi ajanda listemiz (başlıklar alt satıra kayar, ekran dışına taşmaz)
            <PhoneAgenda events={events} lang={lang} month={phoneMonth} setMonth={setPhoneMonth}
              onOpen={id => router.push(`/dashboard/employers/${id}`)} />
          ) : (
            <FullCalendar
              plugins={[dayGridPlugin, timeGridPlugin, listPlugin, classicThemePlugin]}
              initialView="dayGridMonth"
              locale={lang === 'en' ? 'en-gb' : trLocale}
              firstDay={1}
              headerToolbar={{ start: 'prev,next today', center: 'title', end: 'dayGridMonth,timeGridWeek,listMonth' }}
              listDayAltFormat={({ date }) => fmtDate(date.marker.toISOString().slice(0, 10))}
              views={{ timeGridWeek: { dayHeaderFormat: ({ date }) => fmtDate(date.marker.toISOString().slice(0, 10)) } }}
              height="auto"
              // Daha alçak satırlar: geniş en/boy oranı + gün başına en fazla 3 olay (+n daha)
              aspectRatio={2.6}
              dayMaxEvents={3}
              events={events}
              eventContent={arg => (
                <span className="flex items-center gap-1 overflow-hidden px-0.5">
                  <EvIcon type={arg.event.extendedProps.type} />
                  {arg.event.extendedProps.overdue && <AlertCircle size={12} color={C.red} className="flex-shrink-0" />}
                  {arg.timeText && <b className="flex-shrink-0">{arg.timeText}</b>}
                  <span className="truncate">{arg.event.title}</span>
                </span>
              )}
              eventClick={info => { const id = info.event.extendedProps.employerId; if (id) router.push(`/dashboard/employers/${id}`) }}
            />
          )}
      </div>
      <p className="text-xs" style={{ color: C.muted }}>
        {tx(lang, 'Yapılacak aramalar İş Planı sayfasındadır. Olaya tıklayınca işveren kartı açılır. Tarihler talep ve yerleşme kartlarından değişir; takvim kendiliğinden güncellenir.',
          'Calls to make are on the Work Plan page. Click an event to open the employer card. Dates are edited in order and placement cards; the calendar follows.')}
      </p>
    </div>
  )
}

/** Telefon ajandası: seçili ayın olayları, gün başlıklarıyla; dokununca işveren kartı. */
function PhoneAgenda({ events, lang, month, setMonth, onOpen }: {
  events: EventInput[]; lang: string; month: string; setMonth: (m: string) => void; onOpen: (employerId: number) => void
}) {
  const [y, m] = month.split('-').map(Number)
  const shift = (n: number) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); setMonth(d.toISOString().slice(0, 7)) }
  const title = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(lang === 'en' ? 'en-GB' : 'tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const today = new Date().toISOString().slice(0, 10)
  const inMonth = events
    .filter(e => String(e.start).startsWith(month))
    .sort((a, b) => String(a.start).localeCompare(String(b.start)))
  const days = [...new Set(inMonth.map(e => String(e.start).slice(0, 10)))]
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <button onClick={() => shift(-1)} className="px-3 py-1.5 rounded-lg text-sm font-bold text-white" style={{ background: '#2C3E50' }}>‹</button>
        <button onClick={() => shift(1)} className="px-3 py-1.5 rounded-lg text-sm font-bold text-white" style={{ background: '#2C3E50' }}>›</button>
        <p className="flex-1 text-center font-bold capitalize" style={{ color: C.text }}>{title}</p>
        <button onClick={() => setMonth(today.slice(0, 7))} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.bg, color: C.text }}>
          {tx(lang, 'bugün', 'today')}
        </button>
      </div>
      {days.length === 0 && <p className="p-6 text-center text-sm" style={{ color: C.muted }}>{tx(lang, 'Bu ay olay yok.', 'No events this month.')}</p>}
      {days.map(d => (
        <div key={d} className="mb-1">
          <p className="px-2 py-1 text-xs font-bold rounded-md" style={{ background: d === today ? 'rgba(255,237,213,0.13)' : C.bg, color: d === today ? '#e1a086' : C.text }}>
            {fmtDate(d)}
          </p>
          {inMonth.filter(e => String(e.start).startsWith(d)).map(e => (
            <button key={String(e.id)} onClick={() => { const id = (e.extendedProps as { employerId?: number })?.employerId; if (id) onOpen(id) }}
              className="w-full flex items-start gap-2 px-2 py-2 text-left text-sm" style={{ borderBottom: `1px solid ${C.border}` }}>
              <span className="w-2.5 h-2.5 rounded-full mt-1 flex-shrink-0" style={{ background: (e.extendedProps as { dot?: string })?.dot }} />
              {!e.allDay && <span className="text-xs font-semibold mt-0.5 flex-shrink-0" style={{ color: C.text }}>{String(e.start).slice(11, 16)}</span>}
              <span className="flex-1 min-w-0 flex items-start gap-1.5" style={{ color: C.text }}><span className="mt-1"><EvIcon type={(e.extendedProps as { type?: string })?.type} /></span>{e.title}{(e.extendedProps as { overdue?: boolean })?.overdue && <AlertCircle size={13} color={C.red} className="mt-1 flex-shrink-0" />}</span>
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}
