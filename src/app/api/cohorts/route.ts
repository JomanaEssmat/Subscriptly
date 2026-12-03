import { NextResponse } from 'next/server'
import { getCohorts } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const cohorts = await getCohorts()
    return NextResponse.json(cohorts)
  } catch (error) {
    console.error('GET /api/cohorts failed', error)
    return NextResponse.json({ error: 'Failed to load cohorts' }, { status: 500 })
  }
}
