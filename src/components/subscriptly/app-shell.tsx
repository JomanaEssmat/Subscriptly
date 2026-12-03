'use client'

import {
  ChevronDown,
  CreditCard,
  Moon,
  Sun,
  CalendarPlus,
  Zap,
} from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { useSimulator } from './use-simulator'

export type View = 'overview' | 'radar' | 'cohorts'

const TABS: { id: View; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'radar', label: 'Churn Radar' },
  { id: 'cohorts', label: 'Cohorts' },
]

export function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex size-8 items-center justify-center rounded-[10px] bg-primary text-primary-foreground shadow-[0_1px_2px_rgba(79,70,229,0.35)]">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M2 11.5 6 7l3 2.5L14 4.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="leading-tight">
        <p className="text-[15px] font-semibold tracking-tight">Subscriptly</p>
        <p className="hidden text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground md:block">
          Revenue Intelligence
        </p>
      </div>
    </div>
  )
}

export function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-9 rounded-full text-muted-foreground hover:text-foreground"
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      aria-label="Toggle colour theme"
    >
      <Sun className="size-4 dark:hidden" />
      <Moon className="hidden size-4 dark:block" />
    </Button>
  )
}

export function SimulatorMenu({ compact = false }: { compact?: boolean }) {
  const { run, pendingAction } = useSimulator()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn(
            'gap-2 rounded-full border-dashed border-primary/40 bg-card font-medium text-foreground hover:bg-accent',
            compact ? 'px-3' : 'px-4',
          )}
          aria-label="Open live simulator"
        >
          <Zap className="size-3.5 text-primary" />
          {!compact && <span>Simulator</span>}
          <ChevronDown className="size-3.5 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 p-1.5">
        <DropdownMenuLabel className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
          Live demo mode
        </DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() => run('advance')}
          disabled={!!pendingAction}
          className="gap-3 rounded-lg px-2.5 py-2.5"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <CalendarPlus className="size-4" />
          </span>
          <span className="flex flex-col">
            <span className="text-[13px] font-medium">Advance billing cycle</span>
            <span className="text-[11px] text-muted-foreground">Generate next month of usage &amp; billing</span>
          </span>
        </DropdownMenuItem>
        <DropdownMenuSeparator className="my-1" />
        <DropdownMenuItem
          onClick={() => run('payment-failure')}
          disabled={!!pendingAction}
          className="gap-3 rounded-lg px-2.5 py-2.5"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-red-500/10 text-red-600 dark:text-red-400">
            <CreditCard className="size-4" />
          </span>
          <span className="flex flex-col">
            <span className="text-[13px] font-medium">Trigger failed payment</span>
            <span className="text-[11px] text-muted-foreground">Replay a Stripe invoice.payment_failed</span>
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AppShell({
  view,
  onViewChange,
  children,
}: {
  view: View
  onViewChange: (view: View) => void
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-40 border-b border-border/80 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1152px] flex-col gap-3 px-5 py-3 sm:px-8 sm:py-3.5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center justify-between gap-3">
            <Brand />
            <div className="flex items-center gap-1.5 md:hidden">
              <SimulatorMenu compact />
              <ThemeToggle />
            </div>
          </div>

          <nav
            aria-label="Primary navigation"
            className="order-last flex items-center justify-center gap-1 md:order-none"
          >
            <div className="flex items-center rounded-full border border-border bg-card p-1 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
              {TABS.map((tab) => {
                const active = view === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onViewChange(tab.id)}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all sm:px-4',
                      active
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>
          </nav>

          <div className="hidden items-center gap-1.5 md:flex">
            <div className="mr-1 hidden items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700 lg:flex dark:text-emerald-400">
              <span className="relative flex size-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60" />
                <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
              </span>
              Live model
            </div>
            <SimulatorMenu />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1152px] flex-1 px-5 py-7 sm:px-8 sm:py-9">{children}</main>

      <footer className="mt-auto border-t border-border/80 bg-background">
        <div className="mx-auto flex w-full max-w-[1152px] flex-col gap-1.5 px-5 py-5 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p className="font-medium text-foreground/70">Subscriptly · Explainable churn intelligence for B2B SaaS</p>
          <p>Calibrated logistic model · exact SHAP attributions · synthetic 12-month dataset</p>
        </div>
      </footer>
    </div>
  )
}
