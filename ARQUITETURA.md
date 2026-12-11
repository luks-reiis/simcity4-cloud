# SimCity Cloud: arquitetura (até a Fase 5)

Jogo SimCity 4 Deluxe (Steam AppID 24780) rodando numa VM do GCP e transmitido pelo navegador, com um painel para ligar, desligar e acompanhar o custo.

## Visão geral

```mermaid
flowchart LR
  subgraph Navegador
    U[Lucas no navegador]
  end

  subgraph Firebase
    AUTH[Firebase Auth<br/>Login Google]
  end

  subgraph GCP["Projeto GCP simcity-cloud"]
    subgraph CR["Cloud Run (southamerica-east1)"]
      WEB[Painel: front React + API Express]
    end
    AR[(Artifact Registry<br/>imagem do painel)]
    CB[Cloud Build]
    FS[(Firestore<br/>sessions / config)]
    subgraph CE["Compute Engine: sc4-vm (e2-standard-2, Spot)"]
      WD[watchdog.sh<br/>systemd timer]
      STEAM[Container sc4-steam<br/>Selkies + Steam + SimCity 4]
    end
    DISK[(Disco sc4-storage<br/>30 GB pd-ssd)]
    FW[Firewall sc4-allow-stream<br/>porta 3001 só para o IP do usuário]
  end

  U -->|https| WEB
  U -->|login| AUTH
  WEB -->|valida ID token| AUTH
  WEB -->|start / stop / status| CE
  WEB -->|atualiza regra| FW
  WEB -->|registra sessão| FS
  U -->|stream HTTPS :3001| STEAM
  STEAM --- DISK
  WD -->|desliga se ociosa| CE
  CB -->|build| AR
  CR -->|imagem| AR
```

## O que roda onde

- **Cloud Run:** um único container com o painel. O Express responde à API (`/api/*`) e entrega os arquivos do front (React já compilado). Não há VM nem disco próprio. O Google executa o container só quando há acessos.
- **Compute Engine (`sc4-vm`):** o computador virtual que roda o jogo (Steam + SimCity 4 no container `sc4-steam`) e o watchdog. É a única parte com disco de 30 GB e a única cobrada por hora ligada.
- **Firestore:** histórico de sessões e resumo de custos. Não executa código.
- **Firebase Auth:** login com Google. Não executa código.
- **Cloud Build / Artifact Registry:** constroem e guardam a imagem do painel. Não ficam no ar.

## Componentes

### Painel (Cloud Run)

- **Front** (`web/src/`): React + Vite + TypeScript. Login com Google (`App.tsx`, `firebase.ts`), dashboard com status da VM, botões **Ligar e Jogar** e **Desligar**, e consumo do mês (`Dashboard.tsx`, `api.ts`).
- **API** (`web/server/`): Express 5 + TypeScript. Serve o front buildado e as rotas `/api/*`:
  - `auth.ts`: exige `Authorization: Bearer <ID token>` e confere `email === ALLOWED_EMAIL` com e-mail verificado.
  - `gcp-compute.ts`: lê o estado da VM, libera o firewall para o IP do usuário, liga e desliga a VM. As operações são idempotentes.
  - `sessions.ts`: registra o início e o fim de cada sessão no Firestore e calcula o resumo do mês.
  - `cost-calculator.ts`: converte horas e disco em R$ (com testes em `cost-calculator.test.ts`).
  - `config.ts`: lê tudo de variáveis de ambiente, sem valores fixos no código.
- **IP do usuário:** o Cloud Run recebe o IP da requisição. Se a conexão for IPv6, o navegador informa o IPv4 (campo `clientIpv4`), obtido de serviços só com IPv4 (`checkip.amazonaws.com`, `ipv4.icanhazip.com`, `api4.ipify.org`). A VM não tem IPv6, então o firewall precisa de IPv4.
- **Imagem:** `web/Dockerfile` (multi-stage, `node:24-slim`, usuário `node`). As variáveis `VITE_*` entram como build args, vindas de `infra/cloudbuild.yaml`.

### Engine do jogo (Compute Engine)

- **VM `sc4-vm`:** `e2-standard-2`, Spot, zona `southamerica-east1-b`. Criada por `infra/gcp-setup.sh`.
- **Disco `sc4-storage`:** 30 GB `pd-ssd`, separado da VM, para manter Steam, mods e saves entre recriações.
- **Container `sc4-steam`:** `lscr.io/linuxserver/steam` via `infra/docker-compose.yml`. Porta 3001 (stream HTTPS com certificado autoassinado), `shm_size` 2 GB. Sem autenticação básica: a proteção principal é o firewall.
- **Bootstrap:** `infra/vm-bootstrap.sh` instala o Docker e sobe o compose em `/opt/simcity-cloud`.
- **Watchdog:** `infra/watchdog.sh` (systemd timer a cada 5 minutos). Considera a VM em uso se houver conexão na porta 3001 ou se o processo `SimCity 4` estiver rodando. Após 15 minutos ociosa, executa `shutdown -h now`.

### Firewall

- `sc4-allow-stream`: libera a porta 3001 só para o IP do usuário (`<ip>/32`). O painel atualiza essa regra a cada **Ligar e Jogar**.

### Deploy

- `infra/cloud-run-deploy.sh` (idempotente): ativa as APIs, cria a service account `simcity-cloud-run` com as roles mínimas (`compute.instanceAdmin.v1`, `compute.securityAdmin`, `datastore.user`), cria o repositório `simcity-cloud` no Artifact Registry, faz o build pelo Cloud Build (`infra/cloudbuild.yaml`) e publica no Cloud Run com `--allow-unauthenticated`. A autenticação fica na API.

## Fluxo de uso

1. Você entra na URL do painel e faz login com o Google.
2. **Ligar e Jogar:** o painel libera o firewall para o seu IP, liga a VM, abre uma sessão no Firestore e espera o stream responder.
3. Quando o stream fica pronto, o painel abre `https://<ip-da-vm>:3001` (aceite o aviso do certificado na primeira vez).
4. **Desligar:** o painel desliga a VM e fecha a sessão no Firestore, com o custo calculado.
5. Se você esquecer a VM ligada, o watchdog a desliga após 15 minutos ociosa.

## Custos (referência)

- VM: cerca de R$ 0,14 por hora ligada.
- Disco: cerca de R$ 50 por mês, mesmo com a VM desligada (é o maior custo fixo).
- Painel (Cloud Run), Firestore, Artifact Registry, Cloud Build e Firebase Auth: uso baixo, com custo próximo de zero.

## Pendências

- Testes reais do watchdog na VM (`wd-test-*`).
- Fase 4: modo Turbo com GPU T4 (adiada).
- Domínio e HTTPS válido para o stream (opcional: DuckDNS + Caddy).
- Runbook, por último, quando tudo estiver pronto.
