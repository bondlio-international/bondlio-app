'use client'

// Talebin durumu: kartta yalnız bilgi olarak yazar, değişiklik talep düzenleme formundan yapılır.

import { C, PASSIVE, Pill, REQ_DONE, REQ_LOST, tx } from '@/components/ui'
import { Knob } from '@/components/FormParts'
import { showName } from '@/lib/i18n'
import type { useLookups } from '@/lib/useLookups'

export type Outcome = 'active' | 'passive' | 'won' | 'lost'
const OUTCOMES: { key: Outcome; tr: string; en: string; color: string }[] = [
  { key: 'active', tr: 'Aktif talep', en: 'Active order', color: '#87bbb7' },
  { key: 'passive', tr: 'Pasif talep', en: 'Inactive order', color: PASSIVE },
  { key: 'won', tr: 'Kazanıldı', en: 'Closed Won', color: '#8bd1a5' },
  { key: 'lost', tr: 'Kaybedildi', en: 'Closed Lost', color: '#e0a3a5' },
]

export const outcomeOf = (r: { stage: string | null; is_active?: boolean | null }): Outcome =>
  r.stage === REQ_DONE ? 'won' : REQ_LOST.includes(r.stage ?? '') ? 'lost' : r.is_active === false ? 'passive' : 'active'

/** Kartta maaşın yanındaki bilgi etiketi (basılmaz) */
export function OutcomePill({ job, lang }: { job: { stage: string | null; is_active?: boolean | null }; lang: string }) {
  const o = OUTCOMES.find(x => x.key === outcomeOf(job))!
  return <Pill color={o.color}>{tx(lang, o.tr, o.en)}</Pill>
}

/** Form başlığı: Aktif/Pasif anahtarı, yanında sonuç (Devam / Kazanıldı / Kaybedildi). Kaybedildi seçilince nedeni de çıkar. */
export function OutcomePicker({ value, wasWon, openStage, lookups, lang, onChange }: {
  value: { stage: string; is_active: boolean }
  /** Kayıtta zaten kazanılmış */
  wasWon: boolean
  /** Kapanmış talep geri açılınca döneceği aşama */
  openStage: string
  lookups: ReturnType<typeof useLookups>['lookups']; lang: string
  onChange: (v: { stage: string; is_active: boolean }) => void
}) {
  const result = value.stage === REQ_DONE ? 'won' : REQ_LOST.includes(value.stage) ? 'lost' : 'open'
  const on = value.is_active
  const results = [
    { key: 'open', label: tx(lang, 'Devam', 'Ongoing'), color: '#87bbb7', ink: 'var(--tx)', next: { stage: openStage, is_active: true } },
    { key: 'won', label: tx(lang, 'Kazanıldı', 'Closed Won'), color: '#8bd1a5', ink: 'var(--ink-ok)', next: { stage: REQ_DONE, is_active: true } },
    { key: 'lost', label: tx(lang, 'Kaybedildi', 'Closed Lost'), color: '#e0a3a5', ink: 'var(--ink-owe)', next: { stage: 'Vazgeçti', is_active: false } },
  ]
  const edge = 'color-mix(in srgb, var(--tx) 16%, transparent)'
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" role="switch" aria-checked={on} onClick={() => onChange({ ...value, is_active: !on })}
        className="inline-flex h-9 w-[5.4rem] shrink-0 cursor-pointer items-center gap-2 rounded-full px-3.5 text-xs font-medium shadow-sm transition hover:brightness-110 active:scale-95"
        style={on ? { background: 'rgba(139,209,165,0.2)', color: 'var(--ink-ok)', border: '1px solid #8bd1a5' } : { background: `color-mix(in srgb, ${PASSIVE} 20%, transparent)`, color: 'var(--ink-late)', border: `1px solid ${PASSIVE}` }}>
        <Knob on={on} /> {on ? tx(lang, 'Aktif', 'Active') : tx(lang, 'Pasif', 'Inactive')}
      </button>
      <div role="group" aria-label={tx(lang, 'Talep sonucu', 'Order result')} className="inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full p-1 shadow-sm" style={{ border: `1px solid ${edge}`, background: 'color-mix(in srgb, var(--tx) 4%, transparent)' }}>
        {results.map(r => (
          <button key={r.key} type="button" aria-pressed={result === r.key} onClick={() => { if (result !== r.key) onChange(r.next) }}
            className="h-full cursor-pointer rounded-full px-3 text-xs font-medium transition hover:brightness-110 active:scale-95"
            style={result === r.key ? { background: `color-mix(in srgb, ${r.color} 28%, transparent)`, color: r.ink } : { color: 'var(--muted2)' }}>
            {r.label}
          </button>
        ))}
      </div>
      {/* Yeri hep ayrılı: açılıp kapanınca düğmeler oynamaz */}
      <div className="flex h-9 w-full items-center sm:w-36">
      {result === 'lost' && (
        <select value={value.stage} onChange={e => onChange({ ...value, stage: e.target.value })} aria-label={tx(lang, 'Nedeni', 'Reason')}
          className="h-9 rounded-full pl-3.5 text-xs outline-none" style={{ backgroundColor: 'transparent', color: 'var(--ink-owe)', border: '1px solid #e0a3a5' }}>
          {REQ_LOST.map(name => <option key={name} value={name}>{showName(name, lookups.requestStages, lang)}</option>)}
        </select>
      )}
      {result === 'won' && !wasWon && (
        <p className="text-[11px] leading-tight" style={{ color: C.muted }}>{tx(lang, 'Çalışanı girmek için listede adayı "Yerleşti" yapın.', 'To enter the worker, set the applicant to "Placed" in the list.')}</p>
      )}
      </div>
    </div>
  )
}
