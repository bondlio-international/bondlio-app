'use client'

import { useEffect, useState } from 'react'
import { Landmark } from 'lucide-react'
import { C, fmtDate, tx } from '@/components/ui'

const currencies = ['USD', 'EUR', 'GBP', 'AED']
type Bulletin = { date: string; rates: { currency: string; rate: number }[] }

export function DashboardRates({ lang }: { lang: string }) {
  const [bulletin, setBulletin] = useState<Bulletin | null>()
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/tcmb', { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(setBulletin)
      .catch(() => { if (!controller.signal.aborted) setBulletin(null) })
    return () => controller.abort()
  }, [])

  return (
    <section className="grid gap-3 rounded-2xl border border-[#ede9e3] bg-white px-4 py-3 lg:grid-cols-[minmax(11rem,1.1fr)_3fr] lg:items-center">
      <div>
        <a href="https://www.tcmb.gov.tr/kurlar/kurlar_tr.html" target="_blank" rel="noreferrer"
          className="inline-flex items-center gap-2 text-sm font-semibold text-gray-800 hover:underline">
          <Landmark size={16} color={C.brand} /> {tx(lang, 'TCMB Kurları', 'CBRT Exchange Rates')}
        </a>
        <p className="text-xs text-gray-500">
          {bulletin === null ? tx(lang, 'Kurlar alınamadı', 'Rates unavailable')
            : [tx(lang, 'Döviz alış · TRY', 'Forex buying · TRY'), bulletin && fmtDate(bulletin.date)].filter(Boolean).join(' · ')}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {currencies.map(currency => {
          const rate = bulletin?.rates.find(item => item.currency === currency)?.rate
          return (
            <div key={currency} className="flex items-baseline justify-between gap-2 rounded-lg bg-[#F7F6FB] px-2.5 py-1.5">
              <dt className="text-xs font-semibold text-gray-600">{currency}</dt>
              <dd className="text-sm font-bold tabular-nums text-gray-800">
                {rate?.toLocaleString(lang === 'en' ? 'en-GB' : 'tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) ?? '—'}
              </dd>
            </div>
          )
        })}
      </dl>
    </section>
  )
}
