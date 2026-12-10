# Copilot Instructions — SimCity Cloud

## Visão Geral do Projeto
Plataforma pessoal de cloud gaming self-hosted para jogar **SimCity 4 Deluxe (Steam AppID 24780)** diretamente pelo navegador web, com custo mínimo (pay-per-use) e controle de sessão/gastos em tempo real.

## Arquitetura & Stack
1. **Portal & Orquestrador (Serverless):**
   - **Frontend:** Next.js (App Router) ou React + Vite + TypeScript + Tailwind CSS (build estático ou SSR leve).
   - **Backend / API:** Node.js + TypeScript (rodando no **Google Cloud Run**, fornecendo HTTPS nativo sem domínio customizado).
   - **Autenticação:** **Firebase Auth** (Google Sign-In restrito exclusivamente ao `ALLOWED_EMAIL` definido via variável de ambiente).
   - **Banco de Dados:** **Google Cloud Firestore** (coleções `sessions` e `config` para histórico de uso, cálculo de horas e estimativa de custo em BRL/USD).
   - **Orquestração GCP:** `@google-cloud/compute` SDK para controlar a VM (`instances.get`, `instances.start`, `instances.stop`, `instances.setMachineType`).

2. **Engine do Jogo (Compute Engine — `southamerica-east1`):**
   - **OS:** Ubuntu 22.04/24.04 LTS com disco persistente separado (`/mnt/disks/sc4-data`, 30 GB SSD `pd-ssd`) para manter `/home/default`, Steam, mods (NAM) e regiões/saves intactos entre recriações de VM.
   - **Perfis de Hardware:**
     - `poc` (CPU): `e2-standard-2` ou `c2d-standard-2` (codificação via software).
     - `turbo` (GPU): `n1-standard-4` + `nvidia-tesla-t4` (Spot VM, codificação por hardware NVENC).
   - **Container:** `Steam-Headless/docker-steam-headless` (ou `linuxserver/steam` com Selkies-GStreamer WebRTC) via Docker Compose.
   - **Launch Options SC4:** `-applaunch 24780 -CustomResolution:enabled -r1920x1080x32 -CPUCount:1 -intro:off`.

3. **Segurança & FinOps (Auto-Shutdown):**
   - Toda rota `/api/*` do Cloud Run deve validar o `Authorization: Bearer <firebase_id_token>` e verificar `decodedToken.email === process.env.ALLOWED_EMAIL`.
   - Firewall dinâmico ou proxy/token temporário para liberar acesso à porta do stream apenas para o IP do cliente autenticado.
   - Daemon/cron na VM (`watchdog.sh`) que verifica a cada 5 minutos se há conexões ativas na porta do streaming ou se o processo `SimCity 4.exe` está rodando; após 15 minutos de inatividade, executa `sudo shutdown -h now`.

## Diretrizes de Código para o Copilot
- Priorize código direto, tipado (TypeScript estrito) e sem over-engineering.
- Nunca hardcode credenciais, Project IDs, nomes de zona ou e-mails; use sempre variáveis de ambiente (`.env.example`).
- Para scripts de infraestrutura (`infra/`), prefira shell scripts idempotentes (`gcloud` CLI) e `docker-compose.yml` limpo.
- Mantenha todas as operações da API do Compute Engine idempotentes (ex: se a VM já estiver `RUNNING`, retornar o IP e status sem falhar).
