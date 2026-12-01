import { NextRequest, NextResponse } from 'next/server'
import { isValidTwilioRequest, OPT_IN_CONFIRMATION } from '@/lib/twilio'
import {
  findContactByPhone, logSmsEvent, optIn, optOut,
  HELP_KEYWORDS, OPT_IN_KEYWORDS, OPT_OUT_KEYWORDS,
} from '@/lib/sms'

// Twilio calls this for every text sent to the campaign number.
// Public route (no login) — requests are verified by Twilio's signature.

function twiml(message?: string) {
  const escaped = message
    ?.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const xml = escaped
    ? `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escaped}</Message></Response>`
    : '<?xml version="1.0" encoding="UTF-8"?><Response></Response>'
  return new NextResponse(xml, { headers: { 'Content-Type': 'text/xml' } })
}

/** The public URL Twilio posted to, needed to check the signature. */
function publicUrl(req: NextRequest): string {
  if (process.env.TWILIO_WEBHOOK_URL) return process.env.TWILIO_WEBHOOK_URL
  const proto = req.headers.get('x-forwarded-proto') ?? 'https'
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  const url = new URL(req.url)
  return `${proto}://${host}${url.pathname}${url.search}`
}

export async function POST(req: NextRequest) {
  const form = await req.formData()
  const params: Record<string, string> = {}
  form.forEach((value, key) => { params[key] = String(value) })

  if (!isValidTwilioRequest(req.headers.get('x-twilio-signature'), publicUrl(req), params)) {
    console.warn('[twilio-inbound] Rejected request with invalid signature')
    return new NextResponse('Forbidden', { status: 403 })
  }

  const from = params.From ?? ''
  const body = (params.Body ?? '').trim()
  const keyword = body.toUpperCase().replace(/[^A-Z]/g, '')

  try {
    if (OPT_OUT_KEYWORDS.includes(keyword)) {
      await optOut({ phone: from, source: 'KEYWORD', body })
      // Twilio Advanced Opt-Out sends the STOP confirmation
      return twiml()
    }

    if (OPT_IN_KEYWORDS.includes(keyword)) {
      await optIn({ phone: from, source: 'KEYWORD', body })
      // Twilio replies to its own START/UNSTOP/YES keywords. GRAIN is ours,
      // so we send the confirmation — unless GRAIN was also added as an
      // opt-in keyword in Twilio Advanced Opt-Out (set SMS_GRAIN_REPLY=off).
      if (keyword === 'GRAIN' && process.env.SMS_GRAIN_REPLY !== 'off') {
        return twiml(OPT_IN_CONFIRMATION)
      }
      return twiml()
    }

    const contact = await findContactByPhone(from)
    if (HELP_KEYWORDS.includes(keyword)) {
      await logSmsEvent({ phone: from, action: 'HELP', source: 'KEYWORD', contactId: contact?.id, body })
      return twiml() // Twilio Advanced Opt-Out sends the HELP reply
    }

    // Any other reply — keep it so staff can see it on the Text Subscribers page
    await logSmsEvent({ phone: from, action: 'INBOUND', source: 'KEYWORD', contactId: contact?.id, body })
    return twiml()
  } catch (err) {
    console.error('[twilio-inbound]', err)
    return twiml()
  }
}
