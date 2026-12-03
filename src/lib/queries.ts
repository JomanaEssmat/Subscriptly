/**
 * Read-side queries for the three product views.
 */
import { db } from '@/lib/db'
import { monthKey, monthLabel } from '@/lib/predictions'
import { riskLevelOf, MODEL_INFO } from '@/lib/churn-engine'

export const CHURN_BENCHMARK = 3.5 // % monthly logo churn, SMB SaaS benchmark

export type AttentionItem = {
  id: string
  name: string
  company: string
  planName: string
  mrr: number
  riskScore: number
  riskLevel: 'high' | 'medium' | 'low'
  driver: string
  driverImpact: number
  billingCycle: string
  status: string
}

export type OverviewData = {
  asOfMonth: string
  asOfLabel: string
  kpis: {
    mrr: number
    mrrMoM: number
    arr: number
    activeSubscribers: number
    churnRate: number
    churnBenchmark: number
    revenueAtRisk: number
    revenueAtRiskCount: number
    riskAccounts: number
  }
  series: { month: string; label: string; mrr: number; retainedMrr: number }[]
  attention: AttentionItem[]
  riskCounts: { high: number; medium: number; low: number; total: number }
  model: {
    version: string
    trainedAt: string
    auc: number
    xgboostAuc: number
    samples: number
    features: number
  }
}

export async function getOverview(): Promise<OverviewData> {
  const state = await db.simState.findFirst()
  const asOfMonth = state?.currentMonth ?? '2026-11'

  const metrics = await db.monthlyMetric.findMany({ orderBy: { month: 'asc' } })
  const current = metrics.filter((m) => m.month <= asOfMonth).at(-1)
  const previous = metrics.filter((m) => m.month < asOfMonth).at(-1)

  const predictions = await db.churnPrediction.findMany({
    include: {
      customer: {
        include: {
          plan: true,
          subscription: true,
        },
      },
    },
  })

  const active = predictions.filter(
    (p) => p.customer.subscription && p.customer.subscription.status !== 'canceled',
  )
  const riskCounts = {
    high: active.filter((p) => riskLevelOf(p.riskScore) === 'high').length,
    medium: active.filter((p) => riskLevelOf(p.riskScore) === 'medium').length,
    low: active.filter((p) => riskLevelOf(p.riskScore) === 'low').length,
    total: active.length,
  }

  const mrr = current?.mrr ?? 0
  const prevMrr = previous?.mrr ?? mrr
  const mrrMoM = prevMrr > 0 ? ((mrr - prevMrr) / prevMrr) * 100 : 0

  const attention: AttentionItem[] = active
    .sort((a, b) => b.riskScore - a.riskScore || b.customer.subscription!.mrr - a.customer.subscription!.mrr)
    .slice(0, 3)
    .map((p) => {
      const reasons = JSON.parse(p.topReasons || '[]') as {
        text: string
        impactPp: number
        direction: string
      }[]
      const driver = reasons.find((r) => r.direction === 'risk') ?? reasons[0]
      return {
        id: p.customerId,
        name: p.customer.name,
        company: p.customer.company,
        planName: p.customer.plan.name,
        mrr: p.customer.subscription!.mrr,
        riskScore: p.riskScore,
        riskLevel: riskLevelOf(p.riskScore),
        driver: driver?.text ?? 'No dominant driver',
        driverImpact: driver?.impactPp ?? 0,
        billingCycle: p.customer.subscription!.billingCycle,
        status: p.customer.subscription!.status,
      }
    })

  return {
    asOfMonth,
    asOfLabel: monthLabel(asOfMonth),
    kpis: {
      mrr,
      mrrMoM,
      arr: mrr * 12,
      activeSubscribers: current?.activeSubscribers ?? 0,
      churnRate: current?.churnRate ?? 0,
      churnBenchmark: CHURN_BENCHMARK,
      revenueAtRisk: current?.revenueAtRisk ?? 0,
      revenueAtRiskCount: riskCounts.high,
      riskAccounts: riskCounts.high,
    },
    series: metrics
      .filter((m) => m.month <= asOfMonth)
      .map((m) => ({ month: m.month, label: monthLabel(m.month), mrr: m.mrr, retainedMrr: m.retainedMrr })),
    attention,
    riskCounts,
    model: {
      version: MODEL_INFO.version,
      trainedAt: MODEL_INFO.trainedAt,
      auc: MODEL_INFO.metrics.logisticAuc,
      xgboostAuc: MODEL_INFO.metrics.xgboostAuc,
      samples: MODEL_INFO.metrics.samples,
      features: MODEL_INFO.importance.length,
    },
  }
}

function monthsSince(signupDate: Date, asOfMonth: string) {
  const [y, m] = asOfMonth.split('-').map(Number)
  return Math.max(0, (y - signupDate.getUTCFullYear()) * 12 + (m - 1 - signupDate.getUTCMonth()))
}

export type CustomerListItem = {
  id: string
  name: string
  email: string
  company: string
  planName: string
  mrr: number
  billingCycle: string
  status: string
  riskScore: number
  riskLevel: 'high' | 'medium' | 'low'
  topReason: string
  tenureMonths: number
}

