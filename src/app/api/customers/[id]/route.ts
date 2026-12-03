import { NextResponse, type NextRequest } from 'next/server'
import { getCustomerDetail } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  try {
    const detail = await getCustomerDetail(id)
    if (!detail) return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
    return NextResponse.json(detail)
  } catch (error) {
    console.error('GET /api/customers/[id] failed', error)
    return NextResponse.json({ error: 'Failed to load customer' }, { status: 500 })
  }
}
