---
name: verify-cashflow
description: Verify Personal and Shared cash projections, ledger imports, pending receipts, daily balance UI and API safety before handing off a Cashflow change. Use only synthetic data.
---

# Verify Cashflow

1. From the repository root check `git status --short --branch`, `git rev-parse HEAD` and the task diff. Confirm this is a synthetic checkout with no live credentials. Do not print environment values. If dependencies are missing, use `bash scripts/setup-cash.sh` during installation.
2. Run `bash scripts/verify-cash.sh` for focused checks. Inspect the [cash scenarios](../../../src/planner/cashAccounts.contract.test.ts). For code changes, reproduce a specific failure before editing. Rerun the affected check after the fix.
3. For display changes, follow [the design checks](../../../docs/DESIGN.md). Check touch at 360 px and keyboard at desktop width using the local development server. Confirm the selected date and both balances remain visible. Distinguish real browser checks from simulated DOM tests.
4. Run `bash scripts/verify-cash.sh --full`. Check the build, Node tests and Vitest exit status. Inspect `git diff --check`, `git diff --cached --check`, untracked files and changes since step 1. Never discard work to obtain a clean result.
5. Report pass and fail counts, any skipped checks and the evidence for the result. For a discrepancy show the fictional account, day, expected and actual cents, and likely cause. Stop at local review unless explicitly authorised to publish.

These tests start with planner entries. They cannot certify consent, provider pagination, transfer pairing or a real bank connection.
