import { getApps, initializeApp } from 'firebase-admin/app'
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore'
import { config } from './config.ts'
import { monthlyEstimate, sessionCostBrl, type MonthlyEstimate } from './cost-calculator.ts'

if (getApps().length === 0) {
  initializeApp({ projectId: config.projectId })
}

const sessions = getFirestore().collection('sessions')

const rates = { vmHourlyBrl: config.costVmHourlyBrl, diskMonthlyBrl: config.costDiskMonthlyBrl }

// Idempotente: se já existir sessão aberta, reutiliza em vez de criar outra.
export async function openSession(machineType: string): Promise<void> {
  const open = await sessions.where('status', '==', 'open').limit(1).get()
  if (!open.empty) return
  await sessions.add({ status: 'open', machineType, startedAt: FieldValue.serverTimestamp() })
}

// Fecha a sessão aberta, se existir, calculando duração e custo.
export async function closeOpenSession(): Promise<void> {
  const open = await sessions.where('status', '==', 'open').limit(1).get()
  if (open.empty) return

  const doc = open.docs[0]
  const startedAt = doc.get('startedAt') as Timestamp
  const endedAt = Timestamp.now()
  const durationMs = endedAt.toMillis() - startedAt.toMillis()
  await doc.ref.update({
    status: 'closed',
    endedAt,
    durationHours: Math.round((durationMs / 3_600_000) * 1000) / 1000,
    costBrl: sessionCostBrl(durationMs, rates.vmHourlyBrl),
  })
}

export interface MonthlySummary extends MonthlyEstimate {
  monthStart: string
  sessionCount: number
  hasOpenSession: boolean
}

// Mês em UTC: o servidor roda em UTC no Cloud Run.
export async function monthlySummary(now = new Date()): Promise<MonthlySummary> {
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const snapshot = await sessions.where('startedAt', '>=', Timestamp.fromDate(monthStart)).get()

  let totalMs = 0
  let sessionCount = 0
  let hasOpenSession = false
  for (const doc of snapshot.docs) {
    const data = doc.data()
    sessionCount++
    if (data.status === 'open') {
      hasOpenSession = true
      const startedAt = data.startedAt as Timestamp | null
      if (startedAt) totalMs += now.getTime() - startedAt.toMillis()
    } else if (typeof data.durationHours === 'number') {
      totalMs += data.durationHours * 3_600_000
    }
  }

  return {
    monthStart: monthStart.toISOString(),
    sessionCount,
    hasOpenSession,
    ...monthlyEstimate(totalMs / 3_600_000, rates),
  }
}
