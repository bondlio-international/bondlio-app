import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createClient } from '@/lib/supabase/client'

/** One row of the single `lookups` table (name = Turkish, stored on records). */
export type LookupRow = {
  id: number
  type: string
  name: string
  name_en?: string | null
  parent_id?: number | null
  color?: string | null
  code?: string | null
  symbol?: string | null
  active: boolean
  sort_order: number
}

type LookupItem = { id: number; name: string; name_en?: string; color?: string; parent_id?: number | null; code?: string }
type CurrencyItem = { id: number; code: string; name: string; symbol: string }

type Lookups = {
  countries: LookupItem[]
  cities: LookupItem[]
  sources: LookupItem[]
  nationalities: LookupItem[]
  services: LookupItem[]
  categories: LookupItem[]
  currencies: CurrencyItem[]
  availability: LookupItem[]
  legalStatus: LookupItem[]
  workTypes: LookupItem[]
  religions: LookupItem[]
  languages: LookupItem[]
  accounts: LookupItem[]
  requestStages: LookupItem[]
  matchStages: LookupItem[]
  departureReasons: LookupItem[]
  matchStatus: LookupItem[]
  responsibilities: LookupItem[]
}

// lookups.type → key used by the pages
const TYPE_KEYS: Record<string, keyof Lookups> = {
  countries: 'countries',
  cities: 'cities',
  sources: 'sources',
  nationalities: 'nationalities',
  services: 'services',
  categories: 'categories',
  currencies: 'currencies',
  availability: 'availability',
  legal_status: 'legalStatus',
  work_types: 'workTypes',
  religions: 'religions',
  languages: 'languages',
  accounts: 'accounts',
  request_stages: 'requestStages',
  match_stages: 'matchStages',
  departure_reasons: 'departureReasons',
  match_status: 'matchStatus',
  responsibilities: 'responsibilities',
}

const empty = (): Lookups => ({
  countries: [], cities: [], sources: [], nationalities: [], services: [], categories: [], currencies: [],
  availability: [], legalStatus: [], workTypes: [], religions: [], languages: [], accounts: [],
  requestStages: [], matchStages: [], departureReasons: [], matchStatus: [], responsibilities: [],
})

/** Cities of a country (by its stored Turkish name), plus country-less ones such as "Diğer". No country → all cities. */
export function citiesFor(lookups: Pick<Lookups, 'countries' | 'cities'>, countryName: string | null | undefined) {
  const country = lookups.countries.find(c => c.name === countryName)
  if (!country) return lookups.cities
  return lookups.cities.filter(c => c.parent_id == null || c.parent_id === country.id)
}

export async function fetchLookupRows(): Promise<LookupRow[]> {
  const { data } = await createClient()
    .from('lookups')
    .select('id, type, name, name_en, parent_id, color, code, symbol, active, sort_order')
    .order('sort_order')
    .order('name')
  return (data ?? []) as LookupRow[]
}

function useLookupsState() {
  const [rows, setRows] = useState<LookupRow[]>([])
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => { setRows(await fetchLookupRows()); setLoading(false) }, [])

  useEffect(() => {
    let alive = true
    fetchLookupRows().then(r => {
      if (!alive) return
      setRows(r)
      setLoading(false)
    })
    return () => { alive = false }
  }, [])
  const lookups = useMemo(() => {
    const out = empty()
    for (const r of rows) {
      const key = TYPE_KEYS[r.type]
      if (!key || !r.active) continue
      if (key === 'currencies') {
        out.currencies.push({ id: r.id, code: r.code ?? '', name: r.name, symbol: r.symbol ?? '' })
      } else {
        (out[key] as LookupItem[]).push({
          id: r.id, name: r.name, name_en: r.name_en ?? undefined, color: r.color ?? undefined, parent_id: r.parent_id, code: r.code ?? undefined,
        })
      }
    }
    return out
  }, [rows])

  /** Cities of a country (by its stored Turkish name), plus country-less ones such as "Diğer". */
  const citiesOf = useMemo(() => (countryName: string | null | undefined) => citiesFor(lookups, countryName), [lookups])

  /** Colour of a legal status (green / amber / red), or undefined. */
  const legalColor = useMemo(() => (name: string | null | undefined) =>
    lookups.legalStatus.find(l => l.name === name)?.color, [lookups])

  return useMemo(() => ({ lookups, loading, citiesOf, legalColor, reload }), [lookups, loading, citiesOf, legalColor, reload])
}

type LookupsCtx = ReturnType<typeof useLookupsState>
const LookupsContext = createContext<LookupsCtx | null>(null)

/** Loads all lookups ONCE for the whole dashboard (pages no longer refetch on every navigation). */
export function LookupsProvider({ children }: { children: ReactNode }) {
  const value = useLookupsState()
  return createElement(LookupsContext.Provider, { value }, children)
}

export function useLookups(): LookupsCtx {
  const ctx = useContext(LookupsContext)
  if (!ctx) throw new Error('useLookups must be used inside LookupsProvider')
  return ctx
}
