#!/usr/bin/env bash
# Prepara a VM Ubuntu: Docker, formatação/montagem do disco persistente e permissões.
# Executar na VM como root (sudo). Idempotente.
set -euo pipefail

DISK_DEVICE="${DISK_DEVICE:-/dev/disk/by-id/scsi-0Google_PersistentDisk_google-sc4-storage}"
MOUNT_POINT="${MOUNT_POINT:-/mnt/disks/sc4-data}"
APP_UID="${APP_UID:-1000}"
APP_GID="${APP_GID:-1000}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WATCHDOG_BIN="${WATCHDOG_BIN:-/usr/local/bin/sc4-watchdog.sh}"

if [[ $EUID -ne 0 ]]; then
  echo "Execute como root (sudo)." >&2
  exit 1
fi

echo "==> Docker"
if ! command -v docker >/dev/null; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io docker-compose-v2
fi
systemctl enable --now docker

echo "==> Disco persistente"
if ! blkid "$DISK_DEVICE" >/dev/null 2>&1; then
  echo "    sem sistema de arquivos, formatando (ext4) — só ocorre na 1ª vez"
  mkfs.ext4 -m 0 -F -E lazy_itable_init=0,lazy_journal_init=0,discard "$DISK_DEVICE"
fi

mkdir -p "$MOUNT_POINT"
if ! mountpoint -q "$MOUNT_POINT"; then
  mount -o discard,defaults "$DISK_DEVICE" "$MOUNT_POINT"
fi

UUID="$(blkid -s UUID -o value "$DISK_DEVICE")"
if ! grep -q "$UUID" /etc/fstab; then
  echo "UUID=${UUID} ${MOUNT_POINT} ext4 discard,defaults,nofail 0 2" >> /etc/fstab
fi

echo "==> Disco persistente"
if ! blkid "$DISK_DEVICE" >/dev/null 2>&1; then
  echo "    sem sistema de arquivos, formatando (ext4) — só ocorre na 1ª vez"
  mkfs.ext4 -m 0 -F -E lazy_itable_init=0,lazy_journal_init=0,discard "$DISK_DEVICE"
fi

mkdir -p "$MOUNT_POINT"
if ! mountpoint -q "$MOUNT_POINT"; then
  mount -o discard,defaults "$DISK_DEVICE" "$MOUNT_POINT"
fi

UUID="$(blkid -s UUID -o value "$DISK_DEVICE")"
if ! grep -q "$UUID" /etc/fstab; then
  echo "UUID=${UUID} ${MOUNT_POINT} ext4 discard,defaults,nofail 0 2" >> /etc/fstab
fi

echo "==> Diretório home do Steam (/config no container)"
mkdir -p "$MOUNT_POINT/home"
chown -R "${APP_UID}:${APP_GID}" "$MOUNT_POINT/home"

echo "==> Watchdog de auto-shutdown (timer a cada 5 min)"
install -m 0755 "$SCRIPT_DIR/watchdog.sh" "$WATCHDOG_BIN"
cat > /etc/systemd/system/sc4-watchdog.service <<EOF
[Unit]
Description=SimCity Cloud - desliga a VM após ociosidade

[Service]
Type=oneshot
ExecStart=${WATCHDOG_BIN}
EOF
cat > /etc/systemd/system/sc4-watchdog.timer <<'EOF'
[Unit]
Description=Executa o watchdog do SimCity Cloud a cada 5 minutos

[Timer]
OnBootSec=5min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now sc4-watchdog.timer

echo "==> Pronto. Próximo passo: copie infra/ para a VM e rode 'docker compose up -d'."
