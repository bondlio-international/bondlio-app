import nodemailer from 'nodemailer'
import { type Lead, WHO, OPTION, TASK, waLink, redLines } from '@/lib/web-leads'

/**
 * Yeni web talebi gelince ekibe bilgi e-postası.
 * Gmail uygulama şifresiyle gönderir (Vercel: GMAIL_APP_PASSWORD).
 * Şifre yoksa ya da gönderim başarısız olursa sessizce geçer: talep zaten kaydedildi.
 */

const FROM = process.env.GMAIL_USER || 'bondlioagency@gmail.com'
const TO = (process.env.LEAD_NOTIFY_TO || 'info@bondlio.com,bondlioagency@gmail.com')
  .split(',').map(s => s.trim()).filter(Boolean)
const LEADS_URL = 'https://app.bondlio.com/dashboard/leads'

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
/** Konu satırına satır sonu girmesin */
const oneLine = (v: string) => v.replace(/[\r\n]+/g, ' ').trim()

const ORANGE = '#de7747'
const DARK = '#4a4339'

export function leadEmail(l: Lead) {
  const o = (k: string | null) => (k ? OPTION[k]?.tr ?? k : null)
  const place = [l.city, l.district].filter(Boolean).join(' / ')

  const subject = oneLine(
    `Yeni Web Talebi: ${WHO[l.who].tr} – ${[o(l.arrangement) ?? o(l.frequency), o(l.timing)].filter(Boolean).join(' – ')} – ${place}`,
  )

  const rows: [string, string | null][] = [
    ['Kim için', WHO[l.who].tr],
    ['Yaşlının durumu', o(l.condition)],
    ['Düzen', o(l.arrangement)],
    ['Sıklık', o(l.frequency)],
    ['Ne zaman', o(l.timing)],
    ['Asıl görev', l.main_tasks?.length ? l.main_tasks.map(t => TASK[t]?.tr ?? t).join(', ') : null],
    ['Ek işler', l.extra_services?.length ? l.extra_services.join(', ') : null],
    ['Özel oda', l.private_room == null ? null : l.private_room ? 'Var' : 'Yok'],
    ['Uyruk tercihi', l.nationality_pref?.length ? l.nationality_pref.join(', ') : null],
    ['Bilmesi gereken dil', l.language_pref?.length ? l.language_pref.join(', ') : null],
    ['Kırmızı çizgiler', redLines(l).length ? redLines(l).join(', ') : null],
    ['Konut', l.home_type ? [l.home_type, l.home_rooms].filter(Boolean).join(' ') : null],
    ['Konum', place],
    ['Not', l.message],
  ]

  const tel = l.phone.replace(/[^\d+]/g, '')
  const td = 'padding:8px 12px;border-bottom:1px solid #f0ebe3;vertical-align:top;font-size:15px'
  const html = `<!doctype html><html><body style="margin:0;background:#faf8f5;font-family:Arial,Helvetica,sans-serif;color:${DARK}">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
  <div style="background:#fff;border-radius:14px;overflow:hidden;border:1px solid #f0ebe3">
    <div style="background:${ORANGE};color:#fff;padding:16px 20px">
      <div style="font-size:13px;opacity:.9">bondlio.com · Hızlı Talep #${l.id}</div>
      <div style="font-size:20px;font-weight:bold;margin-top:4px">${esc(l.name)}</div>
    </div>
    <div style="padding:16px 20px">
      <a href="tel:${esc(tel)}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 16px;border-radius:999px;background:${DARK};color:#fff;text-decoration:none;font-weight:bold">📞 ${esc(l.phone)}</a>
      <a href="${esc(waLink(l.phone))}" style="display:inline-block;margin:0 0 8px 0;padding:10px 16px;border-radius:999px;background:#25D366;color:#fff;text-decoration:none;font-weight:bold">WhatsApp</a>
      <table style="width:100%;border-collapse:collapse;margin-top:8px">
        ${rows.filter(([, v]) => v).map(([k, v]) =>
          `<tr><td style="${td};color:#736b5f;width:40%">${esc(k)}</td><td style="${td};font-weight:bold">${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}
      </table>
      <div style="text-align:center;margin-top:20px">
        <a href="${LEADS_URL}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:${ORANGE};color:#fff;text-decoration:none;font-weight:bold">Programda aç</a>
      </div>
    </div>
  </div>
  <div style="text-align:center;font-size:12px;color:#736b5f;margin-top:12px">Gönderilen sayfa: ${esc(l.page ?? '-')} · ${esc(new Date(l.created_at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }))}</div>
</div></body></html>`

  const textBody = [
    `Yeni web talebi #${l.id}: ${l.name}`,
    `Telefon: ${l.phone}`,
    `WhatsApp: ${waLink(l.phone)}`,
    '',
    ...rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
    '',
    `Programda aç: ${LEADS_URL}`,
  ].join('\n')

  return { subject, html, text: textBody }
}

export async function sendLeadEmail(l: Lead) {
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '')
  if (!pass || TO.length === 0) return false
  try {
    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: FROM, pass },
      connectionTimeout: 10_000,
      socketTimeout: 15_000,
    })
    const { subject, html, text } = leadEmail(l)
    await transporter.sendMail({ from: `"Bondlio Web Talebi" <${FROM}>`, to: TO, subject, html, text })
    return true
  } catch (e) {
    console.error('lead email failed', e instanceof Error ? e.message : e)
    return false
  }
}
