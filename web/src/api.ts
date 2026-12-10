import type { User } from 'firebase/auth'

export async function apiFetch<T>(user: User, path: string, method: 'GET' | 'POST' = 'GET'): Promise<T> {
  const token = await user.getIdToken()
  const res = await fetch(path, { method, headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `HTTP ${res.status}`)
  }
  return (await res.json()) as T
}

export async function fetchAll(user: User): Promise<{ vm: VmStatus; summary: Summary }> {
  const [vm, summary] = await Promise.all([
    apiFetch<VmStatus>(user, '/api/vm/status'),
    apiFetch<Summary>(user, '/api/summary'),
  ])
  return { vm, summary }
}

export interface VmStatus {
  status: string
  externalIp: string | null
  machineType: string
  streamUrl: string | null
  streamReady: boolean
}

export interface Summary {
  hours: number
  vmCostBrl: number
  diskCostBrl: number
  totalBrl: number
  sessionCount: number
  hasOpenSession: boolean
}
