/**
 * Prediction persistence + scoring helpers.
 * Scores are recomputed from live billing/usage data, never cached across
 * simulator mutations.
 */
import { db } from '@/lib/db'
import { computeFeatures, monthKey } from '@/lib/features'
import { predict, type Prediction, type RiskLevel } from '@/lib/churn-engine'

export type ScoreSummary = {
  scored: number
  high: number
  medium: number
  low: number
  revenueAtRisk: number
  mrr: number
}

export async function currentMonth(): Promise<string> {
  const state = await db.simState.findFirst()
  return state?.currentMonth ?? '2026-11'
}

type CustomerBundle = {
  id: string
  signupDate: Date
  subscription: {
    billingCycle: string
    mrr: number
    status: string
  }
  usageLogs: {
    periodStart: Date
    loginCount30d: number
    supportTicketsCount: number
    lastActiveAt: Date
  }[]
  invoices: { billedAt: Date; status: string }[]
}

export function featuresFor(customer: CustomerBundle, asOfMonth: string) {
  return computeFeatures({
    signupDate: customer.signupDate,
    billingCycle: customer.subscription.billingCycle === 'annual' ? 'annual' : 'monthly',
    usageLogs: customer.usageLogs,
    invoices: customer.invoices,
    asOfMonth,
  })
}

export function predictFor(customer: CustomerBundle, asOfMonth: string): Prediction {
  return predict(featuresFor(customer, asOfMonth))
}

export async function scoreAllActive(asOfMonthOverride?: string): Promise<ScoreSummary> {
  const asOfMonth = asOfMonthOverride ?? (await currentMonth())
  const customers = await db.customer.findMany({
    where: { subscription: { status: { not: 'canceled' } } },
    include: {
      plan: true,
      subscription: true,
      usageLogs: { orderBy: { periodStart: 'asc' } },
    },
  })

  const invoices = await db.invoice.findMany({ orderBy: { billedAt: 'asc' } })
  const invoicesByCustomer = new Map<string, { billedAt: Date; status: string }[]>()
  for (const inv of invoices) {
    const customerId = inv.subscriptionId.replace(/^sub_/, '')
    const list = invoicesByCustomer.get(customerId) ?? []
    list.push({ billedAt: inv.billedAt, status: inv.status })
    invoicesByCustomer.set(customerId, list)
  }

  const summary: ScoreSummary = { scored: 0, high: 0, medium: 0, low: 0, revenueAtRisk: 0, mrr: 0 }
  const rows: {
    id: string
    customerId: string
    riskScore: number
    riskLevel: string
    topReasons: string
    shapValues: string
    predictedAt: Date
  }[] = []
  const now = new Date()

  for (const customer of customers) {
    if (!customer.subscription) continue
    const prediction = predictFor(
      {
        id: customer.id,
        signupDate: customer.signupDate,
        subscription: customer.subscription,
        usageLogs: customer.usageLogs,
        invoices: invoicesByCustomer.get(customer.id) ?? [],
      },
      asOfMonth,
    )
    summary.scored++
    summary[prediction.riskLevel]++
    summary.mrr += customer.subscription.mrr
    if (prediction.riskLevel === 'high') summary.revenueAtRisk += customer.subscription.mrr

    rows.push({
      id: `pred_${customer.id}_${asOfMonth}`,
      customerId: customer.id,
      riskScore: prediction.riskScore,
      riskLevel: prediction.riskLevel,
      topReasons: JSON.stringify(prediction.reasons.slice(0, 3)),
      shapValues: JSON.stringify(prediction.shap),
      predictedAt: now,
    })
  }

  await db.$transaction([
    db.churnPrediction.deleteMany({ where: { customerId: { in: customers.map((c) => c.id) } } }),
    ...chunks(rows, 400).map((chunk) => db.churnPrediction.createMany({ data: chunk })),
  ])

  // Keep the rolling metric in sync with the freshly scored population.
  await db.monthlyMetric.updateMany({
    where: { month: asOfMonth },
    data: { revenueAtRisk: summary.revenueAtRisk },
  })

  return summary
}

export async function scoreCustomer(customerId: string): Promise<Prediction> {
  const asOfMonth = await currentMonth()
  const customer = await db.customer.findUnique({
    where: { id: customerId },
    include: {
      plan: true,
      subscription: true,
      usageLogs: { orderBy: { periodStart: 'asc' } },
    },
  })
  if (!customer || !customer.subscription) throw new Error('Customer not found')
  const invoices = await db.invoice.findMany({
    where: { subscriptionId: customer.subscription.id },
    orderBy: { billedAt: 'asc' },
  })
  return predictFor(
    {
      id: customer.id,
      signupDate: customer.signupDate,
      subscription: customer.subscription,
      usageLogs: customer.usageLogs,
      invoices: invoices.map((i) => ({ billedAt: i.billedAt, status: i.status })),
    },
    asOfMonth,
  )
}

export async function persistPrediction(
  customerId: string,
  prediction: Prediction,
): Promise<void> {
  await db.churnPrediction.deleteMany({ where: { customerId } })
  await db.churnPrediction.create({
    data: {
      customerId,
      riskScore: prediction.riskScore,
      riskLevel: prediction.riskLevel,
      topReasons: JSON.stringify(prediction.reasons.slice(0, 3)),
      shapValues: JSON.stringify(prediction.shap),
      predictedAt: new Date(),
    },
  })
}

function chunks<T>(arr: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

export function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

export { monthKey, type RiskLevel }
