import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/prisma'

export async function GET() {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const [contacts, events] = await Promise.all([
      prisma.contact.findMany({
        where: { OR: [{ smsOptIn: true }, { smsOptOutAt: { not: null } }] },
        select: {
          id: true, farmingEntityName: true, firstName: true, lastName: true, phone: true,
          smsOptIn: true, smsOptInAt: true, smsOptInSource: true, smsOptOutAt: true,
          riceList: true, cornList: true, soybeanList: true,
        },
        orderBy: [{ smsOptIn: 'desc' }, { smsOptInAt: 'desc' }],
      }),
      prisma.smsEvent.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { contact: { select: { id: true, firstName: true, lastName: true, farmingEntityName: true } } },
      }),
    ])
    return NextResponse.json({ contacts, events })
  } catch (err) {
    console.error(err)
    return NextResponse.json({ error: 'Failed to load subscribers' }, { status: 500 })
  }
}
