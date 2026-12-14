// Dönem süzgeci: Tüm zamanlar, Son 1 yıl, Son 6 ay, Son 3 ay, Bu ay, Özel.
// "Son N ay" ay başından sayılır (Son 3 ay = bu ay + önceki 2 ay), Türkiye saatine göre.

export type PeriodKind = 'all' | '1y' | '6m' | '3m' | 'month' | 'custom'
export type Range = { from: string | null; to: string | null }

export const PERIODS: [PeriodKind, string, string][] = [
  ['all', 'Tüm zamanlar', 'All time'], ['1y', 'Son 1 yıl', 'Last year'], ['6m', 'Son 6 ay', 'Last 6 months'],
  ['3m', 'Son 3 ay', 'Last 3 months'], ['month', 'Bu ay', 'This month'], ['custom', 'Özel', 'Custom'],
]

export const todayIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }).format(new Date())

function monthStart(monthsBack: number) {
  const [y, m] = todayIso().split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 - monthsBack, 1)).toISOString().slice(0, 10)
}

export function rangeOf(kind: PeriodKind, from: string, to: string): Range {
  if (kind === '1y') return { from: monthStart(11), to: null }
  if (kind === '6m') return { from: monthStart(5), to: null }
  if (kind === '3m') return { from: monthStart(2), to: null }
  if (kind === 'month') return { from: monthStart(0), to: null }
  if (kind === 'custom') return { from: from || null, to: to || null }
  return { from: null, to: null }
}

/** Tarih dönemin içinde mi? Dönem yoksa her şey içeride; tarihi olmayan kayıt dönem seçiliyken dışarıda. */
export function inRange(range: Range, d: string | null | undefined) {
  if (!range.from && !range.to) return true
  if (!d) return false
  const day = d.slice(0, 10)
  return (!range.from || day >= range.from) && (!range.to || day <= range.to)
}
