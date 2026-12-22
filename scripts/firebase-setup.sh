#!/usr/bin/env bash
# À lancer UNE fois, par le propriétaire du projet Firebase, dans Google Cloud Shell : bash scripts/firebase-setup.sh
# Autorise les GitHub Actions de la branche main de ce dépôt (et elles seules) à déployer sur Firebase.
# Aucune clé n'est créée : rien de secret à copier. Peut être relancé sans risque.
set -euo pipefail

PROJECT=touchecoule-cd7bb
REPO=vmousar/touchecoule
SA=github-deploy@$PROJECT.iam.gserviceaccount.com
NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
RUNTIME=$NUMBER-compute@developer.gserviceaccount.com # compte sous lequel tourne le serveur de jeu
g() { gcloud --project "$PROJECT" --quiet "$@"; }

if [ "$(gcloud billing projects describe "$PROJECT" --format='value(billingEnabled)')" != "True" ]; then
  echo "Le projet n'est pas encore au forfait Blaze : active-le dans la console Firebase, puis relance ce script." >&2
  exit 1
fi

echo "1/4 Services Google nécessaires…"
g services enable cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  cloudscheduler.googleapis.com compute.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  firebaserules.googleapis.com firestore.googleapis.com cloudbilling.googleapis.com cloudresourcemanager.googleapis.com \
  eventarc.googleapis.com pubsub.googleapis.com firebaseextensions.googleapis.com

echo "2/4 Compte de déploiement…"
g iam service-accounts describe "$SA" >/dev/null 2>&1 || { g iam service-accounts create github-deploy --display-name="Déploiement depuis GitHub"; sleep 10; }
for role in firebase.viewer firebaserules.admin cloudfunctions.admin run.admin cloudscheduler.admin artifactregistry.admin serviceusage.serviceUsageConsumer; do
  g projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="roles/$role" --condition=None >/dev/null
done
g iam service-accounts add-iam-policy-binding "$RUNTIME" --member="serviceAccount:$SA" --role=roles/iam.serviceAccountUser >/dev/null

echo "3/4 Droits du serveur de jeu (base de données, construction)…"
for role in datastore.user cloudbuild.builds.builder; do
  g projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$RUNTIME" --role="roles/$role" --condition=None >/dev/null
done

echo "4/4 Lien de confiance avec GitHub ($REPO, branche main)…"
g iam workload-identity-pools describe github --location=global >/dev/null 2>&1 \
  || g iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
g iam workload-identity-pools providers describe touchecoule --location=global --workload-identity-pool=github >/dev/null 2>&1 \
  || g iam workload-identity-pools providers create-oidc touchecoule --location=global --workload-identity-pool=github \
    --issuer-uri=https://token.actions.githubusercontent.com \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
    --attribute-condition="assertion.repository == '$REPO' && assertion.ref == 'refs/heads/main'"
g iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$REPO" >/dev/null

echo
echo "C'est prêt. Dernière étape, sur GitHub : créer la variable FIREBASE_DEPLOY avec la valeur oui"
echo "https://github.com/$REPO/settings/variables/actions/new"
