import { NextResponse, type NextRequest } from 'next/server'
import { listCustomers } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const risk = params.get('risk') ?? 'all'
  const q = params.get('q') ?? ''
  const page = Number(params.get('page') ?? '1')
  try {
    const result = await listCustomers({ risk, q, page })
    return NextResponse.json(result)
  } catch (error) {
    console.error('GET /api/customers failed', error)
    return NextResponse.json({ error: 'Failed to load customers' }, { status: 500 })
  }
}
