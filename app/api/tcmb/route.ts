const CURRENCIES = ['USD', 'EUR', 'GBP', 'AED']

/** Güncel bülten ya da `?date=YYYY-MM-DD` günündeki bülten (hafta sonu / tatilse önceki iş günü). */
async function bulletin(day: string | null) {
  const get = (path: string, revalidate: number) =>
    fetch(`https://www.tcmb.gov.tr/kurlar/${path}.xml`, { next: { revalidate }, signal: AbortSignal.timeout(15000) })
  if (!day) return get('today', 1800)
  const d = new Date(`${day}T00:00:00Z`)
  // En uzun bayram tatili bile 12 günü geçmez
  for (let i = 0; i < 12; i++, d.setUTCDate(d.getUTCDate() - 1)) {
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue
    const [y, m, dd] = d.toISOString().slice(0, 10).split('-')
    const response = await get(`${y}${m}/${dd}${m}${y}`, 86400)
    if (response.ok) return response
    if (response.status !== 404) break
  }
  throw new Error('TCMB unavailable')
}

export async function GET(request: Request) {
  try {
    const asked = new URL(request.url).searchParams.get('date')
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }).format(new Date())
    if (asked && (!/^\d{4}-\d{2}-\d{2}$/.test(asked) || Number.isNaN(Date.parse(asked)))) return Response.json({ error: 'Bad date' }, { status: 400 })
    const response = await bulletin(asked && asked < today ? asked : null)
    if (!response.ok) throw new Error('TCMB unavailable')

    const xml = await response.text()
    const date = /\bTarih="(\d{2})\.(\d{2})\.(\d{4})"/.exec(xml)
    if (!date) throw new Error('Missing TCMB bulletin date')

    const rates = CURRENCIES.flatMap(currency => {
      const block = new RegExp(`<Currency\\b[^>]*\\bCurrencyCode="${currency}"[^>]*>([\\s\\S]*?)</Currency>`).exec(xml)?.[1]
      if (!block) return []
      const unit = Number(/<Unit>\s*(\d+)\s*<\/Unit>/.exec(block)?.[1])
      const rate = Number(/<ForexBuying>\s*([\d.]+)\s*<\/ForexBuying>/.exec(block)?.[1]) / unit
      return Number.isFinite(rate) && rate > 0 ? [{ currency, rate }] : []
    })
    if (!rates.length) throw new Error('Missing TCMB rates')

    return Response.json({ date: `${date[3]}-${date[2]}-${date[1]}`, rates }, {
      headers: { 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600' },
    })
  } catch {
    return Response.json({ error: 'TCMB unavailable' }, { status: 503 })
  }
}
