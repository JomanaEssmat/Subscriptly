/**
 * Parity check: the TypeScript engine must reproduce the Python model exactly.
 * Compares feature vectors and calibrated scores for the sampled customer-months
 * emitted by scripts/train_model.py.
 */
import { readFileSync } from 'node:fs'
import { db } from '../src/lib/db'
import { computeFeatures } from '../src/lib/features'
import { predict } from '../src/lib/churn-engine'
import { FEATURE_KEYS } from '../src/lib/features'

type FixtureRow = {
  customerId: string
  period: string
  features: Record<string, number>
  score: number
}

async function main() {
  const fixture = JSON.parse(readFileSync('scripts/parity_expected.json', 'utf8')) as FixtureRow[]
  let maxFeatureDiff = 0
  let maxScoreDiff = 0

  for (const row of fixture) {
    const customer = await db.customer.findUnique({
      where: { id: row.customerId },
      include: {
        plan: true,
        subscription: true,
        usageLogs: { orderBy: { periodStart: 'asc' } },
      },
    })
    if (!customer || !customer.subscription) throw new Error(`Missing customer ${row.customerId}`)
    const invoices = await db.invoice.findMany({
      where: { subscriptionId: customer.subscription.id },
      orderBy: { billedAt: 'asc' },
    })

    const features = computeFeatures({
      signupDate: customer.signupDate,
      billingCycle: customer.subscription.billingCycle === 'annual' ? 'annual' : 'monthly',
      usageLogs: customer.usageLogs,
      invoices,
      asOfMonth: row.period,
    })

    for (const key of FEATURE_KEYS) {
      maxFeatureDiff = Math.max(maxFeatureDiff, Math.abs(features[key] - row.features[key]))
    }

    const prediction = predict(features)
    maxScoreDiff = Math.max(maxScoreDiff, Math.abs(prediction.riskScore - row.score))
  }

  console.log(`Checked ${fixture.length} customer-months`)
  console.log(`Max feature diff: ${maxFeatureDiff.toExponential(3)}`)
  console.log(`Max score diff:   ${maxScoreDiff.toExponential(3)}`)
  if (maxFeatureDiff > 1e-9 || maxScoreDiff > 1e-9) {
    console.error('PARITY FAILED')
    process.exit(1)
  }
  console.log('PARITY OK')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
