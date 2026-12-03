'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'

export function useSimulator() {
  const queryClient = useQueryClient()
  const [pendingAction, setPendingAction] = useState<string | null>(null)

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['overview'] }),
      queryClient.invalidateQueries({ queryKey: ['customers'] }),
      queryClient.invalidateQueries({ queryKey: ['cohorts'] }),
      queryClient.invalidateQueries({ queryKey: ['events'] }),
      queryClient.invalidateQueries({ queryKey: ['customer'] }),
    ])
  }

  const run = async (action: 'advance' | 'payment-failure', customerId?: string) => {
    setPendingAction(action)
    try {
      const res = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, customerId }),
      })
      if (!res.ok) throw new Error('Simulation failed')
      const data = await res.json()
      if (data.action === 'payment-failure') toast.warning(data.summary)
      else toast.success(data.summary)
      await invalidateAll()
      return data
    } catch (error) {
      toast.error('Simulation failed — please try again.')
      throw error
    } finally {
      setPendingAction(null)
    }
  }

  return { run, pendingAction }
}
