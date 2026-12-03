import { useId } from 'react'
import { cn } from '@/lib/utils'

export function Sparkline({
  data,
  height = 44,
  className,
  stroke = 'var(--primary)',
  fill = true,
}: {
  data: number[]
  height?: number
  className?: string
  stroke?: string
  fill?: boolean
}) {
  const id = useId().replace(/:/g, '')
  const max = Math.max(...data, 1)
  const points = data.map((value, i) => {
    const x = (i / Math.max(1, data.length - 1)) * 100
    const y = 38 - (value / max) * 32
    return [x, y] as const
  })
  const line = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
  const area = `${line} L100,40 L0,40 Z`

  return (
    <svg
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
      className={cn('w-full', className)}
      style={{ height }}
      role="img"
      aria-label="30-day session activity"
    >
      <defs>
        <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.22" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      {fill && <path d={area} fill={`url(#spark-${id})`} />}
      <path
        d={line}
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
