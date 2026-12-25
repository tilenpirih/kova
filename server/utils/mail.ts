import type { Transporter } from 'nodemailer'

let transport: Promise<Transporter> | undefined
const smtpUrl = () => String(useRuntimeConfig().smtpUrl ?? '')

/** Whether this server sends email (NUXT_SMTP_URL is set). */
export const canMail = () => !!smtpUrl()

/** Sends a plain-text email in the background: logged, never thrown, if it fails. Nothing without SMTP, or to someone a directory (LDAP) gave no address. */
export function sendMail(to: string | null, subject: string, text: string, headers: Record<string, string> = {}) {
  const url = smtpUrl()
  if (!url || !to)
    return
  // SMTP made with the first email, nodemailer loaded then: 30 ms at every start otherwise, email or not.
  transport ??= import('nodemailer').then(m => m.createTransport(url))
  const config = useRuntimeConfig()
  const from = String(config.smtpFrom || `${getSite().name} <noreply@${new URL(siteUrl()).hostname}>`)
  transport.then(smtp => smtp.sendMail({ from, to, subject, text, headers })).catch((error: Error) => console.warn(`[mail] to ${to}: ${error.message}`))
}
