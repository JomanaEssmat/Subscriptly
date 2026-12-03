/**
 * Feature engineering for the churn model.
 *
 * IMPORTANT: this module is mirrored line-for-line in `scripts/train_model.py`.
 * Any change here must be reflected there (the parity test catches drift).
 */

export const FEATURE_KEYS = [
  'tenureMonths',
  'logins30d',
  'usageTrend',
  'daysSinceLastLogin',
  'failedPaymentRate',
  'consecutiveFailed',
  'supportTickets90d',
  'isAnnual',
] as const

export type FeatureKey = (typeof FEATURE_KEYS)[number]

export type FeatureVector = Record<FeatureKey, number>

export type FeatureInput = {
  signupDate: Date
  billingCycle: 'monthly' | 'annual'
  usageLogs: { periodStart: Date; loginCount30d: number; supportTicketsCount: number; lastActiveAt: Date }[]
  invoices: { billedAt: Date; status: string }[]
  asOfMonth: string // YYYY-MM — the last complete billing month
}

export const DAY_MS = 86_400_000

export function monthKey(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export function parseMonth(key: string): Date {
  const [y, m] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1))
}

export function addMonths(d: Date, n: number): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1))
}

export function endOfMonth(key: string): Date {
  const start = parseMonth(key)
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0, 23, 59, 59, 999))
}

export function monthsBetween(a: Date, b: Date): number {
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth())
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function computeFeatures(input: FeatureInput): FeatureVector {
  const periodStart = parseMonth(input.asOfMonth)
  const periodEnd = endOfMonth(input.asOfMonth)

  // --- tenure ---------------------------------------------------------------
  const tenureMonths = Math.max(0, monthsBetween(input.signupDate, periodStart))

  // --- usage velocity -------------------------------------------------------
  const byMonth = new Map(input.usageLogs.map((u) => [monthKey(u.periodStart), u]))
  const current = byMonth.get(input.asOfMonth)
  const previous = byMonth.get(monthKey(addMonths(periodStart, -1)))

  const logins30d = current?.loginCount30d ?? 0
  const prevLogins = previous?.loginCount30d ?? 0
  const usageTrend = prevLogins > 0 ? clamp((logins30d - prevLogins) / prevLogins, -1, 1) : 0

  // --- recency --------------------------------------------------------------
  const lastActive = current?.lastActiveAt ?? input.signupDate
  const daysSinceLastLogin = clamp(Math.floor((periodEnd.getTime() - lastActive.getTime()) / DAY_MS), 0, 90)

  // --- payments -------------------------------------------------------------
  const windowStart = addMonths(periodStart, -5) // six billing months including the current one
  const window = input.invoices.filter(
    (inv) => inv.billedAt >= windowStart && inv.billedAt <= periodEnd,
  )
  const failed = window.filter((inv) => inv.status === 'failed').length
  const failedPaymentRate = window.length > 0 ? failed / window.length : 0

  const sortedInvoices = [...input.invoices].sort(
    (a, b) => b.billedAt.getTime() - a.billedAt.getTime(),
  )
  let consecutiveFailed = 0
  for (const inv of sortedInvoices) {
    if (inv.status === 'failed') consecutiveFailed++
    else break
  }

  // --- support --------------------------------------------------------------
  const supportStart = addMonths(periodStart, -2)
  const supportTickets90d = input.usageLogs
    .filter((u) => u.periodStart >= supportStart && u.periodStart <= periodStart)
    .reduce((sum, u) => sum + u.supportTicketsCount, 0)

  return {
    tenureMonths,
    logins30d,
    usageTrend,
    daysSinceLastLogin,
    failedPaymentRate,
    consecutiveFailed,
    supportTickets90d,
    isAnnual: input.billingCycle === 'annual' ? 1 : 0,
  }
}

/** Human label + narrative for a feature, used by the explainability card. */
export function describeFeature(key: FeatureKey, value: number): { label: string; text: string } {
  switch (key) {
    case 'tenureMonths':
      return { label: 'Tenure', text: `${value} month${value === 1 ? '' : 's'} on the platform` }
    case 'logins30d':
      return {
        label: 'Login velocity',
        text: `${value} session${value === 1 ? '' : 's'} in the last 30 days`,
      }
    case 'usageTrend': {
      const pct = Math.round(Math.abs(value) * 100)
      if (pct < 3) return { label: 'Usage trend', text: 'Usage flat vs. prior month' }
      return {
        label: 'Usage trend',
        text: `Login activity ${value < 0 ? 'down' : 'up'} ${pct}% vs. prior month`,
      }
    }
    case 'daysSinceLastLogin':
      if (value <= 1) return { label: 'Recency', text: 'Active within the last day' }
      return { label: 'Recency', text: `No sign-in for ${value} days` }
    case 'failedPaymentRate': {
      if (value === 0) return { label: 'Billing health', text: 'No failed invoices in the last 6 months' }
      const pct = Math.round(value * 100)
      return { label: 'Billing health', text: `${pct}% of recent invoices failed` }
    }
    case 'consecutiveFailed':
      if (value === 0) return { label: 'Dunning', text: 'No outstanding payment retries' }
      return {
        label: 'Dunning',
        text: `${value} consecutive failed payment attempt${value === 1 ? '' : 's'}`,
      }
    case 'supportTickets90d':
      if (value === 0) return { label: 'Support load', text: 'No support tickets in 90 days' }
      return {
        label: 'Support load',
        text: `${value} support ticket${value === 1 ? '' : 's'} in the last 90 days`,
      }
    case 'isAnnual':
      return {
        label: 'Contract type',
        text: value === 1 ? 'Annual contract — renewal exposure' : 'Monthly contract',
      }
  }
}
