'use client'

// Bütün form pencerelerinin ortak parçaları (pencere, başlık ve alan görünümü: globals.css .pop)

import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/** Başlık solda, alanlar sağda; kutu ve çizgi yok, bölümleri boşluk ayırır */
export function Section({ icon, title, hint, children }: { icon: ReactNode; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-[9.5rem_minmax(0,1fr)]">
      <div className="md:pt-0.5">
        <p className="flex items-start gap-2 text-sm font-medium" style={{ color: 'var(--tx)' }}><span className="mt-0.5 shrink-0">{icon}</span>{title}</p>
        {hint && <p className="mt-1.5 text-[11px] leading-snug" style={{ color: 'var(--muted)' }}>{hint}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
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

/** Anahtarlı aç / kapa düğmesi (Özel Oda, Sarı Kart, Kara Liste …) */
export function Toggle({ on, onChange, label, color, icon: Icon }: { on: boolean; onChange: (on: boolean) => void; label: string; color?: string; icon?: LucideIcon }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)}
      className="inline-flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-left text-xs transition hover:brightness-110 active:scale-95" style={chipStyle(on, color)}>
      <Knob on={on} /> {Icon && <Icon size={13} strokeWidth={1.5} className="shrink-0" />} {label}
    </button>
  )
}
