'use client'

// Kur: TCMB'nin günlük bülteninden otomatik (döviz alış). TCMB'de olmayan bir para birimi
// ya da TCMB'ye ulaşılamazsa Admin → Kurlar'daki yedek kur kullanılır.

import { useCallback, useEffect, useState } from 'react'
import { fetchRates, findRate, type ExchangeRate } from '@/lib/rates'

export type Bulletin = { date: string; rates: { currency: string; rate: number }[] }

export function useRates() {
  const [bulletin, setBulletin] = useState<Bulletin | null>(null)
  const [backup, setBackup] = useState<ExchangeRate[]>([])

  useEffect(() => {
    let alive = true
    fetch('/api/tcmb').then(r => (r.ok ? r.json() : null)).then(b => { if (alive && b?.rates) setBulletin(b) }).catch(() => {})
    fetchRates().then(r => { if (alive) setBackup(r) }).catch(() => {})
    return () => { alive = false }
  }, [])

  /** 1 birim kaç TRY eder (yoksa null). */
  const tryRate = useCallback((cur: string): number | null => {
    if (!cur || cur === 'TRY') return 1
    return bulletin?.rates.find(r => r.currency === cur)?.rate ?? findRate(backup, cur, 'TRY')
  }, [bulletin, backup])

  /** Para birimi → tutar listesini tek para biriminde toplar; kuru bulunamayanları ayrıca döner. */
  const sumIn = useCallback((items: Iterable<[string, number]>, target: string) => {
    let total = 0
    const missing: string[] = []
    const b = tryRate(target)
    for (const [cur, v] of items) {
      if (!v) continue
      const a = tryRate(cur)
      if (a == null || b == null) { const m = a == null ? cur : target; if (!missing.includes(m)) missing.push(m); continue }
      total += v * a / b
    }
    return { total, missing }
  }, [tryRate])

  return { bulletin, tryRate, sumIn }
}
