# Cashflow in Codex Cloud

This is a development environment for two cash accounts. It uses synthetic data. No bank, provider credentials, Azure subscription, model API key or additional MCP server is needed.

## Create the reusable environment

On ChatGPT web or desktop, choose **Settings → Codex Cloud → Environments → Create environment**. Select **brugadin/cashflow**, choose **Get started**, then give the setup assistant this instruction.

> Name the environment Cashflow. Use only brugadin/cashflow. Check out codex/cash-accounts-setup and confirm the commit, AGENTS.md and scripts/setup-cash.sh are present before installation. Use Linux with Bash, Git, GNU tar, Node.js 24 and npm 11. Keep sharing private. Use restricted internet for dependency installation from registry.npmjs.org. Add no secrets, real data or external services. Use bash scripts/setup-cash.sh as the install script. Run bash scripts/verify-cash.sh --full, then set the start command to bash scripts/start-cash.sh. Test it and report the revision and results. Do not push, open a PR or deploy.

### Check the tools in a new task

Follow the [CLI and MCP defaults](../AGENTS.md#prefer-cli-and-mcp). Check the revision and installed commands without reading credentials.

```bash
git status --short --branch
git rev-parse HEAD
for tool in git node npm gh az; do
  command -v "$tool" || printf 'Unavailable in this task: %s\n' "$tool"
done
```

Check the task's available MCP tools separately. A CLI on the path does not establish a signed-in session. For GitHub, verify read access with the repository connector or `gh repo view brugadin/cashflow --json nameWithOwner`. The local preview works without GitHub or Azure credentials.

For an explicitly authorised infrastructure task in an Azure-enabled environment, use `az account show --query '{tenant:tenantId,subscription:id}' --output table` or the equivalent read-only Azure MCP lookup. Match both identifiers to the intended target before making changes. Keep the PEM in the vault and leave this development environment credential-free.

### Install script

Run from the repository root on the setup branch.

```bash
bash scripts/setup-cash.sh
```

This installs the three lockfiles, compiles the shared library and runs the focused checks. Rerun after dependency changes. The full check uses the installed dependencies and a temporary build directory because compiling the Functions project rewrites tracked JavaScript.

### Start instructions

> From the repository root run bash scripts/start-cash.sh in the background. Wait for "Cashflow preview ready" and open http://127.0.0.1:5173 in a new browser profile. Confirm the chart and daily controls render. The script checks the fictional accounts, rejected writes and preview banner before reporting readiness. If startup fails, report the failed step. Do not fall back to the deployed site.

This preview serves a fixed set of fictional records on loopback. It disables the regular API proxy and rejects writes. Use a fresh browser profile so preferences from other development sessions stay separate. Editing and saving are deliberately unavailable.

1. Open Insights and set the reserve to €50 per account. Personal has €0 spending room while a €300 repayment is pending. Shared has €260.
2. Stop the preview. Restart with `bash scripts/start-cash.sh --received` and reload to see the receipt posted. Personal should have €130 spending room. Shared should still have €260.
3. In either version select the sixth day after the opening date on the graph. The scheduled balances are €180 Personal and €510 Shared. The projection includes the expected receipt. The cautious calculation excludes it until posted.

Review the setup log, Git revision, network rules and access list. Keep the environment personal. Save and **Publish** it only after verification. Start a fresh task and verify the revision again. Publishing this environment makes a reusable working copy. It does not activate a bank connection. [Cloud environment documentation](https://learn.chatgpt.com/docs/environments/cloud-environments)

## First task for a personal assistant

> Start a task in Cashflow on codex/cash-accounts-setup. Have Codex run $verify-cashflow. Show me what happens to Personal and Shared on the day of a transfer, after an overlapping replay, and when expected income arrives late. Use fictional entries. Return one before-and-after table, the commit, test counts and anything still unverified. Keep all work local.

If the skill is unavailable in a client, [follow the steps directly](../.agents/skills/verify-cashflow/SKILL.md). The full check is `bash scripts/verify-cash.sh --full`.

## Working agreement

- **Delegate by outcome.** Let one task own a change. Give an independent reviewer the same revision and the acceptance rules. Keep investigation, fixes and verification local. Use GitHub for source and review context.
- **Measure results.** Require zero cents of unexplained drift per account per day, zero extra postings after replay and zero spending room derived from unconfirmed income. Show a small table of balances or a local screenshot with synthetic data when explaining a change.
- **Review before publication.** Ask the reviewer to check isolation, stale reads, double counting and unexpected writes. Run the full suite after fixes. A PR targeting main can trigger a preview deployment. No automated PR, approval, merge or deployment is configured here.
- **Optional weekly check.** After the first successful cloud task, ask the assistant to rerun verification weekly against the chosen revision, report new failures with the smallest reproduction and identify stale environment snapshots. No schedule is installed by this guide.

## Next milestone

Run the offline import replay in parallel with the [sandbox signing plan](SECURITY.md#sandbox-signing-plan). Keep the signing test in a separate, authorised runtime. Do not pass an Entra credential or bank key to a Dotto or Codex task.

Build an offline read-only import preview for two mock accounts. Test overlapping pages, transfer pairing, pending-to-booked changes, interrupted sync and revoked access. Preserve the last verified balances on any failure. A preview must leave the saved plan unchanged. Review [the provider boundaries](SECURITY.md) before introducing a sandbox client.

The existing [planner tests](../src/planner/cashAccounts.contract.test.ts) start after account mapping and pairing. A provider adapter, consent callback and scheduled bank sync are outside this setup.
