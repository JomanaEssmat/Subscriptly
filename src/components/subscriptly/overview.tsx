'use client'

import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, ShieldAlert, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { MrrChart } from './mrr-chart'
import { Avatar, RiskBadge } from './risk-badge'
import { formatCurrency, formatNumber, formatPercent } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { OverviewData, AttentionItem } from '@/lib/queries'

export function ViewHeader({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children?: React.ReactNode
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  )
}

function KpiCard({
  label,
  icon,
  value,
  badge,
  badgeTone,
  sub,
  accent,
}: {
  label: string
  icon: React.ReactNode
  value: string
  badge: { text: string; icon?: React.ReactNode }
  badgeTone: 'positive' | 'negative' | 'neutral' | 'warning'
  sub: React.ReactNode
  accent?: 'danger'
}) {
  const tones: Record<string, string> = {
    positive: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    negative: 'bg-red-500/10 text-red-700 dark:text-red-400',
    warning: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    neutral: 'bg-muted text-muted-foreground',
  }
  return (
    <Card className="gap-0 rounded-xl border-border/90 bg-card py-0 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">{label}</p>
          <span className="flex size-7 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            {icon}
          </span>
        </div>
        <p
          className={cn(
            'mt-2.5 text-[28px] font-semibold leading-none tracking-tight tabular-nums',
            accent === 'danger' && 'text-red-600 dark:text-red-400',
          )}
        >
          {value}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
              tones[badgeTone],
            )}
          >
            {badge.icon}
            {badge.text}
          </span>
          <span className="text-[11px] text-muted-foreground">{sub}</span>
        </div>
      </CardContent>
    </Card>
  )
}

function AttentionRow({ item, onInspect }: { item: AttentionItem; onInspect: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onInspect(item.id)}
      className="group flex w-full items-start gap-3 rounded-lg px-3 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Avatar name={item.name} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[13px] font-medium text-foreground">{item.name}</p>
          <RiskBadge level={item.riskLevel} score={item.riskScore} />
        </div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {item.company} · {item.planName} · {formatCurrency(item.mrr)}/mo
        </p>
        <p className="mt-1.5 truncate text-[11px] text-muted-foreground">
          <span className="font-medium text-foreground/70">Driver:</span> {item.driver}
        </p>
      </div>
      <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </button>
  )
}

export function Overview({
  onInspect,
  onOpenRadar,
}: {
  onInspect: (id: string) => void
  onOpenRadar: () => void
}) {
  const { data, isLoading } = useQuery<OverviewData>({
    queryKey: ['overview'],
    queryFn: async () => {
      const res = await fetch('/api/overview')
      if (!res.ok) throw new Error('Failed to load overview')
      return res.json()
    },
  })

  if (isLoading || !data) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading overview">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-[132px] rounded-xl" />
          <Skeleton className="h-[132px] rounded-xl" />
          <Skeleton className="h-[132px] rounded-xl" />
        </div>
        <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
          <Skeleton className="h-[360px] rounded-xl" />
          <Skeleton className="h-[360px] rounded-xl" />
        </div>
      </div>
    )
  }

  const { kpis, series, attention, asOfLabel } = data
  const churnDelta = ((kpis.churnBenchmark - kpis.churnRate) / kpis.churnBenchmark) * 100
  const churnBetter = churnDelta >= 0
  const riskShare = kpis.mrr > 0 ? (kpis.revenueAtRisk / kpis.mrr) * 100 : 0

  return (
    <div className="space-y-5">
      <ViewHeader
        title="Executive Overview"
        description={`${formatNumber(kpis.activeSubscribers)} active subscriptions · data as of ${asOfLabel}`}
      >
        <Badge variant="outline" className="gap-1.5 rounded-full border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          Model AUC {data.model.auc.toFixed(2)} · trained on {formatNumber(data.model.samples)} customer-months
        </Badge>
      </ViewHeader>

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          label="Net MRR"
          icon={<Wallet className="size-3.5" />}
          value={formatCurrency(kpis.mrr)}
          badge={{
            text: `${kpis.mrrMoM >= 0 ? '+' : ''}${kpis.mrrMoM.toFixed(1)}% MoM`,
            icon: kpis.mrrMoM >= 0 ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />,
          }}
          badgeTone={kpis.mrrMoM >= 0 ? 'positive' : 'negative'}
          sub={`ARR run-rate ${formatCurrency(kpis.arr, { compact: true })} · ${formatNumber(kpis.activeSubscribers)} subscribers`}
        />
        <KpiCard
          label="Net Churn Rate"
          icon={<TrendingDown className="size-3.5" />}
          value={formatPercent(kpis.churnRate, 1)}
          badge={{
            text: churnBetter
              ? `${churnDelta.toFixed(0)}% below benchmark`
              : `${Math.abs(churnDelta).toFixed(0)}% above benchmark`,
            icon: churnBetter ? <TrendingDown className="size-3" /> : <TrendingUp className="size-3" />,
          }}
          badgeTone={churnBetter ? 'positive' : 'warning'}
          sub={`Benchmark ${formatPercent(kpis.churnBenchmark, 1)} monthly churn`}
        />
        <KpiCard
          label="Revenue at Risk"
          icon={<ShieldAlert className="size-3.5" />}
          value={formatCurrency(kpis.revenueAtRisk)}
          accent="danger"
          badge={{ text: `${formatNumber(kpis.revenueAtRiskCount)} accounts` }}
          badgeTone="negative"
          sub={`${riskShare.toFixed(1)}% of MRR above 70% churn risk`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        <Card className="gap-0 rounded-xl border-border/90 bg-card py-0 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
          <CardContent className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight">Monthly Recurring Revenue</h2>
                <p className="text-xs text-muted-foreground">Net MRR vs. the retained customer base</p>
              </div>
              <div className="flex items-center gap-4 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4 rounded-full bg-primary" /> Net MRR
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4 rounded-full border-t border-dashed border-muted-foreground" /> Retained base
                </span>
              </div>
            </div>
            <MrrChart data={series} />
          </CardContent>
        </Card>

        <Card className="gap-0 rounded-xl border-border/90 bg-card py-0 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
          <CardContent className="p-5">
            <div className="mb-1 flex items-center justify-between">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight">Priority Attention</h2>
                <p className="text-xs text-muted-foreground">Highest-risk accounts today</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={onOpenRadar}
                className="h-7 gap-1 px-2 text-[11px] font-medium text-primary hover:text-primary"
              >
                View all
                <ArrowUpRight className="size-3" />
              </Button>
            </div>
            <div className="-mx-3 divide-y divide-border/70">
              {attention.map((item) => (
                <AttentionRow key={item.id} item={item} onInspect={onInspect} />
              ))}
            </div>
            <p className="mt-2 px-3 text-[10px] leading-relaxed text-muted-foreground">
              Risk scores are recalculated from live usage, dunning and support signals.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
