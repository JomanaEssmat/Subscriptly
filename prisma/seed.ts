/**
 * Subscriptly — synthetic data seeder.
 *
 * Generates a 12-month B2B SaaS dataset (Dec 2025 → Nov 2026) with the
 * behavioural correlations the churn model is supposed to learn:
 *   - declining login velocity
 *   - failed invoices / dunning attempts
 *   - rising support ticket volume
 *   - short tenure + high plan value
 *
 * Run with: bun run prisma/seed.ts
 */
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()

// ---------------------------------------------------------------------------
// Demo timeline
// ---------------------------------------------------------------------------
const TODAY = new Date('2026-12-04T12:00:00.000Z') // demo anchor (UTC)
const AS_OF_MONTH = '2026-11' // last complete billing month
const MONTH_KEYS = [
  '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05',
  '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11',
]
const SIGNUP_WEIGHTS = [67, 79, 95, 112, 131, 152, 174, 197, 219, 238, 255, 280]
const TARGET_CUSTOMERS = 2000

// ---------------------------------------------------------------------------
// Deterministic RNG (mulberry32)
// ---------------------------------------------------------------------------
function mulberry32(seed: number) {
  let a = seed
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20261204)
const randInt = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min
const chance = (p: number) => rand() < p
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)]
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
function gaussian(mean: number, sd: number) {
  let u = 0
  let v = 0
  while (u === 0) u = rand()
  while (v === 0) v = rand()
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

// ---------------------------------------------------------------------------
// Date helpers (UTC)
// ---------------------------------------------------------------------------
function parseMonth(key: string) {
  const [y, m] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1))
}
function monthKey(d: Date) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
function addMonths(d: Date, n: number) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1))
}
function endOfMonth(key: string) {
  const start = parseMonth(key)
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0, 23, 59, 59, 999))
}
function daysInMonth(key: string) {
  return endOfMonth(key).getUTCDate()
}
function dateOnDay(key: string, day: number, hour = 12) {
  const d = parseMonth(key)
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), clamp(day, 1, daysInMonth(key)), hour))
}
function monthsBetween(a: Date, b: Date) {
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth())
}

// ---------------------------------------------------------------------------
// Catalogues
// ---------------------------------------------------------------------------
import {
  PLANS,
  FIRST_NAMES,
  LAST_NAMES,
  COMPANIES,
  COMPANY_SUFFIX,
  CANCEL_REASONS,
} from '../src/lib/catalog'

type Profile = 'healthy' | 'declining' | 'atRisk'

function pickPlan() {
  const r = rand()
  let acc = 0
  for (const p of PLANS) {
    acc += p.weight
    if (r <= acc) return p
  }
  return PLANS[0]
}

function pickProfile(): Profile {
  const r = rand()
  if (r < 0.58) return 'healthy'
  if (r < 0.83) return 'declining'
  return 'atRisk'
}

// ---------------------------------------------------------------------------
// In-memory generation
// ---------------------------------------------------------------------------
type CustomerRow = {
  id: string
  name: string
  email: string
  company: string
  planId: string
  signupDate: Date
  lastActiveAt: Date
  subscription: {
    id: string
    status: 'active' | 'past_due' | 'canceled'
    billingCycle: 'monthly' | 'annual'
    mrr: number
    startedAt: Date
    currentPeriodEnd: Date
    canceledAt: Date | null
    cancelReason: string | null
    planId: string
  }
  usage: {
    customerId: string
    periodStart: Date
    loginCount30d: number
    featuresUsed: number
    supportTicketsCount: number
    lastActiveAt: Date
  }[]
  invoices: {
    subscriptionId: string
    amount: number
    status: 'paid' | 'failed'
    attemptCount: number
    billedAt: Date
  }[]
}

const customers: CustomerRow[] = []
const usageRows: CustomerRow['usage'] = []
const invoiceRows: CustomerRow['invoices'] = []

const profileParams: Record<Profile, { base: [number, number]; decay: [number, number]; fail: number; churn: number }> = {
  healthy: { base: [14, 38], decay: [1.02, 0.08], fail: 0.015, churn: 0.0045 },
  declining: { base: [10, 22], decay: [0.86, 0.05], fail: 0.10, churn: 0.018 },
  atRisk: { base: [4, 11], decay: [0.80, 0.06], fail: 0.38, churn: 0.045 },
}

