import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { auth } from '@/auth'
import { logSmsEvent } from '@/lib/sms'

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const search = searchParams.get('search') ?? ''
    const status = searchParams.get('status') ?? ''
    const contactType = searchParams.get('type') ?? ''

    const contacts = await prisma.contact.findMany({
      where: {
        AND: [
          contactType ? { contactType: contactType as never } : {},
          search
            ? {
                OR: [
                  { firstName: { contains: search, mode: 'insensitive' } },
                  { lastName: { contains: search, mode: 'insensitive' } },
                  { email: { contains: search, mode: 'insensitive' } },
                  { company: { contains: search, mode: 'insensitive' } },
                  { farmingEntityName: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {},
          status ? { status: status as never } : {},
        ],
      },
      include: {
        commodityContacts: true,
        _count: { select: { interactions: true, deals: true } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    })
    return NextResponse.json(contacts)
  } catch (err) {
    console.error(err)
    return NextResponse.json({ error: 'Failed to fetch contacts' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const {
      farmingEntityName, firstName, lastName, email, phone, company, title,
      address, city, state, zip, notes, status, contactType,
      riceList, cornList, soybeanList, smsOptIn,
      riceRoughExport, riceRoughDomestic, soybeansDomestic, soybeansExport, cornDomestic, cornExport,
      riceAcres, cornAcres, soybeanAcres, riceEstYield, cornEstYield, soybeanEstYield,
    } = body

    const contact = await prisma.contact.create({
      data: {
        farmingEntityName: farmingEntityName || null,
        firstName, lastName,
        email: email || null, phone: phone || null,
        company: company || null, title: title || null,
        address: address || null, city: city || null,
        state: state || null, zip: zip || null,
        notes: notes || null,
        status: status ?? 'LEAD',
        contactType: contactType ?? 'ORIGINATION',
        riceList: riceList ?? false, cornList: cornList ?? false, soybeanList: soybeanList ?? false,
        ...(smsOptIn && phone
          ? { smsOptIn: true, smsOptInAt: new Date(), smsOptInSource: 'STAFF' }
          : {}),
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
    if (contact.smsOptIn && contact.phone) {
      const session = await auth()
      await logSmsEvent({
        phone: contact.phone, action: 'OPT_IN', source: 'STAFF', contactId: contact.id,
        body: `Added by ${session?.user?.name ?? 'staff'} in the CRM`,
      })
    }
    return NextResponse.json(contact, { status: 201 })
  } catch (err) {
    console.error(err)
    return NextResponse.json({ error: 'Failed to create contact' }, { status: 500 })
  }
}
