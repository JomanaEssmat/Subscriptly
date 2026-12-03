/**
 * Bulk-score every active subscription and refresh the revenue-at-risk metric.
 * Run after seeding / training / any simulator mutation.
 */
import { scoreAllActive } from '../src/lib/predictions'

async function main() {
  const started = Date.now()
  const summary = await scoreAllActive()
  console.log(
    `Scored ${summary.scored} active accounts in ${Date.now() - started}ms — ` +
      `high ${summary.high} | medium ${summary.medium} | low ${summary.low}`,
  )
  console.log(
    `MRR $${Math.round(summary.mrr).toLocaleString()} | revenue at risk $${Math.round(summary.revenueAtRisk).toLocaleString()}`,
  )
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
