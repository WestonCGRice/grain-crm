import twilio from 'twilio'

const accountSid = process.env.TWILIO_ACCOUNT_SID
const authToken = process.env.TWILIO_AUTH_TOKEN
const fromNumber = process.env.TWILIO_PHONE_NUMBER
// The Messaging Service your approved A2P 10DLC campaign is attached to.
// When set, messages are sent through it instead of the bare phone number.
const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID

const SIGNATURE = 'The Merchandising Team at Central Grain'
const OPT_OUT_FOOTER = 'Reply STOP to opt out.'

export function normalizePhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`
  return null
}

/** Formats +15015551234 as (501) 555-1234 for display and storage. */
export function formatPhone(e164: string): string {
  const d = e164.replace(/\D/g, '').slice(-10)
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`
}

async function send(to: string, body: string): Promise<void> {
  if (!accountSid || !authToken || (!fromNumber && !messagingServiceSid)) {
    console.warn('[twilio] Missing credentials — SMS not sent')
    return
  }
  const normalized = normalizePhone(to)
  if (!normalized) {
    console.warn(`[twilio] Could not normalize phone number: ${to}`)
    return
  }
  const client = twilio(accountSid, authToken)
  await client.messages.create({
    ...(messagingServiceSid ? { messagingServiceSid } : { from: fromNumber! }),
    to: normalized,
    body,
  })
}

/** Marketing message to a subscriber: signed, with the opt-out line. */
export async function sendSms(to: string, body: string): Promise<void> {
  await send(to, `${SIGNATURE}\n\n${body}\n\n${OPT_OUT_FOOTER}`)
}

/** Program message (e.g. opt-in confirmation), sent exactly as written. */
export async function sendProgramSms(to: string, body: string): Promise<void> {
  await send(to, body)
}

export const OPT_IN_CONFIRMATION =
  "Central Grain: You're subscribed to cash grain offer texts (marketing). Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to cancel."

/**
 * Checks that an incoming webhook really came from Twilio.
 * `url` must be the exact public URL configured in the Twilio console.
 */
export function isValidTwilioRequest(
  signature: string | null,
  url: string,
  params: Record<string, string>,
): boolean {
  if (!authToken || !signature) return false
  return twilio.validateRequest(authToken, signature, url, params)
}
