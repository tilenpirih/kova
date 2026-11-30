import type { Transporter } from 'nodemailer'
import { createTransport } from 'nodemailer'

let transport: Transporter | null | undefined

/** SMTP from NUXT_SMTP_URL, made once; null when it isn't set (no email then). */
function mailer() {
  if (transport === undefined) {
    const url = String(useRuntimeConfig().smtpUrl ?? '')
    transport = url ? createTransport(url) : null
  }
  return transport
}

/** Whether this server sends email (NUXT_SMTP_URL is set). */
export const canMail = () => !!mailer()

/** Sends a plain-text email in the background: logged, never thrown, if it fails. Nothing without SMTP. */
export function sendMail(to: string, subject: string, text: string, headers: Record<string, string> = {}) {
  const smtp = mailer()
  if (!smtp)
    return
  const config = useRuntimeConfig()
  const from = String(config.smtpFrom || `${getSite().name} <noreply@${new URL(siteUrl()).hostname}>`)
  smtp.sendMail({ from, to, subject, text, headers }).catch((error: Error) => console.warn(`[mail] to ${to}: ${error.message}`))
}
