import { NextResponse } from 'next/server'
import { getOverview } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const overview = await getOverview()
    return NextResponse.json(overview)
  } catch (error) {
    console.error('GET /api/overview failed', error)
    return NextResponse.json({ error: 'Failed to load overview' }, { status: 500 })
  }
}
