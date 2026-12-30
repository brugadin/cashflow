#!/usr/bin/env bash
# Install in a disposable, credential-free Linux checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
node --version
npm --version
for package in . api shared; do
  npm --prefix "$package" ci --include=dev --no-audit --no-fund --prefer-offline
done
npm --prefix shared run build
bash scripts/verify-cash.sh
