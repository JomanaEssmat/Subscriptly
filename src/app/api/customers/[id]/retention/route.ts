import { NextResponse } from 'next/server'
import { sendRetentionOffer } from '@/lib/simulator'

export const dynamic = 'force-dynamic'

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  try {
    const result = await sendRetentionOffer(id)
    return NextResponse.json(result)
  } catch (error) {
    console.error('POST /api/customers/[id]/retention failed', error)
    return NextResponse.json({ error: 'Failed to send retention offer' }, { status: 500 })
  }
}
