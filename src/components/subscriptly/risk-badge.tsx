import { cn } from '@/lib/utils'
import { RISK_META, type RiskLevel } from '@/lib/churn-engine'
import { formatRisk } from '@/lib/format'

export function RiskBadge({
  level,
  score,
  className,
  showScore = true,
}: {
  level: RiskLevel
  score?: number
  className?: string
  showScore?: boolean
}) {
  const meta = RISK_META[level]
  const styles: Record<RiskLevel, string> = {
    high: 'border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-400',
    medium: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
    low: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
        styles[level],
        className,
      )}
    >
      <span className={cn('size-1.5 rounded-full', meta.dot)} />
      {meta.label}
      {showScore && typeof score === 'number' && (
        <span className="tabular-nums text-current/70">{formatRisk(score)}</span>
      )}
    </span>
  )
}

export function RiskMeter({ level, score }: { level: RiskLevel; score: number }) {
  const meta = RISK_META[level]
  return (
    <div className="flex min-w-[140px] items-center gap-2.5">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="presentation">
        <div
          className={cn('h-full rounded-full transition-all duration-500', meta.bar)}
          style={{ width: `${Math.max(4, Math.min(100, score * 100))}%` }}
        />
      </div>
      <span className={cn('w-9 shrink-0 text-right text-xs font-semibold tabular-nums', meta.text)}>
        {formatRisk(score)}
      </span>
    </div>
  )
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const parts = name.split(' ').filter(Boolean)
  const initials = parts.slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')
  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground',
        className,
      )}
      aria-hidden="true"
    >
      {initials}
    </span>
  )
}
