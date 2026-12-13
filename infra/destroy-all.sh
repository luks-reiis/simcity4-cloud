#!/usr/bin/env bash
# Botão de pânico: apaga os recursos do SimCity Cloud no GCP, um por um, mantendo o projeto.
# Apaga também o disco sc4-storage (saves e mods). Idempotente: recursos ausentes são ignorados.
# DRY_RUN=1 mostra os comandos sem executar nada.
set -euo pipefail

: "${PROJECT_ID:?Defina PROJECT_ID (ex: export PROJECT_ID=simcity-cloud)}"
ZONE="${ZONE:-southamerica-east1-b}"
REGION="${ZONE%-*}"
VM_NAME="${VM_NAME:-sc4-vm}"
DISK_NAME="${DISK_NAME:-sc4-storage}"
FIREWALL_RULE="${FIREWALL_RULE:-sc4-allow-stream}"
RUN_SERVICE="${RUN_SERVICE:-simcity-cloud}"
AR_REPO="${AR_REPO:-simcity-cloud}"
SA_NAME="${SA_NAME:-simcity-cloud-run}"
SA_EMAIL="$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"
DRY_RUN="${DRY_RUN:-0}"

gc() { gcloud --project="$PROJECT_ID" "$@"; }
exists() { gc "$@" >/dev/null 2>&1; }
run() {
  if [[ "$DRY_RUN" == "1" ]]; then
    echo "    [DRY_RUN] $*"
  else
    "$@"
  fi
}

echo "ATENÇÃO: isto apaga os recursos do SimCity Cloud no projeto '$PROJECT_ID':"
echo "  - Cloud Run: $RUN_SERVICE ($REGION)"
echo "  - VM: $VM_NAME ($ZONE)"
echo "  - Disco: $DISK_NAME (SAVES E MODS SERÃO PERDIDOS)"
echo "  - Regra de firewall: $FIREWALL_RULE"
echo "  - Artifact Registry: $AR_REPO (com as imagens)"
echo "  - Service Account: $SA_EMAIL (e suas permissões no projeto)"
echo "  - Firestore: banco (default) (sessões e configurações)"
echo "  - Bucket de build do Cloud Build: gs://${PROJECT_ID}_cloudbuild"
echo
read -r -p "Para confirmar, digite o ID do projeto ($PROJECT_ID): " typed
if [[ "$typed" != "$PROJECT_ID" ]]; then
  echo "ID não confere. Nada foi apagado." >&2
  exit 1
fi

echo "==> Cloud Run ${RUN_SERVICE}"
if exists run services describe "$RUN_SERVICE" --region="$REGION"; then
  run gcloud --project="$PROJECT_ID" run services delete "$RUN_SERVICE" --region="$REGION" --quiet
else
  echo "    não existe"
fi

echo "==> VM ${VM_NAME}"
if exists compute instances describe "$VM_NAME" --zone="$ZONE"; then
  run gcloud --project="$PROJECT_ID" compute instances delete "$VM_NAME" --zone="$ZONE" --quiet
else
  echo "    não existe"
fi

echo "==> Disco ${DISK_NAME}"
if exists compute disks describe "$DISK_NAME" --zone="$ZONE"; then
  run gcloud --project="$PROJECT_ID" compute disks delete "$DISK_NAME" --zone="$ZONE" --quiet
else
  echo "    não existe"
fi

echo "==> Regra de firewall ${FIREWALL_RULE}"
if exists compute firewall-rules describe "$FIREWALL_RULE"; then
  run gcloud --project="$PROJECT_ID" compute firewall-rules delete "$FIREWALL_RULE" --quiet
else
  echo "    não existe"
fi

echo "==> Artifact Registry ${AR_REPO}"
if exists artifacts repositories describe "$AR_REPO" --location="$REGION"; then
  run gcloud --project="$PROJECT_ID" artifacts repositories delete "$AR_REPO" --location="$REGION" --quiet
else
  echo "    não existe"
fi

echo "==> Service Account ${SA_NAME} e permissões"
if exists iam service-accounts describe "$SA_EMAIL"; then
  for role in compute.instanceAdmin.v1 compute.securityAdmin datastore.user; do
    run gcloud projects remove-iam-policy-binding "$PROJECT_ID" \
      --member="serviceAccount:$SA_EMAIL" --role="roles/$role" --condition=None --quiet
  done
  run gcloud --project="$PROJECT_ID" iam service-accounts delete "$SA_EMAIL" --quiet
else
  echo "    não existe"
fi

echo "==> Firestore (default)"
if exists firestore databases describe --database="(default)"; then
  run gcloud --project="$PROJECT_ID" firestore databases delete --database="(default)" --quiet
else
  echo "    não existe"
fi

echo "==> Buckets do Cloud Build"
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
for BUCKET in "gs://${PROJECT_NUMBER}-global-cloudbuild-logs" "gs://${PROJECT_ID}_cloudbuild"; do
  if exists storage buckets describe "$BUCKET"; then
    run gcloud --project="$PROJECT_ID" storage rm --recursive "$BUCKET" --quiet
  else
    echo "    $BUCKET não existe"
  fi
done

echo
echo "Pronto. Itens que este script NÃO apaga (fazer no Console se quiser zerar tudo):"
echo "  - Firebase: app Web registrado e domínios autorizados (Firebase Console)."
echo "  - Orçamento de faturamento (Faturamento > Orçamentos e alertas)."
echo "  - O projeto em si e as APIs ativadas (não geram custo sozinhos)."
