function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Variável de ambiente obrigatória ausente: ${name}`)
  return value
}

export const config = {
  port: Number(process.env.PORT ?? 8080),
  projectId: required('GCP_PROJECT_ID'),
  zone: required('GCP_ZONE'),
  vmName: required('GCP_VM_NAME'),
  firewallRule: required('GCP_FIREWALL_RULE'),
  allowedEmail: required('ALLOWED_EMAIL'),
  streamPort: Number(process.env.STREAM_PORT ?? 3001),
  // Só para teste local: IP público IPv4 usado quando a API vê loopback (port forward).
  devPublicIp: process.env.DEV_PUBLIC_IP ?? '',
  costVmHourlyBrl: Number(required('COST_VM_HOURLY_BRL')),
  costDiskMonthlyBrl: Number(required('COST_DISK_MONTHLY_BRL')),
}
