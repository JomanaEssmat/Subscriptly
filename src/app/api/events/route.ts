import { NextResponse } from 'next/server'
import { getEvents } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const events = await getEvents()
    return NextResponse.json({ events })
  } catch (error) {
    console.error('GET /api/events failed', error)
    return NextResponse.json({ error: 'Failed to load events' }, { status: 500 })
  }
}
