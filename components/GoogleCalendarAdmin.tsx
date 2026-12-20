'use client'

import { useEffect, useState } from 'react'
import { CalendarCheck, RefreshCw, CheckCircle2, AlertTriangle } from 'lucide-react'
import { gcal, gcalSyncNow } from '@/lib/gcal-client'
import { C, tx } from '@/components/ui'

/** Admin → Google Calendar: bağlantı durumu, kurulum adımları, elle senkron. */
export function GoogleCalendarAdmin({ lang }: { lang: string }) {
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    gcal<{ configured: boolean }>({ action: 'status' }).then(r => { if (alive) setConfigured(!!r.data.configured) })
    return () => { alive = false }
  }, [])

  async function sync() {
    setBusy(true); setResult(null)
    const r = await gcalSyncNow()
    setBusy(false)
    const d = r.data as { created?: number; updated?: number; deleted?: number; total?: number; error?: string }
    setResult(r.ok
      ? tx(lang, `✓ ${d.total} olay · ${d.created} yeni · ${d.updated} güncellendi · ${d.deleted} silindi`, `✓ ${d.total} events · ${d.created} new · ${d.updated} updated · ${d.deleted} removed`)
      : `✗ ${d.error ?? r.status}`)
  }

  const steps = lang === 'en' ? [
    'In Google Calendar create a calendar named "Bondlio" (shared with the team).',
    'Use the same Google Cloud service account as SMT, or create one (IAM → Service accounts → Keys → JSON).',
    'Calendar settings → "Share with specific people" → add the service-account email with "Make changes to events".',
    'Calendar settings → "Integrate calendar" → copy the Calendar ID.',
    'Vercel → bondlio project → Settings → Environment Variables: GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, GOOGLE_CALENDAR_ID → Redeploy.',
  ] : [
    'Google Takvim\'de "Bondlio" adında bir takvim oluşturun (ekiple paylaşılan).',
    'SMT\'de kullandığımız Google Cloud servis hesabını kullanın ya da yenisini açın (IAM → Service accounts → Keys → JSON).',
    'Takvim ayarları → "Belirli kişilerle paylaş" → servis hesabının e-postasını "Etkinliklerde değişiklik yapma" yetkisiyle ekleyin.',
    'Takvim ayarları → "Takvimi entegre et" → Takvim kimliğini (Calendar ID) kopyalayın.',
    'Vercel → bondlio projesi → Settings → Environment Variables: GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, GOOGLE_CALENDAR_ID → Redeploy.',
  ]

  return (
    <div className="bg-white rounded-2xl" style={{ border: `1px solid ${C.border}` }}>
      <div className="px-4 py-3 flex flex-wrap items-center gap-2" style={{ borderBottom: `1px solid ${C.border}`, background: 'rgba(232,240,254,0.13)' }}>
        <CalendarCheck size={16} color="#8db9f4" />
        <p className="text-sm font-semibold flex-1" style={{ color: C.text }}>Google Calendar</p>
        {configured === null ? <span className="text-xs" style={{ color: C.muted }}>…</span>
          : configured
            ? <span className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: C.green }}><CheckCircle2 size={13} /> {tx(lang, 'Bağlı', 'Connected')}</span>
            : <span className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: C.amber }}><AlertTriangle size={13} /> {tx(lang, 'Kurulmadı', 'Not set up')}</span>}
      </div>
      <div className="p-4 space-y-3 text-sm" style={{ color: C.text }}>
        <p>{tx(lang,
          'Panel asıl kaynaktır; ortak "Bondlio" Google takvimi onun aynasıdır. Satış aramaları, alarmlar, istenen başlangıçlar, yerleşme takipleri, garanti bitişleri ve taksit vadeleri oraya yazılır; telefonunuza Google bildirimi gelir (saatli olaylarda 30 dk önce, diğerlerinde bir gün önce 09:00).',
          'The panel is the source of truth; the shared "Bondlio" Google calendar mirrors it. Sales calls, alerts, wanted starts, placement follow-ups, guarantee ends and instalments are written there and Google notifies your phone (30 min before timed events, 09:00 the day before others).')}</p>
        {configured === false && (
          <ol className="list-decimal pl-5 space-y-1 text-xs" style={{ color: 'var(--muted2)' }}>
            {steps.map(s => <li key={s}>{s}</li>)}
          </ol>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={sync} disabled={!configured || busy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-40"
            style={{ background: '#8db9f4' }}>
            <RefreshCw size={14} className={busy ? 'animate-spin' : ''} /> {tx(lang, 'Şimdi senkronize et', 'Sync now')}
          </button>
          {result && <span className="text-xs" style={{ color: result.startsWith('✓') ? C.green : C.red }}>{result}</span>}
        </div>
        <p className="text-xs" style={{ color: C.muted }}>{tx(lang,
          'Talep ve yerleşme kartlarında bir tarih değiştiğinde senkron kendiliğinden birkaç saniye içinde çalışır.',
          'Whenever a date changes in an order or placement card, sync runs automatically within seconds.')}</p>
      </div>
    </div>
  )
}
