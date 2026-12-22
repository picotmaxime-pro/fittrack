#!/usr/bin/env bash
set -euo pipefail

echo "Installation de FitTrack"
echo "========================"

if ! command -v node >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    echo "Node.js est requis. Installation du canal Node.js 22 via Homebrew..."
    brew install node@22
  else
    echo "Node.js 22 ou supérieur est requis. Installez-le depuis nodejs.org ou votre gestionnaire de paquets, puis relancez ce script."
    exit 1
  fi
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "Node.js 22 ou supérieur est requis (version détectée : $(node --version))."
  exit 1
fi

echo "Node.js utilisé : $(node --version)"
echo "Installation reproductible des dépendances verrouillées..."
npm ci

echo "Vérification des dépendances de production..."
npm audit --omit=dev

echo "Installation terminée. Copiez .env.example vers .env et configurez les variables avant npm run dev."
