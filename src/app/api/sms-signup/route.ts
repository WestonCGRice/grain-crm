import { NextRequest, NextResponse } from 'next/server'
import { normalizePhone, sendProgramSms, OPT_IN_CONFIRMATION } from '@/lib/twilio'
import { optIn } from '@/lib/sms'

// Receives the sign-up form on centralgrainmarketing.com/text-offers/.
// Public route (no login).

const SITE = process.env.PUBLIC_SITE_URL ?? 'https://centralgrainmarketing.com'
const ALLOWED_ORIGINS = [SITE, SITE.replace('://', '://www.')]

function corsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  return ALLOWED_ORIGINS.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' }
    : {}
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req) })
}

export async function POST(req: NextRequest) {
  const isJson = (req.headers.get('content-type') ?? '').includes('application/json')
  let data: Record<string, string> = {}
  if (isJson) {
    data = await req.json()
  } else {
    const form = await req.formData()
    form.forEach((value, key) => { data[key] = String(value) })
  }

  const respond = (ok: boolean, error?: string) => {
    if (isJson) {
      return NextResponse.json(ok ? { ok } : { ok, error }, { status: ok ? 200 : 400, headers: corsHeaders(req) })
    }
    const target = ok ? `${SITE}/text-offers/thanks/` : `${SITE}/text-offers/?error=${encodeURIComponent(error ?? 'invalid')}`
    return NextResponse.redirect(target, 303)
  }

  // Hidden "website" field: real people leave it empty, spam bots fill it in
  if (data.website) return respond(true)

  if (data.sms_marketing_consent !== 'yes') return respond(false, 'consent')
  const phone = normalizePhone(data.phone ?? '')
  if (!phone) return respond(false, 'phone')

  const name = (data.name ?? '').trim().slice(0, 100)
  const [firstName, ...rest] = name.split(/\s+/)

  try {
    await optIn({
      phone,
      source: 'WEBSITE',
      firstName: firstName || undefined,
      lastName: rest.join(' ') || undefined,
      body: 'Website sign-up form with consent checkbox',
    })
    await sendProgramSms(phone, OPT_IN_CONFIRMATION).catch((err) =>
      console.error('[sms-signup] Confirmation text failed:', err))
    return respond(true)
  } catch (err) {
    console.error('[sms-signup]', err)
    return respond(false, 'server')
  }
}