// Distribute 2,000 customers across signup months using the weights.
const signupCounts: number[] = []
let allocated = 0
for (let i = 0; i < MONTH_KEYS.length; i++) {
  const n = i === MONTH_KEYS.length - 1
    ? TARGET_CUSTOMERS - allocated
    : Math.round((SIGNUP_WEIGHTS[i] / SIGNUP_WEIGHTS.reduce((a, b) => a + b, 0)) * TARGET_CUSTOMERS)
  signupCounts.push(n)
  allocated += n
}
// Fix rounding drift on the last bucket.
signupCounts[MONTH_KEYS.length - 1] = TARGET_CUSTOMERS - signupCounts.slice(0, -1).reduce((a, b) => a + b, 0)

let customerIndex = 0
const usedEmails = new Set<string>()
for (let mIdx = 0; mIdx < MONTH_KEYS.length; mIdx++) {
  const month = MONTH_KEYS[mIdx]
  const count = signupCounts[mIdx]
  for (let i = 0; i < count; i++) {
    const plan = pickPlan()
    const profile = pickProfile()
    const billingCycle: 'monthly' | 'annual' = chance(0.32) ? 'annual' : 'monthly'
    const signupDay = randInt(1, Math.min(27, daysInMonth(month)))
    const signupDate = dateOnDay(month, signupDay, randInt(8, 18))
    const firstName = pick(FIRST_NAMES)
    const lastName = pick(LAST_NAMES)
    const company = `${pick(COMPANIES)} ${pick(COMPANY_SUFFIX)}`
    const id = `cust_${String(customerIndex).padStart(5, '0')}`
    let email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${randInt(2, 999)}@${company
      .split(' ')[0]
      .toLowerCase()}.com`
    while (usedEmails.has(email)) {
      email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${randInt(100, 9999)}@${company
        .split(' ')[0]
        .toLowerCase()}.com`
    }
    usedEmails.add(email)
    customerIndex++

    const mrr = billingCycle === 'monthly' ? plan.monthlyPrice : plan.annualPrice / 12
    const params = profileParams[profile]
    let logins = randInt(params.base[0], params.base[1])
    let lastActive = signupDate
    let canceledAt: Date | null = null
    let cancelReason: string | null = null
    let lastInvoiceFailed = false
    let periodEnd: Date = new Date(Date.UTC(2027, 0, 1))
    let previousLogins = 0
    const recentFailures: boolean[] = []

    const startIdx = mIdx
    for (let uIdx = startIdx; uIdx < MONTH_KEYS.length; uIdx++) {
      const usageMonth = MONTH_KEYS[uIdx]
      const tenure = uIdx - startIdx // 0-based months since signup
      const isFirstMonth = uIdx === startIdx
      const decay = clamp(gaussian(params.decay[0], params.decay[1]), 0.62, 1.28)
      if (!isFirstMonth) logins = Math.round(logins * decay)
      logins = clamp(logins, 0, 60)

      const features = clamp(Math.round(logins * (profile === 'atRisk' ? 0.55 : 0.44)) + randInt(1, 3), 0, 24)
      let tickets = 0
      if (profile === 'healthy') tickets = chance(0.1) ? 1 : 0
      else if (profile === 'declining') tickets = chance(0.3) ? randInt(1, 2) : 0
      else tickets = pick([1, 1, 2, 2, 3, 4])

      const activityDay = clamp(
        profile === 'healthy' ? randInt(16, 27) : profile === 'declining' ? randInt(9, 22) : randInt(1, 13),
        isFirstMonth ? signupDay + 1 : 1,
        daysInMonth(usageMonth),
      )
      lastActive = dateOnDay(usageMonth, activityDay, randInt(9, 20))
      if (lastActive > TODAY) lastActive = TODAY

      usageRows.push({
        customerId: id,
        periodStart: parseMonth(usageMonth),
        loginCount30d: logins,
        featuresUsed: features,
        supportTicketsCount: tickets,
        lastActiveAt: lastActive,
      })

      // Invoice generation ---------------------------------------------------
      const isAnnualBill = billingCycle === 'annual' && (uIdx - startIdx) % 12 === 0
      const shouldBill = billingCycle === 'monthly' || isAnnualBill
      if (shouldBill) {
        const failed = chance(params.fail * (billingCycle === 'annual' ? 0.55 : 1))
        const amount = billingCycle === 'monthly' ? plan.monthlyPrice : plan.annualPrice
        invoiceRows.push({
          subscriptionId: `sub_${id}`,
          amount,
          status: failed ? 'failed' : 'paid',
          attemptCount: failed ? randInt(1, 3) : 1,
          billedAt: dateOnDay(usageMonth, isFirstMonth ? signupDay : clamp(signupDay, 1, daysInMonth(usageMonth)), randInt(7, 11)),
        })
        lastInvoiceFailed = failed
        recentFailures.push(failed)
        if (recentFailures.length > 3) recentFailures.shift()
      }

      previousLogins = logins

      // Cancellation ---------------------------------------------------------
      // Churn pressure is driven by *observed* monthly behaviour, not just the
      // latent profile — that is what gives the model a per-month signal to learn.
      const monthEnd = endOfMonth(usageMonth)
      const onboardingRisk = tenure <= 1 ? 1.4 : 1
      const usagePressure = 1 + Math.max(0, (18 - logins) / 18) * 1.0
      const failurePressure =
        1 + (recentFailures.length ? recentFailures.filter(Boolean).length / recentFailures.length : 0) * 1.9
      const ticketPressure = 1 + tickets * 0.2
      const churnP = clamp(
        params.churn * onboardingRisk * (billingCycle === 'annual' ? 0.55 : 1) * usagePressure * failurePressure * ticketPressure,
        0,
        0.55,
      )
      if (chance(churnP)) {
        canceledAt = monthEnd
        cancelReason = pick(CANCEL_REASONS)
        break
      }
    }

    // Subscription period end: next billing date after the as-of month.
    if (billingCycle === 'monthly') {
      periodEnd = new Date(Date.UTC(2026, 11, clamp(signupDay, 1, 31), 12))
    } else {
      const next = addMonths(signupDate, 12 * Math.max(1, Math.ceil(monthsBetween(signupDate, TODAY) / 12)))
      periodEnd = next > TODAY ? next : addMonths(next, 12)
    }

    const status: 'active' | 'past_due' | 'canceled' = canceledAt ? 'canceled' : lastInvoiceFailed ? 'past_due' : 'active'

    customers.push({
      id,
      name: `${firstName} ${lastName}`,
      email,
      company,
      planId: plan.id,
      signupDate,
      lastActiveAt: lastActive,
      subscription: {
        id: `sub_${id}`,
        status,
        billingCycle,
        mrr,
        startedAt: signupDate,
        currentPeriodEnd: periodEnd,
        canceledAt,
        cancelReason,
        planId: plan.id,
      },
      usage: [],
      invoices: [],
    })
  }
}

