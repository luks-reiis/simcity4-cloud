# Plano de Desenvolvimento — SimCity Cloud

## Estrutura de Pastas do Repositório
```text
simcity-cloud/
├── .github/
│   └── copilot-instructions.md   # Contexto arquitetural para o Copilot
├── infra/
│   ├── gcp-setup.sh              # Criação do disco persistente, firewall, IAM e VM Spot
│   ├── vm-bootstrap.sh           # Instalação Docker, NVIDIA Container Toolkit e montagem do disco
│   ├── docker-compose.yml        # Container Steam-Headless / Selkies
│   └── watchdog.sh               # Auto-shutdown por ociosidade (15 min)
├── web/                          # Portal Web + API (Deploy único no Cloud Run)
│   ├── src/
│   │   ├── app/                  # Páginas (Login, Dashboard, Controles) e API Routes
│   │   ├── lib/
│   │   │   ├── firebase-client.ts
│   │   │   ├── firebase-admin.ts
│   │   │   ├── gcp-compute.ts    # Wrapper tipado para start/stop/status/machineType
│   │   │   └── cost-calculator.ts# Cálculo em tempo real (CPU vs GPU Spot + Disco)
│   │   └── components/           # Painel de status, seletor POC/GPU, botão "Jogar", log de sessões
│   ├── Dockerfile
│   └── package.json
├── PLAN.md
└── README.md
```

---

## Fase 1: Infraestrutura Base e POC na VM (Custo Mínimo)
**Objetivo:** Subir a VM em São Paulo (`southamerica-east1-b`), montar o disco persistente e validar o *SimCity 4* rodando no navegador via CPU antes de escrever o portal.
- [ ] **1.1. Provisionamento GCP (`infra/gcp-setup.sh`):**
  - Criar disco persistente SSD de 30 GB (`sc4-storage`).
  - Criar VM Spot (`e2-standard-2` ou `c2d-standard-2`) anexando o disco `sc4-storage`.
  - Criar regra de firewall com tag `sc4-stream` liberando apenas as portas do streaming web (ex: `8083` / WebRTC UDP).
- [ ] **1.2. Bootstrap & Container (`infra/vm-bootstrap.sh` & `docker-compose.yml`):**
  - Formatar (na 1ª vez) e montar `/dev/disk/by-id/google-sc4-storage` em `/mnt/disks/sc4-data`.
  - Subir `Steam-Headless` mapeando `/mnt/disks/sc4-data/home` para `/home/default`.
  - Configurar `shm_size: '2gb'` e portas de acesso web.
- [ ] **1.3. Validação Manual do Jogo:**
  - Acessar pelo navegador, logar na Steam (Small Mode), instalar *SimCity 4 Deluxe* e configurar opções de inicialização (`-CustomResolution:enabled -r1920x1080x32 -CPUCount:1 -intro:off`).
  - Testar fluidez, áudio e salvamento de região no disco persistente.

## Fase 2: Watchdog de Segurança Financeira (Auto-Shutdown)
**Objetivo:** Garantir que a VM nunca fique ligada esquecida gerando cobrança.
- [ ] **2.1. Script Watchdog (`infra/watchdog.sh`):**
  - Checar conexões estabelecidas na porta do streaming (`ss -tn state established`) e presença do processo `SimCity 4.exe` (`pgrep -f "SimCity 4"`).
  - Incrementar contador em `/tmp/idle_minutes` quando ambos estiverem inativos; ao atingir `15`, executar `sudo shutdown -h now`.
- [ ] **2.2. Automação no Boot:**
  - Registrar serviço `systemd` ou cron (`*/5 * * * *`) no `vm-bootstrap.sh`.

## Fase 3: Portal Web & Orquestrador (Cloud Run + Firebase)
**Objetivo:** Interface limpa acessível de qualquer dispositivo para ligar/desligar a VM, alternar CPU/GPU e abrir o jogo com 1 clique.
- [ ] **3.1. Autenticação Exclusiva (`firebase-client.ts` & `firebase-admin.ts`):**
  - Tela de login com Google (`signInWithPopup`).
  - Middleware/helper nas rotas `/api/*` validando o ID Token e bloqueando qualquer e-mail diferente de `ALLOWED_EMAIL`.
- [ ] **3.2. API de Controle da VM (`gcp-compute.ts`):**
  - `GET /api/vm/status`: Retorna estado (`RUNNING`, `TERMINATED`, `PROVISIONING`), IP externo atual, tipo de máquina (`poc` ou `turbo`) e URL pronta do stream.
  - `POST /api/vm/start`: Inicia a VM, aguarda atribuição do IP externo, libera o IP atual do usuário na regra de firewall do GCP (segurança extra) e cria registro de sessão aberta no Firestore.
  - `POST /api/vm/stop`: Para a VM e encerra a sessão ativa no Firestore calculando duração e custo estimado.
  - `POST /api/vm/mode`: Com a VM parada, alterna o hardware entre `poc` (CPU) e `turbo` (`n1-standard-4` + NVIDIA T4).
- [ ] **3.3. Dashboard & Telemetria de Custos (`cost-calculator.ts`):**
  - Botão principal **"Ligar e Jogar"** (mostra progresso até o container responder e abre a aba do jogo).
  - Card de consumo mensal (horas jogadas + custo estimado da VM + custo fixo do disco de 30 GB) lido do Firestore.

## Fase 4: Modo Turbo (GPU NVIDIA T4 + NVENC)
**Objetivo:** Ativar aceleração por hardware para streaming 1080p/60fps com latência mínima.
- [ ] **4.1. Suporte NVIDIA no Host:**
  - Adicionar instalação do driver NVIDIA e `nvidia-container-toolkit` no `vm-bootstrap.sh`.
- [ ] **4.2. Profile GPU no Docker Compose:**
  - Configurar `deploy.resources.reservations.devices` para expor a T4 ao container e ativar `NVENC` nas configurações do stream.
- [ ] **4.3. Teste de Alternância:**
  - Validar troca `CPU -> GPU -> CPU` pelo painel web confirmando preservação total dos saves em `/mnt/disks/sc4-data`.

## Fase 5: Deploy Automatizado no Cloud Run
- [x] Criar `Dockerfile` multi-stage enxuto para o app web.
- [x] Configurar Service Account dedicada para o Cloud Run com permissões mínimas (`roles/compute.instanceAdmin.v1`, `roles/compute.securityAdmin` e `roles/datastore.user`).
- [x] Deploy via `infra/cloud-run-deploy.sh` (Cloud Build + `gcloud run deploy simcity-cloud --region southamerica-east1`).
