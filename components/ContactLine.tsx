'use client'

import { Phone } from 'lucide-react'
import { WhatsAppIcon } from '@/components/WhatsAppIcon'

/** Telefon, WhatsApp ve e-posta alt alta (Adaylar listesindeki biçim). */
export function ContactLine({ phone, whatsapp, email, lang }: { phone: string | null; whatsapp?: string | null; email?: string | null; lang: string }) {
  if (!phone && !whatsapp && !email) return null
  const digits = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '').replace(/^00/, '')
  const wa = digits(whatsapp) || digits(phone)
  // Telefonda aynı numara iki kez yazılmaz, yanında yalnızca WhatsApp ikonu durur
  const sameNumber = !!phone && (!whatsapp || digits(whatsapp) === digits(phone))
  const stop = (e: React.MouseEvent) => e.stopPropagation()
  const link = 'inline-flex items-center gap-1 hover:underline'
  return (
    <div className="text-xs flex flex-row flex-wrap items-center gap-x-3 gap-y-0.5 md:flex-col md:flex-nowrap md:items-start md:gap-y-0 whitespace-nowrap" style={{ color: 'var(--muted)' }}>
      {phone && (
        <a href={`tel:${phone}`} onClick={stop} className={link} title={lang === 'en' ? 'Call' : 'Ara'}>
          <Phone size={12} color="#9dc1fb" /> {phone}
        </a>
      )}
      {wa && (
        <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" onClick={stop} className={link} title="WhatsApp">
          <WhatsAppIcon size={12} /> {sameNumber ? <span className="max-md:hidden">{phone ?? whatsapp}</span> : whatsapp}
        </a>
      )}
      {email && (
        <a href={`mailto:${email}`} onClick={stop} className="hover:underline block truncate max-w-40" title={email}>{email}</a>
      )}
    </div>
  )
}