export type CustomerPage = {
  items: CustomerListItem[]
  total: number
  page: number
  pageSize: number
  counts: { all: number; high: number; medium: number; low: number }
}

export async function listCustomers(opts: {
  risk?: string
  q?: string
  page?: number
  pageSize?: number
}): Promise<CustomerPage> {
  const asOfMonth = (await db.simState.findFirst())?.currentMonth ?? '2026-11'
  const page = Math.max(1, opts.page ?? 1)
  const pageSize = Math.min(50, Math.max(1, opts.pageSize ?? 8))

  const predictions = await db.churnPrediction.findMany({
    where: {
      customer: {
        subscription: { status: { not: 'canceled' } },
        ...(opts.q
          ? {
              OR: [
                { name: { contains: opts.q } },
                { email: { contains: opts.q } },
                { company: { contains: opts.q } },
              ],
            }
          : {}),
      },
    },
    include: {
      customer: { include: { plan: true, subscription: true } },
    },
  })

  const all = predictions.map((p) => ({
    id: p.customerId,
    name: p.customer.name,
    email: p.customer.email,
    company: p.customer.company,
    planName: p.customer.plan.name,
    mrr: p.customer.subscription?.mrr ?? 0,
    billingCycle: p.customer.subscription?.billingCycle ?? 'monthly',
    status: p.customer.subscription?.status ?? 'active',
    riskScore: p.riskScore,
    riskLevel: riskLevelOf(p.riskScore),
    topReason: (JSON.parse(p.topReasons || '[]') as { text: string }[])[0]?.text ?? '',
    tenureMonths: monthsSince(p.customer.signupDate, asOfMonth),
  }))

  const counts = {
    all: all.length,
    high: all.filter((c) => c.riskLevel === 'high').length,
    medium: all.filter((c) => c.riskLevel === 'medium').length,
    low: all.filter((c) => c.riskLevel === 'low').length,
  }

  const filtered = opts.risk && opts.risk !== 'all' ? all.filter((c) => c.riskLevel === opts.risk) : all
  filtered.sort((a, b) => b.riskScore - a.riskScore || b.mrr - a.mrr)

  return {
    items: filtered.slice((page - 1) * pageSize, page * pageSize),
    total: filtered.length,
    page,
    pageSize,
    counts,
  }
}

export type CustomerDetail = {
  id: string
  name: string
  email: string
  company: string
  planName: string
  planPrice: number
  billingCycle: string
  status: string
  mrr: number
  tenureMonths: number
  signupDate: string
  currentPeriodEnd: string
  riskScore: number
  riskLevel: 'high' | 'medium' | 'low'
  reasons: {
    key: string
    label: string
    text: string
    value: number
    contribution: number
    impactPp: number
    direction: string
  }[]
  sparkline: { day: string; sessions: number }[]
  recentInvoices: { amount: number; status: string; billedAt: string; attemptCount: number }[]
  usageTrend: { month: string; logins: number; tickets: number }[]
}

export async function getCustomerDetail(id: string): Promise<CustomerDetail | null> {
  const asOfMonth = (await db.simState.findFirst())?.currentMonth ?? '2026-11'
  const customer = await db.customer.findUnique({
    where: { id },
    include: {
      plan: true,
      subscription: true,
      usageLogs: { orderBy: { periodStart: 'desc' }, take: 12 },
      predictions: { orderBy: { predictedAt: 'desc' }, take: 1 },
    },
  })
  if (!customer || !customer.subscription) return null

  const invoices = await db.invoice.findMany({
    where: { subscriptionId: customer.subscription.id },
    orderBy: { billedAt: 'desc' },
    take: 8,
  })

  const prediction = customer.predictions[0]
  const reasons = prediction ? (JSON.parse(prediction.topReasons || '[]') as CustomerDetail['reasons']) : []
  const latestUsage = customer.usageLogs[0]
  const sparkline = buildSparkline(id, latestUsage?.loginCount30d ?? 0)

  return {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    company: customer.company,
    planName: customer.plan.name,
    planPrice: customer.plan.monthlyPrice,
    billingCycle: customer.subscription.billingCycle,
    status: customer.subscription.status,
    mrr: customer.subscription.mrr,
    tenureMonths: monthsSince(customer.signupDate, asOfMonth),
    signupDate: customer.signupDate.toISOString().slice(0, 10),
    currentPeriodEnd: customer.subscription.currentPeriodEnd.toISOString().slice(0, 10),
    riskScore: prediction?.riskScore ?? 0,
    riskLevel: riskLevelOf(prediction?.riskScore ?? 0),
    reasons,
    sparkline,
    recentInvoices: invoices.map((inv) => ({
      amount: inv.amount,
      status: inv.status,
      billedAt: inv.billedAt.toISOString().slice(0, 10),
      attemptCount: inv.attemptCount,
    })),
    usageTrend: [...customer.usageLogs]
      .sort((a, b) => a.periodStart.getTime() - b.periodStart.getTime())
      .map((u) => ({ month: monthKey(u.periodStart), logins: u.loginCount30d, tickets: u.supportTicketsCount })),
  }
}

