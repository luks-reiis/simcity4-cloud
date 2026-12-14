#!/usr/bin/env bash
# Provisiona disco persistente, regra de firewall e VM Spot do SimCity Cloud.
# Idempotente: recursos já existentes são reutilizados.
set -euo pipefail

: "${PROJECT_ID:?Defina PROJECT_ID (ex: export PROJECT_ID=meu-projeto)}"
ZONE="${ZONE:-southamerica-east1-b}"
REGION="${ZONE%-*}"
VM_NAME="${VM_NAME:-sc4-vm}"
MACHINE_TYPE="${MACHINE_TYPE:-e2-standard-2}"
DISK_NAME="${DISK_NAME:-sc4-storage}"
DISK_SIZE="${DISK_SIZE:-30GB}"
DISK_TYPE="${DISK_TYPE:-pd-ssd}"
NETWORK_TAG="${NETWORK_TAG:-sc4-stream}"
FIREWALL_RULE="${FIREWALL_RULE:-sc4-allow-stream}"
STREAM_TCP_PORT="${STREAM_TCP_PORT:-3001}"
SOURCE_RANGES="${SOURCE_RANGES:-0.0.0.0/0}"

gc() { gcloud --project="$PROJECT_ID" "$@"; }
exists() { gc "$@" >/dev/null 2>&1; }

echo "==> Firestore (banco (default), modo Native, ${REGION})"
gc services enable firestore.googleapis.com
if exists firestore databases describe --database='(default)'; then
  echo "    já existe, reutilizando"
else
  gc firestore databases create --database='(default)' \
    --location="$REGION" --type=firestore-native
fi

echo "==> Disco persistente ${DISK_NAME} (${DISK_TYPE}, ${DISK_SIZE})"
if exists compute disks describe "$DISK_NAME" --zone="$ZONE"; then
  echo "    já existe, reutilizando"
else
  gc compute disks create "$DISK_NAME" --zone="$ZONE" --type="$DISK_TYPE" --size="$DISK_SIZE"
fi

echo "==> Regra de firewall ${FIREWALL_RULE}"
if exists compute firewall-rules describe "$FIREWALL_RULE"; then
  gc compute firewall-rules update "$FIREWALL_RULE" \
    --rules="tcp:${STREAM_TCP_PORT}" --source-ranges="$SOURCE_RANGES"
else
  gc compute firewall-rules create "$FIREWALL_RULE" \
    --direction=INGRESS --action=ALLOW \
    --rules="tcp:${STREAM_TCP_PORT}" \
    --source-ranges="$SOURCE_RANGES" \
    --target-tags="$NETWORK_TAG"
fi

echo "==> VM Spot ${VM_NAME} (${MACHINE_TYPE})"
if exists compute instances describe "$VM_NAME" --zone="$ZONE"; then
  echo "    já existe, reutilizando"
else
  # STOP em vez de DELETE: a VM é parada (sem cobrança de CPU) e o disco é preservado.
  gc compute instances create "$VM_NAME" \
    --zone="$ZONE" \
    --machine-type="$MACHINE_TYPE" \
    --provisioning-model=SPOT \
    --instance-termination-action=STOP \
    --image-family=ubuntu-2204-lts --image-project=ubuntu-os-cloud \
    --tags="$NETWORK_TAG" \
    --disk="name=${DISK_NAME},device-name=google-${DISK_NAME},mode=rw,auto-delete=no"
fi

echo "==> Status"
gc compute instances describe "$VM_NAME" --zone="$ZONE" --format="value(status,networkInterfaces[0].accessConfigs[0].natIP)"
