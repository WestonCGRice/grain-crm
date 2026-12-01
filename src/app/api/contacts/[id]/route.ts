import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { auth } from '@/auth'
import { logSmsEvent } from '@/lib/sms'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const contact = await prisma.contact.findUnique({
      where: { id },
      include: {
        commodityContacts: true,
        interactions: { orderBy: { date: 'desc' } },
        deals: {
          where: { deletedAt: null },
          orderBy: { dealDate: 'desc' },
          include: { pickedUpLocation: true, deliveredLocation: true },
        },
      },
    })
    if (!contact) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json(contact)
  } catch (err) {
    console.error(err)
    return NextResponse.json({ error: 'Failed to fetch contact' }, { status: 500 })
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await req.json()
    const {
      farmingEntityName, firstName, lastName, email, phone, company, title,
      address, city, state, zip, notes, status, contactType,
      riceList, cornList, soybeanList, smsOptIn,
      riceRoughExport, riceRoughDomestic, soybeansDomestic, soybeansExport, cornDomestic, cornExport,
      riceAcres, cornAcres, soybeanAcres, riceEstYield, cornEstYield, soybeanEstYield,
    } = body

    // Text-program consent. Staff can turn texts on only for a contact who
    // hasn't opted out: someone who texted STOP must re-join themselves by
    // texting GRAIN or START. Every change is logged as proof of consent.
    const before = await prisma.contact.findUnique({
      where: { id },
      select: { smsOptIn: true, smsOptOutAt: true, phone: true },
    })
    if (!before) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const wantsSms = smsOptIn ?? false
    let smsData: { smsOptIn?: boolean; smsOptInAt?: Date; smsOptInSource?: string; smsOptOutAt?: Date } = {}
    let smsEvent: 'OPT_IN' | 'OPT_OUT' | null = null
    if (wantsSms && !before.smsOptIn) {
      if (before.smsOptOutAt) {
        return NextResponse.json(
          { error: 'This contact opted out of texts. They have to text GRAIN or START to (501) 961-4407 to re-join.' },
          { status: 400 },
        )
      }
      smsData = { smsOptIn: true, smsOptInAt: new Date(), smsOptInSource: 'STAFF' }
      smsEvent = 'OPT_IN'
    } else if (!wantsSms && before.smsOptIn) {
      smsData = { smsOptIn: false, smsOptOutAt: new Date() }
      smsEvent = 'OPT_OUT'
    }

    const contact = await prisma.contact.update({
      where: { id },
      data: {
        farmingEntityName: farmingEntityName || null,
        firstName, lastName,
        email: email || null, phone: phone || null,
        company: company || null, title: title || null,
        address: address || null, city: city || null,
        state: state || null, zip: zip || null,
        notes: notes || null,
        status,
        ...(contactType ? { contactType } : {}),
        riceList: riceList ?? false, cornList: cornList ?? false, soybeanList: soybeanList ?? false,
        ...smsData,
        riceRoughExport: riceRoughExport ?? false, riceRoughDomestic: riceRoughDomestic ?? false,
        soybeansDomestic: soybeansDomestic ?? false, soybeansExport: soybeansExport ?? false,
        cornDomestic: cornDomestic ?? false, cornExport: cornExport ?? false,
        riceAcres: riceAcres ? parseFloat(riceAcres) : null,
        cornAcres: cornAcres ? parseFloat(cornAcres) : null,
        soybeanAcres: soybeanAcres ? parseFloat(soybeanAcres) : null,
        riceEstYield: riceEstYield ? parseFloat(riceEstYield) : null,
        cornEstYield: cornEstYield ? parseFloat(cornEstYield) : null,
        soybeanEstYield: soybeanEstYield ? parseFloat(soybeanEstYield) : null,
      },
    })
    if (smsEvent && (contact.phone || before.phone)) {
      const session = await auth()
      await logSmsEvent({
        phone: (contact.phone || before.phone)!,
        action: smsEvent,
        source: 'STAFF',
        contactId: id,
        body: `Changed by ${session?.user?.name ?? 'staff'} in the CRM`,
      })
    }
    return NextResponse.json(contact)
  } catch (err) {
    console.error(err)
    return NextResponse.json({ error: 'Failed to update contact' }, { status: 500 })
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    await prisma.contact.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error(err)
    return NextResponse.json({ error: 'Failed to delete contact' }, { status: 500 })
  }
}
