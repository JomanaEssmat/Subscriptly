'use client'

import { useQuery } from '@tanstack/react-query'
import { CalendarPlus, CreditCard, Loader2, Sparkles, Zap } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { useSimulator } from './use-simulator'
import { ViewHeader } from './overview'
import { formatNumber, relativeTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { CohortData } from '@/lib/queries'

type EventItem = {
  id: string
  type: string
  description: string
  createdAt: string
  customer: { name: string; company: string } | null
}

const EVENT_STYLES: Record<string, string> = {
  billing_cycle: 'bg-indigo-500',
  payment_failed: 'bg-red-500',
  retention_offer: 'bg-emerald-500',
  signup: 'bg-sky-500',
}

function Heatmap({ data }: { data: CohortData }) {
  return (
    <div className="overflow-x-auto scrollbar-thin">
      <div className="min-w-[640px]">
        <div className="grid grid-cols-[132px_repeat(7,minmax(56px,1fr))] gap-1.5">
          <div className="flex items-end pb-1.5">
            <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Cohort</p>
          </div>
          {['M0', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6'].map((label) => (
            <div key={label} className="pb-1.5 text-center text-[10px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
              {label}
            </div>
          ))}

          {data.rows.map((row) => (
            <div key={row.month} className="contents">
              <div className="flex flex-col justify-center rounded-md bg-muted/50 px-2.5 py-1.5">
                <p className="text-[12px] font-medium leading-tight">{row.label}</p>
                <p className="text-[10px] tabular-nums text-muted-foreground">{formatNumber(row.size)} accounts</p>
              </div>
              {row.cells.map((cell, index) => {
                if (!cell) {
                  return (
                    <div
                      key={`${row.month}-${index}`}
                      className="flex h-12 items-center justify-center rounded-md border border-dashed border-border/70 text-[10px] text-muted-foreground/50"
                      aria-label="Not yet reached"
                    >
                      —
                    </div>
                  )
                }
                const t = Math.max(0, Math.min(1, (cell.retention - 75) / 25))
                const alpha = 0.06 + t * 0.88
                return (
                  <div
                    key={`${row.month}-${index}`}
                    className="flex h-12 flex-col items-center justify-center rounded-md transition-transform hover:scale-[1.03]"
                    style={{ backgroundColor: `rgba(79, 70, 229, ${alpha.toFixed(3)})` }}
                    title={`${row.label} · M${index}: ${cell.retention.toFixed(1)}% (${cell.retained}/${row.size})`}
                  >
                    <span
                      className={cn(
                        'text-[12px] font-semibold tabular-nums',
                        t > 0.45 ? 'text-white' : 'text-foreground',
                      )}
                    >
                      {cell.retention.toFixed(1)}%
                    </span>
                    <span className={cn('text-[9px] tabular-nums', t > 0.45 ? 'text-white/70' : 'text-muted-foreground')}>
                      {cell.retained}
                    </span>
                  </div>
                )
              })}
            </div>
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-muted-foreground">75%</span>
            <div
              className="h-1.5 w-24 rounded-full"
              style={{
                background: 'linear-gradient(90deg, rgba(79,70,229,0.06), rgba(79,70,229,0.94))',
              }}
            />
            <span className="text-[10px] text-muted-foreground">100%</span>
          </div>
          <p className="text-[10px] text-muted-foreground">Cells show share of the cohort still active</p>
        </div>
      </div>
    </div>
  )
}

export function Cohorts() {
  const { data, isLoading } = useQuery<CohortData>({
    queryKey: ['cohorts'],
    queryFn: async () => {
      const res = await fetch('/api/cohorts')
      if (!res.ok) throw new Error('Failed to load cohorts')
      return res.json()
    },
  })

  const { data: eventsData } = useQuery<{ events: EventItem[] }>({
    queryKey: ['events'],
    queryFn: async () => {
      const res = await fetch('/api/events')
      if (!res.ok) throw new Error('Failed to load events')
      return res.json()
    },
  })

  const { run, pendingAction } = useSimulator()

  return (
    <div className="space-y-5">
      <ViewHeader
        title="Cohort Retention Matrix"
        description="How each signup cohort holds up from month 0 to month 6"
      >
        <Badge variant="outline" className="gap-1.5 rounded-full border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
          <Sparkles className="size-3 text-primary" />
          AI insight included
        </Badge>
      </ViewHeader>

      <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr] lg:items-start">
        <Card className="gap-0 rounded-xl border-border/90 bg-card py-0 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
          <CardContent className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight">Retention by signup cohort</h2>
                <p className="text-xs text-muted-foreground">Last 7 monthly cohorts · data as of {data?.asOfMonth ?? '—'}</p>
              </div>
            </div>
            {isLoading || !data ? (
              <div className="space-y-2" aria-busy="true">
                {Array.from({ length: 7 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : (
              <Heatmap data={data} />
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4">
          <Card className="gap-0 rounded-xl border-indigo-200/70 bg-[#eef2ff] py-0 dark:border-indigo-500/20 dark:bg-[#14122b]">
            <CardContent className="p-5">
              <div className="flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-primary" />
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-primary">Model insight</p>
              </div>
              <h3 className="mt-2 text-[14px] font-semibold leading-snug tracking-tight">
                {data?.insight.title ?? 'Analysing cohort behaviour'}
              </h3>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
                {data?.insight.body ?? 'Cohort statistics are being computed from live subscription data.'}
              </p>
            </CardContent>
          </Card>

          <Card className="gap-0 rounded-xl border-border/90 bg-card py-0 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
            <CardContent className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Zap className="size-3.5 text-primary" />
                  <h3 className="text-[14px] font-semibold tracking-tight">Live Simulator</h3>
                </div>
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                  demo mode
                </span>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => run('advance')}
                  disabled={!!pendingAction}
                  className="group flex w-full items-start gap-3 rounded-lg border border-border/90 bg-background/60 p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent/60 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                    {pendingAction === 'advance' ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <CalendarPlus className="size-4" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-medium">Advance billing cycle</span>
                    <span className="block text-[10.5px] leading-relaxed text-muted-foreground">
                      Generates next month of usage, invoices and churn — every view re-scores live.
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => run('payment-failure')}
                  disabled={!!pendingAction}
                  className="group flex w-full items-start gap-3 rounded-lg border border-border/90 bg-background/60 p-3 text-left transition-colors hover:border-red-500/40 hover:bg-red-500/5 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-red-500/10 text-red-600 dark:text-red-400">
                    {pendingAction === 'payment-failure' ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <CreditCard className="size-4" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-medium">Stripe webhook: payment failed</span>
                    <span className="block text-[10.5px] leading-relaxed text-muted-foreground">
                      Replays invoice.payment_failed on a high-value account and recalculates risk.
                    </span>
                  </span>
                </button>
              </div>

            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="gap-0 rounded-xl border-border/90 bg-card py-0 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
        <CardContent className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Zap className="size-3.5 text-primary" />
              <h3 className="text-[14px] font-semibold tracking-tight">Event stream</h3>
            </div>
            <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              live demo activity
            </span>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {(eventsData?.events ?? []).map((event) => (
              <li key={event.id} className="flex items-start gap-2 rounded-lg border border-border/70 bg-background/50 px-3 py-2">
                <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', EVENT_STYLES[event.type] ?? 'bg-muted-foreground')} />
                <div className="min-w-0">
                  <p className="text-[11px] leading-snug text-foreground/90">{event.description}</p>
                  <p className="text-[9.5px] text-muted-foreground">{relativeTime(event.createdAt)}</p>
                </div>
              </li>
            ))}
          </ul>
          {!eventsData?.events.length && (
            <p className="text-[11px] text-muted-foreground">No events yet — trigger a simulation above.</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
