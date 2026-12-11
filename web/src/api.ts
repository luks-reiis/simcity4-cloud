import type { User } from 'firebase/auth'

export async function apiFetch<T>(
  user: User,
  path: string,
  method: 'GET' | 'POST' = 'GET',
  body?: unknown,
): Promise<T> {
  const token = await user.getIdToken()
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(errBody?.error ?? `HTTP ${res.status}`)
  }
  return (await res.json()) as T
}

// Serviços só com IPv4 (sem registro AAAA). Se um for bloqueado no navegador, tenta o próximo.
const IPV4_LOOKUPS = [
  'https://checkip.amazonaws.com',
  'https://ipv4.icanhazip.com',
  'https://api4.ipify.org',
]

export async function fetchPublicIpv4(): Promise<string> {
  for (const url of IPV4_LOOKUPS) {
    try {
      const res = await fetch(url)
      if (!res.ok) continue
      const ip = (await res.text()).trim()
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return ip
    } catch {
      // Bloqueado pelo navegador ou sem rede: tenta o próximo serviço.
    }
  }
  throw new Error('Não foi possível identificar seu IPv4 público para liberar o firewall')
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
