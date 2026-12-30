# Cash account access boundaries

## Current checks

[Security tests](../scripts/security-checks.cjs) exercise user isolation, administrator checks, restricted telemetry and secret scanning. Keep them enabled. “Shared” is an account label inside a personal plan. It grants no other user access.

The [Azure deployment workflow](../.github/workflows/deploy-static-web-app.yml) can publish previews when a pull request targeting `main` opens, reopens or receives updates. Pushing to `main` triggers production deployment. Use isolated synthetic checks for development.

## Sandbox signing plan

The managed Functions API on Azure Static Web Apps cannot use the site's managed identity for arbitrary Key Vault operations. Treat network access and identity as two separate requirements. Use the restricted network by default. A temporary sandbox exception requires explicit authorisation. Record the original rules privately, keep Microsoft Entra authentication and Azure RBAC enforced, and restore and verify the original rules when testing ends. Public network access alone grants no permission to sign.

1. From a trusted operator environment, verify the tenant, subscription, vault and key with Azure CLI. Check the effective network settings before and after the test. Use the fixed [Enable Banking application metadata endpoint](https://enablebanking.com/docs/api/reference/) only. A successful response must match the intended key ID, active sandbox registration, AIS service and registered callback. It does not prove callback delivery or account access.
2. For an unattended sandbox test, use a dedicated single-tenant Microsoft Entra application and a short-lived client secret. Scope the sole Key Vault data action `Microsoft.KeyVault/vaults/keys/sign/action` to the intended key. Pin the version in the client. Never grant the API permission to manage keys or read secrets. Distinguish the Entra client ID from the Enable Banking application ID.
3. In an isolated server process, pass `CF_EB_TENANT_ID`, `CF_EB_CLIENT_ID` and `CF_EB_CLIENT_SECRET` directly to `ClientSecretCredential`. Do not use global Azure credential variables. Other code uses `DefaultAzureCredential`. Keep credentials out of Git, build and frontend settings, developer agents and PR previews. Rotate before expiry and revoke on retirement.
4. Verify that runtime settings stay isolated from staging before adding any credential. A sandbox network exception is limited to the agreed test. Before unattended operation, restore restricted access, verify a narrow outbound path and repeat the check from the intended backend. A separate worker with a managed identity and dedicated subnet remains a fallback requiring an infrastructure decision.

Keep private identifiers and deployment details outside this public repository. The development preview and tests stay offline. See [Static Web Apps identity limitations](https://learn.microsoft.com/en-us/azure/static-web-apps/faq), [application settings](https://learn.microsoft.com/en-us/azure/static-web-apps/application-settings) and [Key Vault network controls](https://learn.microsoft.com/en-us/azure/key-vault/general/network-security).

## Requirements for a future Enable Banking sandbox connection

These are acceptance criteria for the integration. A registered callback alone does not establish a bank connection.

- Use fabricated Personal and Shared accounts. Run routine tests offline with fixtures. Keep production credentials and real statements outside the development environment.
- Restrict the backend to provider discovery, application metadata, account consent and session management, balances and transactions. Reject payment requests even when the sandbox offers them. Do not expose a generic provider proxy.
- Keep any sandbox signing key in a backend secret store. Never include it in client code, repository files, agent prompts or screenshots. Exclude bank identifiers, consent codes, session values, transaction labels, balances and raw responses from logs and telemetry.
- Bind each consent attempt to the initiating authenticated user and a single-use, expiring state value. Check the exact callback, environment, user and authorised accounts before accepting data. Reject mismatches and replay.
- Treat provider descriptions as untrusted text. On expired consent, incomplete pagination or an ambiguous account mapping, retain the last verified snapshot, flag it as stale and avoid presenting the sync as successful.

Test a cross-user read, a reused callback, a forbidden payment, an expired session and an interrupted import with fakes. Verify that no unauthorised request reaches the provider and no failed sync replaces verified cash data.
