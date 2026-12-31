'use client'

// Bütün form pencerelerinin ortak parçaları (pencere, başlık ve alan görünümü: globals.css .pop)

import type { CSSProperties, ReactNode } from 'react'
import { PASSIVE } from '@/components/ui'
import type { LucideIcon } from 'lucide-react'

/** İnce yuvarlak çerçeve; minik başlığı sol üstte çizginin üzerinde durur (Terapi app'teki gibi). `tint` bölümü hafif renkle öne çıkarır. */
export function Section({ icon, title, hint, tint, children }: { icon?: ReactNode; title: string; hint?: string; tint?: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 rounded-2xl px-3 pb-4 pt-2 sm:px-4"
      style={{ border: `1px solid color-mix(in srgb, ${tint ?? 'var(--tx)'} ${tint ? 40 : 14}%, transparent)`, background: tint ? `color-mix(in srgb, ${tint} 9%, transparent)` : undefined }}>
      <legend className="ml-1 flex items-center gap-1.5 px-2 text-[13px]" style={{ color: 'var(--tx)' }}>{icon && <span className="shrink-0">{icon}</span>}{title}</legend>
      {hint && <p className="mb-3 text-[11px] leading-snug" style={{ color: 'var(--muted)' }}>{hint}</p>}
      <div className="min-w-0">{children}</div>
    </fieldset>
  )
}

/** Aç / kapa seçeneğinin küçük anahtarı */
export function Knob({ on }: { on: boolean }) {
  return (
    <span aria-hidden className="relative inline-block h-3 w-5 shrink-0 rounded-full" style={{ background: `color-mix(in srgb, var(--tx) ${on ? 38 : 16}%, transparent)` }}>
      <span className="absolute top-0.5 h-2 w-2 rounded-full transition-all" style={{ left: on ? 10 : 2, background: on ? 'var(--tx)' : 'var(--muted)' }} />
    </span>
  )
}

/** Seçilince pastel dolan yuvarlak etiket */
export const chipStyle = (on: boolean, color = 'var(--brand)') => ({
  background: on ? `color-mix(in srgb, ${color} 20%, transparent)` : 'transparent', color: on ? 'var(--tx)' : 'var(--muted2)',
  border: `1px solid ${on ? `color-mix(in srgb, ${color} 65%, transparent)` : 'color-mix(in srgb, var(--tx) 13%, transparent)'}`,
})
export const CHIP = 'rounded-full px-3.5 py-1.5 text-xs transition-colors'

/** Anahtarlı aç / kapa düğmesi. `solid`: açıkken dolu renk (kara liste, sarı kart); `offRed`: kapalıyken pastel kırmızı yanar (pasif). */
export function Toggle({ on, onChange, label, color, solid, offRed, icon: Icon }: {
  on: boolean; onChange: (on: boolean) => void; label: string; color?: string; solid?: { background: string; color: string; border: string }; offRed?: boolean; icon?: LucideIcon
}) {
  // Anahtar da yazının rengini alsın
  const style = on && solid ? { ...solid, '--tx': solid.color } as CSSProperties : !on && offRed ? { ...chipStyle(true, PASSIVE), color: 'var(--ink-late)' } : chipStyle(on, color)
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)}
      className="inline-flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-left text-xs transition hover:brightness-110 active:scale-95" style={style}>
      <Knob on={on} /> {Icon && <Icon size={13} strokeWidth={1.5} className="shrink-0" />} {label}
    </button>
  )
}
