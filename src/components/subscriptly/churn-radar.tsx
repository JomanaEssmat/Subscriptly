'use client'

import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Search, Sparkles, Users } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Avatar, RiskMeter } from './risk-badge'
import { ViewHeader } from './overview'
import { formatCurrency, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { CustomerPage, CustomerListItem } from '@/lib/queries'

type RiskFilter = 'all' | 'high' | 'medium' | 'low'

const FILTERS: { id: RiskFilter; label: string }[] = [
  { id: 'all', label: 'All accounts' },
  { id: 'high', label: 'High risk' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Healthy' },
]

function PlanCell({ item }: { item: CustomerListItem }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[13px] font-medium text-foreground">{item.planName}</span>
      <span className="text-xs tabular-nums text-muted-foreground">
        {formatCurrency(item.mrr)}/mo · {item.billingCycle}
      </span>
    </div>
  )
}

function Row({ item, onInspect }: { item: CustomerListItem; onInspect: (id: string) => void }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onInspect(item.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onInspect(item.id)
        }
      }}
      className="grid cursor-pointer grid-cols-1 gap-2 border-b border-border/70 px-5 py-3.5 text-left transition-colors last:border-b-0 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:grid-cols-[1.7fr_1fr_1.35fr_120px] sm:items-center sm:gap-4"
    >
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={item.name} />
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium text-foreground">{item.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {item.company} · {item.email}
          </p>
        </div>
      </div>

      <PlanCell item={item} />

      <div className="flex flex-col gap-1.5">
        <RiskMeter level={item.riskLevel} score={item.riskScore} />
        <p className="truncate text-[11px] text-muted-foreground">{item.topReason}</p>
      </div>

      <div className="flex sm:justify-end">
        <Button
          variant="outline"
          size="sm"
          onClick={(event) => {
            event.stopPropagation()
            onInspect(item.id)
          }}
          className="h-8 w-full gap-1.5 rounded-full border-border/90 text-[11px] font-medium sm:w-auto"
        >
          <Sparkles className="size-3 text-primary" />
          Inspect AI
        </Button>
      </div>
    </div>
  )
}

function TableSkeleton() {
  return (
    <div className="divide-y divide-border/70" aria-busy="true" aria-label="Loading customers">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="grid grid-cols-1 gap-3 px-5 py-4 sm:grid-cols-[1.7fr_1fr_1.35fr_120px] sm:items-center">
          <div className="flex items-center gap-3">
            <Skeleton className="size-8 rounded-full" />
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-3 w-52" />
            </div>
          </div>
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-2 w-full rounded-full" />
          <Skeleton className="ml-auto h-8 w-24 rounded-full" />
        </div>
      ))}
    </div>
  )
}

export function ChurnRadar({ onInspect }: { onInspect: (id: string) => void }) {
  const [risk, setRisk] = useState<RiskFilter>('all')
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [page, setPage] = useState(1)

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search)
      setPage(1)
    }, 250)
    return () => clearTimeout(timer)
  }, [search])

  const { data, isLoading, isFetching } = useQuery<CustomerPage>({
    queryKey: ['customers', risk, debounced, page],
    queryFn: async () => {
      const params = new URLSearchParams({ risk, q: debounced, page: String(page) })
      const res = await fetch(`/api/customers?${params.toString()}`)
      if (!res.ok) throw new Error('Failed to load customers')
      return res.json()
    },
  })

  const counts = data?.counts ?? { all: 0, high: 0, medium: 0, low: 0 }
  const pageSize = data?.pageSize ?? 8
  const total = data?.total ?? 0
  const currentPage = data?.page ?? 1
  const start = total === 0 ? 0 : (currentPage - 1) * pageSize + 1
  const end = Math.min(total, currentPage * pageSize)
  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  return (
    <div className="space-y-5">
      <ViewHeader
        title="Customers & Churn Radar"
        description={`${formatNumber(counts.all)} active accounts ranked by 30-day churn probability`}
      >
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Users className="size-3.5" />
          Updated after every billing event
        </div>
      </ViewHeader>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, email or company"
            aria-label="Search customers"
            className="h-9 rounded-full border-border/90 bg-card pl-9 text-[13px] shadow-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-full border border-border/90 bg-card p-1 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          {FILTERS.map((filter) => {
            const active = risk === filter.id
            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => {
                  setRisk(filter.id)
                  setPage(1)
                }}
                aria-pressed={active}
                className={cn(
                  'flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors',
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {filter.label}
                <span className={cn('tabular-nums text-[11px]', active ? 'opacity-80' : 'opacity-60')}>
                  {formatNumber(counts[filter.id])}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <Card className="gap-0 overflow-hidden rounded-xl border-border/90 bg-card py-0 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
        <CardContent className="p-0">
          <div className="hidden grid-cols-[1.7fr_1fr_1.35fr_120px] gap-4 border-b border-border/70 bg-muted/30 px-5 py-2.5 text-[10px] font-medium uppercase tracking-[0.1em] text-muted-foreground sm:grid">
            <span>Customer</span>
            <span>Plan &amp; MRR</span>
            <span>Churn Risk</span>
            <span className="text-right">Inspect</span>
          </div>

          {isLoading ? (
            <TableSkeleton />
          ) : !data || data.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center">
              <Search className="size-5 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">No accounts match this filter</p>
              <p className="text-xs text-muted-foreground">Try clearing the search or switching risk segment.</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch('')
                  setRisk('all')
                }}
                className="mt-2 rounded-full"
              >
                Reset filters
              </Button>
            </div>
          ) : (
            <div className={cn('divide-y divide-border/70 transition-opacity', isFetching && 'opacity-60')}>
              {data.items.map((item) => (
                <Row key={item.id} item={item} onInspect={onInspect} />
              ))}
            </div>
          )}

          {data && data.items.length > 0 && (
            <div className="flex flex-col items-center justify-between gap-3 border-t border-border/70 px-5 py-3 sm:flex-row">
              <p className="text-xs tabular-nums text-muted-foreground">
                Showing <span className="font-medium text-foreground">{start}–{end}</span> of{' '}
                <span className="font-medium text-foreground">{formatNumber(total)}</span> accounts
              </p>
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="h-8 gap-1 rounded-full px-2.5"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="size-3.5" />
                  Prev
                </Button>
                <span className="px-2 text-xs tabular-nums text-muted-foreground">
                  {data.page} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="h-8 gap-1 rounded-full px-2.5"
                  aria-label="Next page"
                >
                  Next
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Risk score = calibrated 30-day churn index. High ≥ 70%, medium 35–70%, healthy &lt; 35%. Click any row for
        the SHAP attribution breakdown.
      </p>
    </div>
  )
}