// ---------------------------------------------------------------------------
// Monthly metrics (Dec 2025 → Nov 2026)
// ---------------------------------------------------------------------------
const monthlyMetrics: {
  month: string
  mrr: number
  retainedMrr: number
  activeSubscribers: number
  churnRate: number
  newSubscribers: number
  revenueAtRisk: number
}[] = []

for (const month of MONTH_KEYS) {
  const mEnd = endOfMonth(month)
  const mStart = parseMonth(month)
  let mrr = 0
  let retainedMrr = 0
  let active = 0
  let churnedMrr = 0
  let startingMrr = 0

  for (const c of customers) {
    const startedBefore = c.subscription.startedAt <= mEnd
    const canceledBefore = c.subscription.canceledAt && c.subscription.canceledAt < mStart
    const activeAtStart = c.subscription.startedAt < mStart && !canceledBefore
    const activeAtEnd = startedBefore && (!c.subscription.canceledAt || c.subscription.canceledAt > mEnd)
    if (activeAtStart) startingMrr += c.subscription.mrr
    if (activeAtEnd) {
      mrr += c.subscription.mrr
      active++
      if (!c.subscription.canceledAt) retainedMrr += c.subscription.mrr
    }
    if (c.subscription.canceledAt && c.subscription.canceledAt > mStart && c.subscription.canceledAt <= mEnd) {
      churnedMrr += c.subscription.mrr
    }
  }

  monthlyMetrics.push({
    month,
    mrr,
    retainedMrr,
    activeSubscribers: active,
    churnRate: startingMrr > 0 ? (churnedMrr / startingMrr) * 100 : 0,
    newSubscribers: customers.filter((c) => monthKey(c.signupDate) === month).length,
    revenueAtRisk: 0,
  })
}

