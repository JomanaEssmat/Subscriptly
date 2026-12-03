'use client'

import { useState } from 'react'
import { AppShell, type View } from '@/components/subscriptly/app-shell'
import { Overview } from '@/components/subscriptly/overview'
import { ChurnRadar } from '@/components/subscriptly/churn-radar'
import { Cohorts } from '@/components/subscriptly/cohorts'
import { CustomerDrawer } from '@/components/subscriptly/customer-drawer'

export default function Home() {
  const [view, setView] = useState<View>('overview')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  return (
    <AppShell
      view={view}
      onViewChange={(next) => {
        setView(next)
        setSelectedId(null)
      }}
    >
      {view === 'overview' && (
        <Overview onInspect={setSelectedId} onOpenRadar={() => setView('radar')} />
      )}
      {view === 'radar' && <ChurnRadar onInspect={setSelectedId} />}
      {view === 'cohorts' && <Cohorts />}
      <CustomerDrawer customerId={selectedId} onClose={() => setSelectedId(null)} />
    </AppShell>
  )
}
