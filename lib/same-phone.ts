// Aynı telefon kimde kayıtlı? Numara, veritabanındaki candidate_contact_number ile aynı kuralla sadeleştirilir.

import { createClient } from '@/lib/supabase/client'

export type PhoneTable = 'candidates' | 'employers'
export type PhoneOwner = { id: number; name: string; agent: string | null }
type Row = { id: number; full_name: string | null; phone: string | null; whatsapp_phone: string | null; agents: { full_name: string | null } | null }

export function contactNumber(raw: string | null | undefined): string | null {
  const text = (raw ?? '').trim(), digits = text.replace(/\D/g, '')
  const n = text.startsWith('+') ? digits
    : digits.startsWith('00') ? digits.slice(2)
      : /^0[2-5]\d{9}$/.test(digits) ? '90' + digits.slice(1)
        : /^[2-5]\d{9}$/.test(digits) ? '90' + digits : digits
  return /^[1-9]\d{9,14}$/.test(n) ? n : null
}

const PAGE = 1000
export async function findSamePhone(table: PhoneTable, phones: (string | null | undefined)[], exceptId?: number): Promise<PhoneOwner | null> {
  const wanted = new Set(phones.map(contactNumber).filter(Boolean))
  if (!wanted.size) return null
  const sb = createClient()
  for (let from = 0; ; from += PAGE) {
    const { data } = await sb.from(table).select('id, full_name, phone, whatsapp_phone, agents(full_name)').order('id').range(from, from + PAGE - 1)
    const rows = (data ?? []) as unknown as Row[]
    const hit = rows.find(r => r.id !== exceptId && [r.phone, r.whatsapp_phone].some(p => wanted.has(contactNumber(p))))
    if (hit) return { id: hit.id, name: hit.full_name ?? `#${hit.id}`, agent: hit.agents?.full_name ?? null }
    if (rows.length < PAGE) return null
  }
}

export function samePhoneText(table: PhoneTable, o: PhoneOwner, lang: string) {
  if (lang === 'en') return `This ${table === 'candidates' ? 'applicant' : 'employer'} is already registered ${o.agent ? `with ${o.agent}` : 'without an agent (direct)'}: ${o.name} (#${o.id}).`
  return `Bu ${table === 'candidates' ? 'aday' : 'işveren'} zaten kayıtlı: ${o.name} (#${o.id}). Aracısı: ${o.agent ?? 'yok, doğrudan'}.`
}
