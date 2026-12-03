/**
 * Live simulator: advances the billing cycle and replays Stripe-style events.
 * Every mutation is followed by a full re-score so the dashboard, radar and
 * cohort matrix update from real data — nothing is mocked in the UI.
 */
import { db } from '@/lib/db'
import {
  addMonths,
  endOfMonth,
  monthKey,
  parseMonth,
} from '@/lib/features'
import { riskLevelOf, type Prediction } from '@/lib/churn-engine'
import { currentMonth, persistPrediction, scoreAllActive, scoreCustomer } from '@/lib/predictions'
import { CANCEL_REASONS, COMPANIES, COMPANY_SUFFIX, FIRST_NAMES, LAST_NAMES, PLANS } from '@/lib/catalog'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const randInt = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)]
const chance = (p: number) => Math.random() < p

function pickPlan() {
  const r = Math.random()
  let acc = 0
  for (const p of PLANS) {
    acc += p.weight
    if (r <= acc) return p
  }
  return PLANS[0]
}

export type SimResult = {
  action: string
  month: string
  summary: string
  churned: number
  newSubscribers: number
  mrr: number
  revenueAtRisk: number
}

async function computeMetricFor(month: string) {
  const start = parseMonth(month)
  const end = endOfMonth(month)
  const subs = await db.subscription.findMany({ include: { customer: true } })

  let mrr = 0
  let active = 0
  let startingMrr = 0
  let churnedMrr = 0
  let newSubscribers = 0

  for (const s of subs) {
    const activeAtStart = s.startedAt < start && (!s.canceledAt || s.canceledAt >= start)
    const activeAtEnd = s.startedAt <= end && (!s.canceledAt || s.canceledAt > end)
    if (activeAtStart) startingMrr += s.mrr
    if (activeAtEnd) {
      mrr += s.mrr
      active++
    }
    if (s.canceledAt && s.canceledAt > start && s.canceledAt <= end) churnedMrr += s.mrr
    if (monthKey(s.customer.signupDate) === month) newSubscribers++
  }

  return {
    month,
    mrr,
    retainedMrr: mrr,
    activeSubscribers: active,
    churnRate: startingMrr > 0 ? (churnedMrr / startingMrr) * 100 : 0,
    newSubscribers,
    revenueAtRisk: 0,
  }
}

