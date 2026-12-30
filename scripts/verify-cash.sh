#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $# -gt 1 || ( $# -eq 1 && $1 != --full ) ]]; then
  echo 'Usage: bash scripts/verify-cash.sh [--full]' >&2
  exit 2
fi
export npm_config_offline=true npm_config_audit=false npm_config_fund=false
export NODE_ENV=test
workers=(--maxWorkers=2 --minWorkers=1)

if [[ $# -eq 0 ]]; then
  node scripts/scan-secrets.cjs
  npm test -- "${workers[@]}" src/planner/{cashAccounts.contract,ledger,sim,payday}.test.ts \
    src/planner/{BalanceChart,PaydayPanel}.test.tsx
  exit 0
fi

# The Functions build overwrites tracked JS. Test a copy of the working files
# so local edits are included and generated files never enter the source tree.
root="$PWD"
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT
git ls-files -z --cached --others --exclude-standard --deduplicate |
  while IFS= read -r -d '' file; do
    if [[ -f "$file" && ! -L "$file" ]]; then printf '%s\0' "$file"; fi
  done | tar -cf - --null -T - | tar -xf - -C "$scratch"
cd "$scratch"
for package in . api shared; do
  ln -s "$root/$package/node_modules" "$package/node_modules"
done

# Run the build stages without reinstalling shared dependencies. Run every
# Vitest suite, including the planner cases covered by the normal postbuild.
node scripts/scan-secrets.cjs
npm --prefix shared run build
node_modules/.bin/vite build
npm run build:functions
node --test scripts/security-checks.cjs scripts/test-userdata-batch.cjs
npm test -- "${workers[@]}"
bash scripts/start-cash.sh --check
bash scripts/start-cash.sh --received --check
