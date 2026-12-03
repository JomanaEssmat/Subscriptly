import { NextResponse } from 'next/server'
import { advanceBillingCycle, triggerPaymentFailure } from '@/lib/simulator'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  let body: { action?: string; customerId?: string } = {}
  try {
    body = await request.json()
  } catch {
    // empty body is fine
  }

  try {
    if (body.action === 'advance') {
      const result = await advanceBillingCycle()
      return NextResponse.json(result)
    }
    if (body.action === 'payment-failure') {
      const result = await triggerPaymentFailure(body.customerId)
      return NextResponse.json(result)
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (error) {
    console.error('POST /api/simulate failed', error)
    return NextResponse.json({ error: 'Simulation failed' }, { status: 500 })
  }
}
