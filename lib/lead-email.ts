import nodemailer from 'nodemailer'
import { type Lead, WHO, OPTION, TASK, waLink, redLines, budgetText, CAREGIVER_HISTORY, petText, hoursText } from '@/lib/web-leads'
import { type Application, appRows, LANG_LABEL } from '@/lib/web-applications'

/**
 * Yeni web talebi / iş başvurusu gelince ekibe bilgi e-postası.
 * Gmail uygulama şifresiyle gönderir (Vercel: GMAIL_APP_PASSWORD).
 * Şifre yoksa ya da gönderim başarısız olursa sessizce geçer: talep zaten kaydedildi.
 */

const FROM = process.env.GMAIL_USER || 'bondlioagency@gmail.com'
const TO = (process.env.LEAD_NOTIFY_TO || 'info@bondlio.com,bondlioagency@gmail.com')
  .split(',').map(s => s.trim()).filter(Boolean)
const LEADS_URL = 'https://app.bondlio.com/dashboard/leads'
const APPLICATIONS_URL = 'https://app.bondlio.com/dashboard/applications'

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
/** Konu satırına satır sonu girmesin */
const oneLine = (v: string) => v.replace(/[\r\n]+/g, ' ').trim()

const ORANGE = '#de7747'
const DARK = '#4a4339'

const trTime = (iso: string) => new Date(iso).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })

/** E-posta gövdesi: turuncu başlık, ara/WhatsApp butonları, bilgi tablosu, programda aç */
function card(o: { kicker: string; title: string; phone: string; rows: [string, string | null][]; url: string; footer: string }) {
  const tel = o.phone.replace(/[^\d+]/g, '')
  const td = 'padding:8px 12px;border-bottom:1px solid #f0ebe3;vertical-align:top;font-size:15px'
  return `<!doctype html><html><body style="margin:0;background:#faf8f5;font-family:Arial,Helvetica,sans-serif;color:${DARK}">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
  <div style="background:#fff;border-radius:14px;overflow:hidden;border:1px solid #f0ebe3">
    <div style="background:${ORANGE};color:#fff;padding:16px 20px">
      <div style="font-size:13px;opacity:.9">${esc(o.kicker)}</div>
      <div style="font-size:20px;font-weight:bold;margin-top:4px">${esc(o.title)}</div>
    </div>
    <div style="padding:16px 20px">
      <a href="tel:${esc(tel)}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 16px;border-radius:999px;background:${DARK};color:#fff;text-decoration:none;font-weight:bold">📞 ${esc(o.phone)}</a>
      <a href="${esc(waLink(o.phone))}" style="display:inline-block;margin:0 0 8px 0;padding:10px 16px;border-radius:999px;background:#25D366;color:#fff;text-decoration:none;font-weight:bold">WhatsApp</a>
      <table style="width:100%;border-collapse:collapse;margin-top:8px">
        ${o.rows.filter(([, v]) => v).map(([k, v]) =>
          `<tr><td style="${td};color:#736b5f;width:40%">${esc(k)}</td><td style="${td};font-weight:bold">${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}
      </table>
      <div style="text-align:center;margin-top:20px">
        <a href="${o.url}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:${ORANGE};color:#fff;text-decoration:none;font-weight:bold">Programda aç</a>
      </div>
    </div>
  </div>
  <div style="text-align:center;font-size:12px;color:#736b5f;margin-top:12px">${esc(o.footer)}</div>
</div></body></html>`
}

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
    ['Çalışma saatleri', hoursText(l)],
    ['Sıklık', o(l.frequency)],
    ['Ne zaman', o(l.timing)],
    ['Maks. bütçe (aylık)', budgetText(l)],
    ['E-posta', l.email],
    ['Bakıcı geçmişi', l.caregiver_history ? CAREGIVER_HISTORY[l.caregiver_history]?.tr ?? null : null],
    ['Evde başka bakıcı', l.other_caregiver == null ? null : l.other_caregiver ? 'Var' : 'Yok'],
    ['Asıl görev', l.main_tasks?.length ? l.main_tasks.map(t => TASK[t]?.tr ?? t).join(', ') : null],
    ['Ek işler', l.extra_services?.length ? l.extra_services.join(', ') : null],
    ['Özel oda', l.private_room == null ? null : l.private_room ? 'Var' : 'Yok'],
    ['Evcil hayvan', petText(l)?.tr.replace(/^Evcil hayvan:? /, '').replace(/^yok$/, 'Yok') ?? null],
    ['Uyruk tercihi', l.nationality_pref?.length ? l.nationality_pref.join(', ') : null],
    ['Bilmesi gereken dil', l.language_pref?.length ? l.language_pref.join(', ') : null],
    ['Kırmızı çizgiler', redLines(l).length ? redLines(l).join(', ') : null],
    ['Konut', l.home_type ? [l.home_type, l.home_rooms].filter(Boolean).join(' ') : null],
    ['Konum', place],
    ['Notlar', l.message],
  ]

  const html = card({ kicker: `bondlio.com · Hızlı Talep #${l.id}`, title: l.name, phone: l.phone, rows, url: LEADS_URL, footer: `Gönderilen sayfa: ${l.page ?? '-'} · ${trTime(l.created_at)}` })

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

export function applicationEmail(a: Application) {
  const subject = oneLine(`Yeni İş Başvurusu: ${a.full_name} – ${a.nationality} – ${a.in_turkey ? a.current_city ?? 'Türkiye' : a.current_country ?? 'Yurt dışı'}`)
  const rows = appRows(a)
  const html = card({
    kicker: `bondlio.com · İş Başvurusu #${a.id}`, title: a.full_name, phone: a.phone, rows, url: APPLICATIONS_URL,
    footer: `Form dili: ${a.lang ? LANG_LABEL[a.lang] : '-'} · Sayfa: ${a.page ?? '-'} · ${trTime(a.created_at)}`,
  })
  const textBody = [
    `Yeni iş başvurusu #${a.id}: ${a.full_name}`,
    `Telefon: ${a.phone}`,
    `WhatsApp: ${waLink(a.phone)}`,
    '',
    ...rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
    '',
    `Programda aç: ${APPLICATIONS_URL}`,
  ].join('\n')
  return { subject, html, text: textBody }
}

async function send(m: { subject: string; html: string; text: string }, from: string) {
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
    await transporter.sendMail({ from: `"${from}" <${FROM}>`, to: TO, subject: m.subject, html: m.html, text: m.text })
    return true
  } catch (e) {
    console.error('lead email failed', e instanceof Error ? e.message : e)
    return false
  }
}

export const sendLeadEmail = (l: Lead) => send(leadEmail(l), 'Bondlio Web Talebi')
export const sendApplicationEmail = (a: Application) => send(applicationEmail(a), 'Bondlio İş Başvurusu')
