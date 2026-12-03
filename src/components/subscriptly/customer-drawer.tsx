'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useState } from 'react'
import { ArrowRight, CheckCircle2, CreditCard, Sparkles } from 'lucide-react'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Avatar, RiskBadge } from './risk-badge'
import { Sparkline } from './sparkline'
import { formatCurrency, formatNumber, formatRisk } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { CustomerDetail } from '@/lib/queries'

function ScoreRing({ score, level }: { score: number; level: 'high' | 'medium' | 'low' }) {
  const color =
    level === 'high' ? '#EF4444' : level === 'medium' ? '#F59E0B' : '#10B981'
  const circumference = 2 * Math.PI * 15.5
  return (
    <div className="relative size-16 shrink-0">
      <svg viewBox="0 0 36 36" className="size-16 -rotate-90" aria-hidden="true">
        <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--muted)" strokeWidth="3" />
        <circle
          cx="18"
          cy="18"
          r="15.5"
          fill="none"
          stroke={color}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${Math.max(0, Math.min(1, score)) * circumference} ${circumference}`}
          className="transition-[stroke-dasharray] duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[13px] font-semibold leading-none tabular-nums">{formatRisk(score)}</span>
        <span className="mt-0.5 text-[8px] font-medium uppercase tracking-wide text-muted-foreground">risk</span>
      </div>
    </div>
  )
}

function ShapCard({ detail }: { detail: CustomerDetail }) {
  const reasons = detail.reasons.slice(0, 3)
  const totalAbs = reasons.reduce((sum, r) => sum + Math.abs(r.contribution), 0) || 1
  const maxAbs = Math.max(...reasons.map((r) => Math.abs(r.contribution)), 0.0001)

  return (
    <section className="rounded-xl border border-border/90 bg-card p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-[13px] font-semibold tracking-tight">
            <Sparkles className="size-3.5 text-primary" />
            Why this account is at risk
          </h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">SHAP attribution · exact for an additive model</p>
        </div>
        <span className="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-medium text-accent-foreground">top 3</span>
      </div>

      <div className="space-y-2.5">
        {reasons.map((reason) => {
          const riskSide = reason.direction === 'risk'
          const share = (Math.abs(reason.contribution) / totalAbs) * 100
          const width = (Math.abs(reason.contribution) / maxAbs) * 100
          return (
            <div key={reason.key} className="rounded-lg border border-border/70 bg-background/60 p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-medium uppercase tracking-[0.09em] text-muted-foreground">
                    {reason.label}
                  </p>
                  <p className="mt-0.5 text-[12.5px] font-medium leading-snug text-foreground">{reason.text}</p>
                </div>
                <span
                  className={cn(
                    'shrink-0 text-xs font-semibold tabular-nums',
                    riskSide ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400',
                  )}
                >
                  {riskSide ? '+' : '−'}
                  {share.toFixed(0)}%
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-500',
                    riskSide ? 'bg-red-500' : 'bg-emerald-500',
                  )}
                  style={{ width: `${Math.max(5, width)}%` }}
                />
              </div>
            </div>
          )
        })}
      </div>

      <p className="mt-3 text-[10px] leading-relaxed text-muted-foreground">
        Bars show each factor&rsquo;s share of the model&rsquo;s risk signal. Red increases the score, green reduces it.
      </p>
    </section>
  )
}

export function CustomerDrawer({
  customerId,
  onClose,
}: {
  customerId: string | null
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [sentFor, setSentFor] = useState<string | null>(null)
  const sent = !!customerId && sentFor === customerId

  const { data: detail, isLoading } = useQuery<CustomerDetail>({
    queryKey: ['customer', customerId],
    queryFn: async () => {
      const res = await fetch(`/api/customers/${customerId}`)
      if (!res.ok) throw new Error('Failed to load customer')
      return res.json()
    },
    enabled: !!customerId,
  })

  const retention = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/customers/${customerId}/retention`, { method: 'POST' })
      if (!res.ok) throw new Error('Failed to send offer')
      return res.json() as Promise<{ summary: string }>
    },
    onSuccess: async (data) => {
      setSentFor(customerId)
      toast.success(data.summary)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['customer', customerId] }),
        queryClient.invalidateQueries({ queryKey: ['customers'] }),
        queryClient.invalidateQueries({ queryKey: ['overview'] }),
      ])
    },
    onError: async () => {
      toast.error('Could not send the retention offer.')
    },
  })

  return (
    <Sheet open={!!customerId} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="w-full gap-0 bg-card p-0 sm:max-w-[470px]"
        aria-describedby={undefined}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Customer churn analysis</SheetTitle>
        </SheetHeader>

        {isLoading || !detail ? (
          <div className="space-y-5 overflow-y-auto p-5">
            <div className="flex items-center gap-3">
              <Skeleton className="size-12 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-56" />
              </div>
            </div>
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-64 rounded-xl" />
            <Skeleton className="h-40 rounded-xl" />
          </div>
        ) : (
          <>
            <div className="border-b border-border/80 p-5 pr-12">
              <div className="flex items-start gap-3">
                <Avatar name={detail.name} className="size-11 text-sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="truncate text-[17px] font-semibold tracking-tight">{detail.name}</h2>
                    <RiskBadge level={detail.riskLevel} score={detail.riskScore} className="shrink-0" />
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{detail.company}</p>
                  <p className="truncate text-[11px] text-muted-foreground/80">{detail.email}</p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-[1fr_auto] items-center gap-3">
                <div className="grid flex-1 grid-cols-2 gap-3">
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-[0.09em] text-muted-foreground">MRR</p>
                    <p className="text-[15px] font-semibold tabular-nums">{formatCurrency(detail.mrr)}/mo</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-[0.09em] text-muted-foreground">Tenure</p>
                    <p className="text-[15px] font-semibold tabular-nums">{detail.tenureMonths} mo</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-[0.09em] text-muted-foreground">Billing</p>
                    <p className="text-[13px] font-medium capitalize">{detail.billingCycle}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-[0.09em] text-muted-foreground">Renews</p>
                    <p className="text-[13px] font-medium tabular-nums">{detail.currentPeriodEnd}</p>
                  </div>
                </div>
                <ScoreRing score={detail.riskScore} level={detail.riskLevel} />
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 scrollbar-thin">
              <ShapCard detail={detail} />

              <section className="rounded-xl border border-border/90 bg-card p-4">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[13px] font-semibold tracking-tight">30-day activity</h3>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {formatNumber(detail.sparkline.reduce((sum, d) => sum + d.sessions, 0))} sessions
                  </span>
                </div>
                <Sparkline
                  data={detail.sparkline.map((d) => d.sessions)}
                  height={52}
                  stroke={detail.riskLevel === 'high' ? '#EF4444' : '#4F46E5'}
                />
                <div className="mt-1.5 flex justify-between text-[10px] text-muted-foreground">
                  <span>Day 1</span>
                  <span>Day 30</span>
                </div>
              </section>

              <section className="rounded-xl border border-border/90 bg-card p-4">
                <div className="mb-2 flex items-center gap-1.5">
                  <CreditCard className="size-3.5 text-muted-foreground" />
                  <h3 className="text-[13px] font-semibold tracking-tight">Recent invoices</h3>
                </div>
                <ul className="divide-y divide-border/70">
                  {detail.recentInvoices.slice(0, 4).map((invoice, index) => (
                    <li key={`${invoice.billedAt}-${index}`} className="flex items-center justify-between py-2">
                      <div>
                        <p className="text-[12px] font-medium tabular-nums">{formatCurrency(invoice.amount)}</p>
                        <p className="text-[10px] text-muted-foreground">{invoice.billedAt}</p>
                      </div>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[10px] font-medium',
                          invoice.status === 'paid'
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                            : 'bg-red-500/10 text-red-700 dark:text-red-400',
                        )}
                      >
                        {invoice.status === 'paid'
                          ? 'Paid'
                          : `Failed · ${invoice.attemptCount} attempt${invoice.attemptCount === 1 ? '' : 's'}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <div className="border-t border-border/80 bg-card p-4">
              <div className="mb-2.5 rounded-lg border border-primary/15 bg-accent/60 px-3 py-2">
                <p className="text-[10px] font-medium uppercase tracking-[0.09em] text-primary">Suggested playbook</p>
                <p className="mt-0.5 text-[11.5px] leading-snug text-foreground/80">
                  {(detail.reasons[0]?.label === 'Dunning' || detail.reasons[0]?.label === 'Billing health')
                    ? 'Recover the failed invoice, then apply 20% off the next cycle.'
                    : (detail.reasons[0]?.label === 'Login velocity' || detail.reasons[0]?.label === 'Usage trend')
                      ? 'Book a guided onboarding session and apply 20% off the next cycle.'
                      : 'Send a 20% retention offer with a personalised check-in call.'}
                </p>
              </div>
              <Button
                onClick={() => retention.mutate()}
                disabled={retention.isPending || sent}
                className="h-10 w-full gap-2 rounded-lg text-[13px] font-medium shadow-[0_2px_8px_rgba(79,70,229,0.25)]"
              >
                {sent ? (
                  <>
                    <CheckCircle2 className="size-4" />
                    Offer sent — risk recalculated
                  </>
                ) : retention.isPending ? (
                  'Recalculating risk…'
                ) : (
                  <>
                    Send 20% Retention Offer
                    <ArrowRight className="size-4" />
                  </>
                )}
              </Button>
              <p className="mt-2 text-center text-[10px] leading-relaxed text-muted-foreground">
                Sends a targeted offer, recovers the open invoice and re-scores the account in real time.
              </p>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
