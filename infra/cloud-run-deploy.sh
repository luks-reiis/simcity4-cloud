#!/usr/bin/env bash
# Deploy idempotente do portal (web/) no Cloud Run.
# Lê as variáveis de web/.env (nunca commitado) e não grava nenhum valor no repositório.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
set -a
# shellcheck disable=SC1091
source "$REPO_DIR/web/.env"
set +a

REGION="southamerica-east1"
SERVICE="simcity-cloud"
SA_NAME="simcity-cloud-run"
SA_EMAIL="$SA_NAME@$GCP_PROJECT_ID.iam.gserviceaccount.com"
AR_REPO="simcity-cloud"
IMAGE="$REGION-docker.pkg.dev/$GCP_PROJECT_ID/$AR_REPO/web:$(date +%Y%m%d%H%M%S)"

gcloud config set project "$GCP_PROJECT_ID" >/dev/null

echo "==> Ativando APIs"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

echo "==> Service Account do Cloud Run"
if ! gcloud iam service-accounts describe "$SA_EMAIL" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$SA_NAME" --display-name="SimCity Cloud Run"
fi
for role in compute.instanceAdmin.v1 compute.securityAdmin datastore.user; do
  gcloud projects add-iam-policy-binding "$GCP_PROJECT_ID" \
    --member="serviceAccount:$SA_EMAIL" --role="roles/$role" --condition=None >/dev/null
done

echo "==> Repositório de imagens"
if ! gcloud artifacts repositories describe "$AR_REPO" --location="$REGION" >/dev/null 2>&1; then
  gcloud artifacts repositories create "$AR_REPO" --location="$REGION" --repository-format=docker
fi

echo "==> Build da imagem"
SUBSTITUTIONS="_IMAGE=$IMAGE"
for var in VITE_FIREBASE_API_KEY VITE_FIREBASE_AUTH_DOMAIN VITE_FIREBASE_PROJECT_ID \
  VITE_FIREBASE_STORAGE_BUCKET VITE_FIREBASE_MESSAGING_SENDER_ID VITE_FIREBASE_APP_ID VITE_ALLOWED_EMAIL; do
  SUBSTITUTIONS+=",_$var=${!var}"
done
gcloud builds submit "$REPO_DIR/web" --config="$REPO_DIR/infra/cloudbuild.yaml" --substitutions="$SUBSTITUTIONS"

echo "==> Deploy no Cloud Run"
gcloud run deploy "$SERVICE" \
  --image="$IMAGE" \
  --region="$REGION" \
  --service-account="$SA_EMAIL" \
  --allow-unauthenticated \
  --set-env-vars="GCP_PROJECT_ID=$GCP_PROJECT_ID,GCP_ZONE=$GCP_ZONE,GCP_VM_NAME=$GCP_VM_NAME,GCP_FIREWALL_RULE=$GCP_FIREWALL_RULE,ALLOWED_EMAIL=$ALLOWED_EMAIL,COST_VM_HOURLY_BRL=$COST_VM_HOURLY_BRL,COST_DISK_MONTHLY_BRL=$COST_DISK_MONTHLY_BRL"

URL="$(gcloud run services describe "$SERVICE" --region="$REGION" --format='value(status.url)')"
echo "==> Pronto: $URL"
echo "Lembrete: adicione o host de $URL em Authentication > Settings > Authorized domains no Firebase Console."
