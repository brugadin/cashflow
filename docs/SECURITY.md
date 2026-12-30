# Cash account access boundaries

## Current checks

[Security tests](../scripts/security-checks.cjs) exercise user isolation, administrator checks, restricted telemetry and secret scanning. Keep them enabled. “Shared” is an account label inside a personal plan. It grants no other user access.

The [Azure deployment workflow](../.github/workflows/deploy-static-web-app.yml) can publish previews when a pull request targeting `main` opens, reopens or receives updates. Pushing to `main` triggers production deployment. Use isolated synthetic checks for development.

## Requirements for a future Enable Banking sandbox connection

These are acceptance criteria for the integration. A registered callback alone does not establish a bank connection.

- Use fabricated Personal and Shared accounts. Run routine tests offline with fixtures. Keep production credentials and real statements outside the development environment.
- Restrict the backend to provider discovery, application metadata, account consent and session management, balances and transactions. Reject payment requests even when the sandbox offers them. Do not expose a generic provider proxy.
- Keep any sandbox signing key in a backend secret store. Never include it in client code, repository files, agent prompts or screenshots. Exclude bank identifiers, consent codes, session values, transaction labels, balances and raw responses from logs and telemetry.
- Bind each consent attempt to the initiating authenticated user and a single-use, expiring state value. Check the exact callback, environment, user and authorised accounts before accepting data. Reject mismatches and replay.
- Treat provider descriptions as untrusted text. On expired consent, incomplete pagination or an ambiguous account mapping, retain the last verified snapshot, flag it as stale and avoid presenting the sync as successful.

Test a cross-user read, a reused callback, a forbidden payment, an expired session and an interrupted import with fakes. Verify that no unauthorised request reaches the provider and no failed sync replaces verified cash data.
