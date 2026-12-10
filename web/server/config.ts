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
}