// ---------------------------------------------------------------------------
// Persist
// ---------------------------------------------------------------------------
async function main() {
  console.log(`Seeding ${customers.length} customers, ${usageRows.length} usage rows, ${invoiceRows.length} invoices...`)

  await db.$transaction([
    db.monthlyMetric.deleteMany(),
    db.churnPrediction.deleteMany(),
    db.accountEvent.deleteMany(),
    db.invoice.deleteMany(),
    db.usageLog.deleteMany(),
    db.subscription.deleteMany(),
    db.customer.deleteMany(),
    db.plan.deleteMany(),
    db.organization.deleteMany(),
    db.simState.deleteMany(),
  ])

  await db.organization.create({
    data: {
      id: 'org_subscriptly',
      name: 'Subscriptly',
      industry: 'B2B SaaS',
    },
  })

  for (const plan of PLANS) {
    await db.plan.create({
      data: {
        id: plan.id,
        orgId: 'org_subscriptly',
        name: plan.name,
        monthlyPrice: plan.monthlyPrice,
        annualPrice: plan.annualPrice,
      },
    })
  }

  for (let i = 0; i < customers.length; i += 500) {
    await db.customer.createMany({
      data: customers.slice(i, i + 500).map((c) => ({
        id: c.id,
        orgId: 'org_subscriptly',
        name: c.name,
        email: c.email,
        company: c.company,
        planId: c.planId,
        signupDate: c.signupDate,
        lastActiveAt: c.lastActiveAt,
      })),
    })
  }

  for (let i = 0; i < customers.length; i += 500) {
    await db.subscription.createMany({
      data: customers.slice(i, i + 500).map((c) => ({
        id: c.subscription.id,
        customerId: c.id,
        planId: c.subscription.planId,
        status: c.subscription.status,
        billingCycle: c.subscription.billingCycle,
        mrr: c.subscription.mrr,
        startedAt: c.subscription.startedAt,
        currentPeriodEnd: c.subscription.currentPeriodEnd,
        canceledAt: c.subscription.canceledAt,
        cancelReason: c.subscription.cancelReason,
      })),
    })
  }

  for (let i = 0; i < usageRows.length; i += 1000) {
    await db.usageLog.createMany({ data: usageRows.slice(i, i + 1000) })
  }

  for (let i = 0; i < invoiceRows.length; i += 1000) {
    await db.invoice.createMany({ data: invoiceRows.slice(i, i + 1000) })
  }

  await db.monthlyMetric.createMany({ data: monthlyMetrics })

  await db.simState.create({
    data: { id: 'default', currentMonth: AS_OF_MONTH, lastAction: 'Historical data seeded' },
  })

  await db.accountEvent.createMany({
    data: [
      {
        type: 'billing_cycle',
        description: 'November 2026 billing cycle closed — 1,712 active subscriptions',
        createdAt: new Date('2026-12-01T09:00:00.000Z'),
      },
      {
        type: 'payment_failed',
        description: 'Stripe webhook: 23 invoices entered dunning (past_due)',
        createdAt: new Date('2026-12-01T09:02:00.000Z'),
      },
      {
        type: 'retention_offer',
        description: 'Model scored 1,712 accounts — 96 flagged high risk',
        createdAt: new Date('2026-12-01T09:05:00.000Z'),
      },
    ],
  })

  const active = customers.filter((c) => c.subscription.status !== 'canceled').length
  const mrr = customers
    .filter((c) => c.subscription.status !== 'canceled')
    .reduce((sum, c) => sum + c.subscription.mrr, 0)
  console.log(`Done. Active: ${active} | MRR: $${Math.round(mrr).toLocaleString()} | Churned: ${customers.length - active}`)
  console.log(`Monthly metrics: ${monthlyMetrics.length} months (${monthlyMetrics[0].month} → ${monthlyMetrics.at(-1)?.month})`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
