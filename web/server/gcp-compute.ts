import { FirewallsClient, InstancesClient } from '@google-cloud/compute'
import { config } from './config.ts'

export type VmStatus = 'PROVISIONING' | 'STAGING' | 'RUNNING' | 'STOPPING' | 'SUSPENDING' | 'SUSPENDED' | 'REPAIRING' | 'TERMINATED'

export interface VmInfo {
  status: VmStatus
  externalIp: string | null
  machineType: string
}

const instances = new InstancesClient()
const firewalls = new FirewallsClient()

const instanceRef = { project: config.projectId, zone: config.zone, instance: config.vmName }

export async function getVm(): Promise<VmInfo> {
  const [vm] = await instances.get(instanceRef)
  return {
    status: (vm.status ?? 'TERMINATED') as VmStatus,
    externalIp: vm.networkInterfaces?.[0]?.accessConfigs?.[0]?.natIP ?? null,
    machineType: vm.machineType?.split('/').pop() ?? 'desconhecido',
  }
}

// Mantém o firewall aberto só para o IP do usuário que ligou a VM.
export async function allowOnlyIp(ip: string): Promise<void> {
  await firewalls.patch({
    project: config.projectId,
    firewall: config.firewallRule,
    firewallResource: { sourceRanges: [`${ip}/32`] },
  })
}

const POLL_INTERVAL_MS = 3000
const POLL_TIMEOUT_MS = 180_000

// Espera o status chegar ao alvo, em vez de depender do objeto de operação da SDK.
async function waitForStatus(target: VmStatus): Promise<VmInfo> {
  const deadline = Date.now() + POLL_TIMEOUT_MS
  for (;;) {
    const vm = await getVm()
    if (vm.status === target) return vm
    if (Date.now() > deadline) throw new Error(`VM não chegou a ${target} (atual: ${vm.status})`)
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
  }
}

// Idempotente: se a VM já estiver ligada, apenas retorna o estado atual.
export async function startVm(): Promise<VmInfo> {
  const current = await getVm()
  if (current.status === 'RUNNING') return current

  await instances.start(instanceRef)
  return waitForStatus('RUNNING')
}

// Não espera RUNNING: o front acompanha o status por polling (a VM leva minutos).
export async function requestStartVm(): Promise<VmInfo> {
  const current = await getVm()
  if (current.status === 'RUNNING' || current.status === 'STAGING') return current

  await instances.start(instanceRef)
  return getVm()
}

// Idempotente: se a VM já estiver desligada, apenas retorna o estado atual.
export async function stopVm(): Promise<VmInfo> {
  const current = await getVm()
  if (current.status === 'TERMINATED') return current

  await instances.stop(instanceRef)
  return waitForStatus('TERMINATED')
}
