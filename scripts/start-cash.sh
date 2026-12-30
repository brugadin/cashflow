#!/usr/bin/env bash
# Use a clean process for the offline mock. Do not inherit provider credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
exec env -i PATH="$PATH" TZ=Europe/Amsterdam node scripts/cash-preview.mjs "$@"