export async function advanceBillingCycle(): Promise<SimResult> {
  const state = await db.simState.findFirstOrThrow({ where: { id: 'default' } })
  const fromMonth = state.currentMonth
  const nextMonth = monthKey(addMonths(parseMonth(fromMonth), 1))
  const nextStart = parseMonth(nextMonth)
  const nextEnd = endOfMonth(nextMonth)

  const customers = await db.customer.findMany({
    where: { subscription: { status: { not: 'canceled' } } },
    include: {
      plan: true,
      subscription: true,
      predictions: { orderBy: { predictedAt: 'desc' }, take: 1 },
      usageLogs: { orderBy: { periodStart: 'desc' }, take: 1 },
    },
  })

  const usageRows: {
    customerId: string
    periodStart: Date
    loginCount30d: number
    featuresUsed: number
    supportTicketsCount: number
    lastActiveAt: Date
  }[] = []
  const invoiceRows: {
    subscriptionId: string
    amount: number
    status: string
    attemptCount: number
    billedAt: Date
  }[] = []
  const subscriptionUpdates: {
    id: string
    status: string
    canceledAt: Date | null
    cancelReason: string | null
    currentPeriodEnd: Date
  }[] = []

  let churned = 0
  let churnedMrr = 0

  for (const customer of customers) {
    const sub = customer.subscription
    if (!sub) continue
    const risk = customer.predictions[0]?.riskScore ?? 0.12
    const prevLogins = customer.usageLogs[0]?.loginCount30d ?? 8

    // Usage drifts with risk: healthy accounts grow, distressed ones decay.
    const drift = clamp(1 + (risk - 0.3) * 0.55 + (Math.random() - 0.5) * 0.16, 0.5, 1.22)
    const logins = clamp(Math.round(prevLogins * drift), 0, 60)
    const level = riskLevelOf(risk)
    const tickets =
      level === 'high' ? randInt(1, 4) : level === 'medium' ? (chance(0.45) ? randInt(1, 2) : 0) : chance(0.15) ? 1 : 0
    const activityDay = level === 'high' ? randInt(1, 13) : level === 'medium' ? randInt(9, 22) : randInt(16, 27)
    const lastActiveAt = new Date(Date.UTC(nextStart.getUTCFullYear(), nextStart.getUTCMonth(), activityDay, randInt(9, 20)))

    usageRows.push({
      customerId: customer.id,
      periodStart: nextStart,
      loginCount30d: logins,
      featuresUsed: clamp(Math.round(logins * 0.45) + 1, 0, 24),
      supportTicketsCount: tickets,
      lastActiveAt,
    })

    // Billing
    const isAnnual = sub.billingCycle === 'annual'
    const signupMonthIndex = sub.startedAt.getUTCFullYear() * 12 + sub.startedAt.getUTCMonth()
    const monthIndex = nextStart.getUTCFullYear() * 12 + nextStart.getUTCMonth()
    const shouldBill = !isAnnual || (monthIndex - signupMonthIndex) % 12 === 0
    let failedThisMonth = false
    if (shouldBill) {
      const failP = clamp(0.015 + risk * 0.5, 0.015, 0.55) * (isAnnual ? 0.5 : 1)
      failedThisMonth = chance(failP)
      invoiceRows.push({
        subscriptionId: sub.id,
        amount: isAnnual ? customer.plan.annualPrice : customer.plan.monthlyPrice,
        status: failedThisMonth ? 'failed' : 'paid',
        attemptCount: failedThisMonth ? randInt(1, 3) : 1,
        billedAt: new Date(Date.UTC(nextStart.getUTCFullYear(), nextStart.getUTCMonth(), clamp(sub.startedAt.getUTCDate(), 1, 28), randInt(7, 11))),
      })
    }

    // Churn follows the model's own risk estimate.
    const churnP = risk * 0.1 * (isAnnual ? 0.6 : 1)
    if (chance(churnP)) {
      churned++
      churnedMrr += sub.mrr
      subscriptionUpdates.push({
        id: sub.id,
        status: 'canceled',
        canceledAt: nextEnd,
        cancelReason: pick(CANCEL_REASONS),
        currentPeriodEnd: nextEnd,
      })
    } else {
      subscriptionUpdates.push({
        id: sub.id,
        status: failedThisMonth ? 'past_due' : 'active',
        canceledAt: null,
        cancelReason: null,
        currentPeriodEnd:
          sub.currentPeriodEnd <= nextEnd
            ? addMonths(sub.currentPeriodEnd, isAnnual ? 12 : 1)
            : sub.currentPeriodEnd,
      })
    }
  }

  // New signups keep the growth story moving.
  const newCount = randInt(150, 185)
  for (let i = 0; i < newCount; i++) {
    const plan = pickPlan()
    const billingCycle = chance(0.3) ? 'annual' : 'monthly'
    const signupDay = randInt(1, 26)
    const signupDate = new Date(Date.UTC(nextStart.getUTCFullYear(), nextStart.getUTCMonth(), signupDay, randInt(8, 18)))
    const firstName = pick(FIRST_NAMES)
    const lastName = pick(LAST_NAMES)
    const company = `${pick(COMPANIES)} ${pick(COMPANY_SUFFIX)}`
    const id = `cust_${nextMonth.replace('-', '')}_${i}_${Math.random().toString(36).slice(2, 6)}`
    const email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${Math.random().toString(36).slice(2, 6)}@${company.split(' ')[0].toLowerCase()}.com`
    const mrr = billingCycle === 'monthly' ? plan.monthlyPrice : plan.annualPrice / 12
    const level = chance(0.62) ? 'low' : chance(0.55) ? 'medium' : 'high'
    const logins = level === 'low' ? randInt(14, 38) : level === 'medium' ? randInt(8, 20) : randInt(2, 9)
    const activityDay = level === 'low' ? randInt(16, 27) : level === 'medium' ? randInt(10, 22) : randInt(1, 12)
    const lastActiveAt = new Date(Date.UTC(nextStart.getUTCFullYear(), nextStart.getUTCMonth(), Math.max(activityDay, signupDay + 1), randInt(9, 20)))

    await db.customer.create({
      data: {
        id,
        orgId: 'org_subscriptly',
        name: `${firstName} ${lastName}`,
        email,
        company,
        planId: plan.id,
        signupDate,
        lastActiveAt,
      },
    })
    await db.subscription.create({
      data: {
        id: `sub_${id}`,
        customerId: id,
        planId: plan.id,
        status: 'active',
        billingCycle,
        mrr,
        startedAt: signupDate,
        currentPeriodEnd: addMonths(signupDate, billingCycle === 'annual' ? 12 : 1),
      },
    })
    usageRows.push({
      customerId: id,
      periodStart: nextStart,
      loginCount30d: logins,
      featuresUsed: clamp(Math.round(logins * 0.45) + 1, 0, 24),
      supportTicketsCount: level === 'high' ? randInt(1, 3) : 0,
      lastActiveAt,
    })
    invoiceRows.push({
      subscriptionId: `sub_${id}`,
      amount: billingCycle === 'monthly' ? plan.monthlyPrice : plan.annualPrice,
      status: chance(0.06) ? 'failed' : 'paid',
      attemptCount: 1,
      billedAt: signupDate,
    })
  }

  await db.usageLog.createMany({ data: usageRows })
  await db.invoice.createMany({ data: invoiceRows })
  for (const update of subscriptionUpdates) {
    await db.subscription.update({ where: { id: update.id }, data: update })
  }
  await db.customer.updateMany({
    where: { id: { in: customers.map((c) => c.id) } },
    data: { lastActiveAt: nextEnd },
  })

  const summary = await scoreAllActive(nextMonth)
  const metric = await computeMetricFor(nextMonth)
  await db.simState.update({
    where: { id: 'default' },
    data: { currentMonth: nextMonth, lastAction: `Billing cycle advanced to ${nextMonth}` },
  })
  await db.monthlyMetric.upsert({
    where: { month: nextMonth },
    create: { ...metric, revenueAtRisk: summary.revenueAtRisk },
    update: { ...metric, revenueAtRisk: summary.revenueAtRisk },
  })

  await db.accountEvent.create({
    data: {
      type: 'billing_cycle',
      description: `Billing cycle advanced to ${nextMonth} — ${newCount} new subscriptions, ${churned} churned`,
    },
  })

  return {
    action: 'advance',
    month: nextMonth,
    summary: `Advanced to ${nextMonth}: ${newCount} new subscriptions, ${churned} churned, ${Math.round(metric.churnRate * 10) / 10}% churn.`,
    churned,
    newSubscribers: newCount,
    mrr: summary.mrr,
    revenueAtRisk: summary.revenueAtRisk,
  }
}

export async function triggerPaymentFailure(customerId?: string): Promise<{
  action: string
  customer: { id: string; name: string; company: string; mrr: number }
  prediction: Prediction
  summary: string
}> {
  let target: { id: string; name: string; company: string; subscription: { id: string; mrr: number } | null }

  if (customerId) {
    const found = await db.customer.findUnique({
      where: { id: customerId },
      include: { subscription: true },
    })
    if (!found) throw new Error('Customer not found')
    target = found
  } else {
    // Pick the highest-MRR medium-risk account so the effect is visible.
    const candidate = await db.churnPrediction.findFirst({
      where: {
        riskLevel: 'medium',
        customer: { subscription: { status: 'active' } },
      },
      orderBy: { customer: { subscription: { mrr: 'desc' } } },
      include: { customer: { include: { subscription: true } } },
    })
    if (!candidate) throw new Error('No eligible customer')
    target = candidate.customer
  }

  const subscription = target.subscription
  if (!subscription) throw new Error('Customer has no subscription')

  const asOfMonth = await currentMonth()
  const monthStart = parseMonth(asOfMonth)
  let invoice = await db.invoice.findFirst({
    where: { subscriptionId: subscription.id },
    orderBy: { billedAt: 'desc' },
  })

  if (!invoice) {
    invoice = await db.invoice.create({
      data: {
        subscriptionId: subscription.id,
        amount: 0,
        status: 'failed',
        attemptCount: 1,
        billedAt: monthStart,
      },
    })
  }

  await db.invoice.update({
    where: { id: invoice.id },
    data: { status: 'failed', attemptCount: Math.min(4, invoice.attemptCount + 1) },
  })
  await db.subscription.update({
    where: { id: subscription.id },
    data: { status: 'past_due' },
  })

  const prediction = await scoreCustomer(target.id)
  await persistPrediction(target.id, prediction)

  await db.accountEvent.create({
    data: {
      customerId: target.id,
      type: 'payment_failed',
      description: `Stripe webhook: payment failed for ${target.company} — risk recalculated (${Math.round(prediction.riskScore * 100)}%)`,
    },
  })

  const highRisk = await db.churnPrediction.findMany({
    where: { riskLevel: 'high' },
    include: { customer: { include: { subscription: true } } },
  })
  const revenueAtRisk = highRisk
    .filter((p) => p.customer.subscription?.status !== 'canceled')
    .reduce((sum, p) => sum + (p.customer.subscription?.mrr ?? 0), 0)
  await db.monthlyMetric.update({ where: { month: asOfMonth }, data: { revenueAtRisk } })

  return {
    action: 'payment-failure',
    customer: { id: target.id, name: target.name, company: target.company, mrr: subscription.mrr },
    prediction,
    summary: `Payment failed for ${target.company} — churn risk now ${Math.round(prediction.riskScore * 100)}% (${riskLevelOf(prediction.riskScore)}).`,
  }
}

export async function sendRetentionOffer(customerId: string): Promise<{
  prediction: Prediction
  summary: string
}> {
  const customer = await db.customer.findUnique({
    where: { id: customerId },
    include: {
      subscription: true,
      usageLogs: { orderBy: { periodStart: 'desc' }, take: 1 },
    },
  })
  if (!customer || !customer.subscription) throw new Error('Customer not found')

  const asOfMonth = await currentMonth()
  const lastInvoice = await db.invoice.findFirst({
    where: { subscriptionId: customer.subscription.id },
    orderBy: { billedAt: 'desc' },
  })
  if (lastInvoice?.status === 'failed') {
    await db.invoice.update({ where: { id: lastInvoice.id }, data: { status: 'paid' } })
  }

  const latestUsage = customer.usageLogs[0]
  if (latestUsage && monthKey(latestUsage.periodStart) === asOfMonth) {
    await db.usageLog.update({
      where: { id: latestUsage.id },
      data: {
        loginCount30d: latestUsage.loginCount30d + 6,
        supportTicketsCount: Math.max(0, latestUsage.supportTicketsCount - 1),
        lastActiveAt: endOfMonth(asOfMonth),
      },
    })
  }

  if (customer.subscription.status === 'past_due') {
    await db.subscription.update({ where: { id: customer.subscription.id }, data: { status: 'active' } })
  }

  const prediction = await scoreCustomer(customerId)
  await persistPrediction(customerId, prediction)

  await db.accountEvent.create({
    data: {
      customerId,
      type: 'retention_offer',
      description: `20% retention offer accepted by ${customer.company} — payment recovered, risk now ${Math.round(prediction.riskScore * 100)}%`,
    },
  })

  const highRisk = await db.churnPrediction.findMany({
    where: { riskLevel: 'high' },
    include: { customer: { include: { subscription: true } } },
  })
  const revenueAtRisk = highRisk
    .filter((p) => p.customer.subscription?.status !== 'canceled')
    .reduce((sum, p) => sum + (p.customer.subscription?.mrr ?? 0), 0)
  await db.monthlyMetric.update({ where: { month: asOfMonth }, data: { revenueAtRisk } })

  return {
    prediction,
    summary: `Retention offer sent — risk recalculated to ${Math.round(prediction.riskScore * 100)}%.`,
  }
}