/** Deterministic 30-day session series derived from the monthly login count. */
function buildSparkline(customerId: string, monthlyLogins: number) {
  let seed = 0
  for (let i = 0; i < customerId.length; i++) seed = (seed * 31 + customerId.charCodeAt(i)) >>> 0
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  // Random walk keeps the series positive and natural-looking.
  const raw: number[] = []
  let level = 0.55
  for (let i = 0; i < 30; i++) {
    level = Math.min(1.35, Math.max(0.18, level + (rand() - 0.5) * 0.34))
    raw.push(level)
  }
  const total = raw.reduce((a, b) => a + b, 0) || 1
  const exact = raw.map((weight) => (weight / total) * monthlyLogins)
  const sessions = exact.map((value) => Math.floor(value))
  let remainder = Math.round(monthlyLogins) - sessions.reduce((a, b) => a + b, 0)
  const byFraction = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction)
  for (let k = 0; k < remainder; k++) sessions[byFraction[k % byFraction.length].index]++
  return sessions.map((count, i) => ({ day: `D${i + 1}`, sessions: count }))
}

export type CohortCell = { month: string; retention: number; retained: number } | null
export type CohortRow = { month: string; label: string; size: number; cells: CohortCell[] }
export type CohortData = {
  asOfMonth: string
  rows: CohortRow[]
  monthLabels: string[]
  insight: { title: string; body: string }
}

export async function getCohorts(): Promise<CohortData> {
  const state = await db.simState.findFirst()
  const asOfMonth = state?.currentMonth ?? '2026-11'
  const asOfStart = new Date(`${asOfMonth}-01T00:00:00.000Z`)

  const customers = await db.customer.findMany({
    include: { subscription: true },
  })

  const monthLabels: string[] = []
  const rows: CohortRow[] = []

  for (let offset = 6; offset >= 0; offset--) {
    const cohortStart = new Date(Date.UTC(asOfStart.getUTCFullYear(), asOfStart.getUTCMonth() - offset, 1))
    const key = monthKey(cohortStart)
    const cohort = customers.filter((c) => monthKey(c.signupDate) === key)
    const cells: CohortCell[] = []

    for (let k = 0; k <= 6; k++) {
      const cellStart = new Date(Date.UTC(cohortStart.getUTCFullYear(), cohortStart.getUTCMonth() + k, 1))
      const cellKey = monthKey(cellStart)
      if (cellKey > asOfMonth) {
        cells.push(null)
        continue
      }
      const cellEnd = new Date(Date.UTC(cellStart.getUTCFullYear(), cellStart.getUTCMonth() + 1, 0, 23, 59, 59, 999))
      // Month 0 is the cohort definition itself — always 100%.
      const retained =
        k === 0
          ? cohort.length
          : cohort.filter(
              (c) => c.subscription && (!c.subscription.canceledAt || c.subscription.canceledAt > cellEnd),
            ).length
      cells.push({
        month: cellKey,
        retention: cohort.length > 0 ? (retained / cohort.length) * 100 : 0,
        retained,
      })
      if (offset === 0) monthLabels.push(`M${k}`)
    }

    rows.push({
      month: key,
      label: monthLabel(key),
      size: cohort.length,
      cells,
    })
  }

  // AI insight derived from the matrix itself.
  const m1 = rows.filter((r) => r.cells[1] && r.size > 0)
  const avgM1 = m1.length ? m1.reduce((s, r) => s + r.cells[1]!.retention, 0) / m1.length : 0
  const worst = m1.reduce((a, b) => ((b.cells[1]!.retention < a.cells[1]!.retention ? b : a)), m1[0])
  const m0 = rows.filter((r) => r.cells[0] && r.size > 0)
  const avgM0 = m0.length ? m0.reduce((s, r) => s + r.cells[0]!.retention, 0) / m0.length : 0

  const insight = worst
    ? {
        title: 'Onboarding is the leakiest moment',
        body:
          `Month-1 retention averages ${avgM1.toFixed(1)}% across the last ${m1.length} cohorts. ` +
          `The ${worst.label} cohort is the weakest at ${worst.cells[1]!.retention.toFixed(1)}% ` +
          `(${(avgM1 - worst.cells[1]!.retention).toFixed(1)} pts below average) — prioritise guided onboarding ` +
          `and first-week activation for that segment.`,
      }
    : {
        title: 'Cohort data is still maturing',
        body: `Month-0 retention averages ${avgM0.toFixed(1)}%. Advance a billing cycle to populate the matrix.`,
      }

  return { asOfMonth, rows, monthLabels, insight }
}

export async function getEvents(limit = 6) {
  const events = await db.accountEvent.findMany({
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: { customer: { select: { name: true, company: true } } },
  })
  return events.map((e) => ({
    id: e.id,
    type: e.type,
    description: e.description,
    createdAt: e.createdAt.toISOString(),
    customer: e.customer,
  }))
}
