import prisma from '@/lib/prisma'
import { formatPhone, normalizePhone } from '@/lib/twilio'

export type SmsSource = 'KEYWORD' | 'WEBSITE' | 'STAFF'
export type SmsAction = 'OPT_IN' | 'OPT_OUT' | 'HELP' | 'INBOUND'

// Twilio's standard keywords, plus GRAIN for this campaign.
export const OPT_IN_KEYWORDS = ['GRAIN', 'START', 'UNSTOP', 'YES']
export const OPT_OUT_KEYWORDS = ['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'OPTOUT', 'REVOKE']
export const HELP_KEYWORDS = ['HELP', 'INFO']

/**
 * Finds the contact whose phone matches, comparing digits only, because
 * phones in the CRM are typed in many formats. Prefers a contact that is
 * already subscribed, then the most recently updated one.
 */
export async function findContactByPhone(rawPhone: string) {
  const target = normalizePhone(rawPhone)
  if (!target) return null
  const last10 = target.slice(-10)
  const candidates = await prisma.contact.findMany({
    where: { phone: { contains: last10.slice(-4) } },
    orderBy: { updatedAt: 'desc' },
  })
  const matches = candidates.filter((c) => c.phone && normalizePhone(c.phone) === target)
  return matches.find((c) => c.smsOptIn) ?? matches[0] ?? null
}

export async function logSmsEvent(args: {
  phone: string
  action: SmsAction
  source: SmsSource
  contactId?: string | null
  body?: string | null
}) {
  await prisma.smsEvent.create({
    data: {
      phone: normalizePhone(args.phone) ?? args.phone,
      action: args.action,
      source: args.source,
      contactId: args.contactId ?? null,
      body: args.body ?? null,
    },
  })
}

/**
 * Subscribes a phone number. Creates a contact when the number isn't in
 * the CRM yet. Returns the contact.
 */
export async function optIn(args: {
  phone: string
  source: SmsSource
  firstName?: string
  lastName?: string
  body?: string | null
}) {
  const e164 = normalizePhone(args.phone)
  if (!e164) throw new Error('Invalid phone number')
  const now = new Date()
  const existing = await findContactByPhone(e164)

  const contact = existing
    ? await prisma.contact.update({
        where: { id: existing.id },
        data: {
          smsOptIn: true,
          smsOptInAt: now,
          smsOptInSource: args.source,
          smsOptOutAt: null,
          // Fill in a name only when the contact has none yet
          ...(!existing.firstName && args.firstName ? { firstName: args.firstName } : {}),
          ...(!existing.lastName && args.lastName ? { lastName: args.lastName } : {}),
        },
      })
    : await prisma.contact.create({
        data: {
          firstName: args.firstName ?? '',
          lastName: args.lastName ?? '',
          phone: formatPhone(e164),
          contactType: 'ORIGINATION',
          status: 'LEAD',
          notes: `Joined cash grain offer texts by ${args.source === 'WEBSITE' ? 'website sign-up' : 'texting a keyword'}.`,
          smsOptIn: true,
          smsOptInAt: now,
          smsOptInSource: args.source,
        },
      })

  await logSmsEvent({ phone: e164, action: 'OPT_IN', source: args.source, contactId: contact.id, body: args.body })
  return contact
}

/** Unsubscribes every contact with this phone number. */
export async function optOut(args: { phone: string; source: SmsSource; body?: string | null }) {
  const e164 = normalizePhone(args.phone)
  if (!e164) return
  const last4 = e164.slice(-4)
  const candidates = await prisma.contact.findMany({ where: { phone: { contains: last4 } } })
  const matches = candidates.filter((c) => c.phone && normalizePhone(c.phone) === e164)
  const now = new Date()
  for (const c of matches) {
    await prisma.contact.update({ where: { id: c.id }, data: { smsOptIn: false, smsOptOutAt: now } })
  }
  await logSmsEvent({
    phone: e164, action: 'OPT_OUT', source: args.source,
    contactId: matches[0]?.id ?? null, body: args.body,
  })
}
