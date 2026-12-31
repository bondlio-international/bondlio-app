'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ExternalLink, UserCheck } from 'lucide-react'
import { tx } from '@/components/ui'
import { contactNumber, findSamePhone, samePhoneText, type PhoneOwner, type PhoneTable } from '@/lib/same-phone'

/** Telefon yazılırken: bu kişi zaten kayıtlıysa kimde olduğunu söyler. */
export function SamePhoneHint({ table, phones, exceptId, lang }: { table: PhoneTable; phones: string[]; exceptId?: number; lang: string }) {
  const key = [...new Set(phones.map(contactNumber).filter(Boolean))].join(',')
  const [found, setFound] = useState<{ key: string; owner: PhoneOwner | null }>({ key: '', owner: null })
  useEffect(() => {
    if (!key) return
    let alive = true
    const wait = setTimeout(() => {
      findSamePhone(table, key.split(',').map(n => '+' + n), exceptId).then(owner => { if (alive) setFound({ key, owner }) })
    }, 400)
    return () => { alive = false; clearTimeout(wait) }
  }, [table, key, exceptId])
  const owner = found.key === key ? found.owner : null
  if (!key || !owner) return null
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2 text-sm"
      style={{ color: 'var(--tx)', background: 'color-mix(in srgb, var(--brand) 14%, transparent)', border: '1px solid color-mix(in srgb, var(--brand) 40%, transparent)' }}>
      <UserCheck size={16} className="shrink-0" style={{ color: 'var(--ink-owe)' }} />
      <span className="flex-1 min-w-[200px]">{samePhoneText(table, owner, lang)}</span>
      <Link href={`/dashboard/${table}/${owner.id}`} target="_blank" className="inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2">
        <ExternalLink size={13} /> {tx(lang, 'Kaydı aç', 'Open record')}
      </Link>
    </div>
  )
}
