# KB Smart Print — coordinated production release

The public repository contains the complete application and API source, not the authorized private Windows installer. The existing installer version 2.0.1 is fingerprint-checked and embedded only when preparing the private Worker build. Existing publisher approval, branch allowlists, Google Drive credentials, UPI settings, and session secrets remain Cloudflare settings. Do not replace them or change the native release gates.

## Developer verification

Run `npm install`, `npm run lint`, `npm run build`, and `node --import tsx tests/production-features.mjs` with Node 24. The tests use only an in-memory SQLite-compatible D1 adapter and never contact printers or payment services. Vite generates `dist/manifest.json` and `dist/sw.js`. Pages build command: `npm run build`, output: `dist`.

## Deploy the API before the customer website

1. Keep the existing Cloudflare Worker version and deployment ID for rollback. In its Settings, confirm the D1 binding `DB` targets the existing production database, not a new database. Preserve all current environment variables and secrets, including `KB_PC_INSTALLER_APPROVED`, `KB_LIVE_PRINTING`, `KB_LIVE_BRANCH_IDS`, `SESSION_SECRET`, and Google Drive settings.
2. From the release branch, prepare the protected bundle with `node scripts/build-private-worker.mjs` followed by the path to the **already approved** signed installer. Fingerprint mismatch aborts the build. The output is `build/private-worker/index.js` (ignored by Git); no new installer or ZIP is created.
3. Deploy that verified Worker to the existing `kb-smart-print-api` service via the authorized Cloudflare release workflow or `npx wrangler deploy --config wrangler.production.toml --keep-vars` using an authorized Cloudflare CLI session. Confirm the intended account and database binding before deploying. Do not use the legacy generic `wrangler.toml` for this production API. Keep existing secret values. New feature tables are created idempotently in the existing D1 database.
4. Confirm the hourly cron is active and the API is healthy; confirm the approved installer status/fingerprint and existing branch release flags are unchanged. No real customer order, payment or paper print is needed for these checks.
5. In the Cloudflare Pages project, add a production service binding called `KB_PRINT_API`, pointing to `kb-smart-print-api`. It enables the existing first-party 30-day trusted device login and Android share target. Deploy the Pages frontend only once the updated API is available. Merge the release branch into the production branch to trigger the existing GitHub-to-Pages deployment.
6. Confirm Pages serves the new manifest, service worker, and updated public bootstrap. If a production check fails, rollback Pages and the Worker to their matching prior deployment IDs.

## Operational notes

- The customer confirms an order once, receives its unique Order ID and sees the UPI payment instructions. No customer UTR field is required. Admin approval explicitly means actual receipt was checked; it is not a substitute for bank settlement verification. A verified payment webhook, when separately configured, may still release an order automatically. Orders cannot be cancelled after a printer claim. Refunds on paid cancellations are handled through the shop's payment reconciliation before retention deletion.
- QR codes rotate at the beginning of each UTC week (Monday) or calendar month. A printed counter QR must be replaced when it expires. Manual branch selection remains available.
- Promotions use configured Google Drive storage; direct upload formats JPG, PNG, WEBP, GIF, MP4, WEBM, maximum 25 MB. Promo code is optional.
- The first password change creates a private one-time recovery key; keep that key securely offline. If no recovery key was generated, use the existing authorized account recovery process. No email/OTP provider is assumed.
- The hourly scheduled cleanup deletes eligible terminal orders and private customer files at the first successful run after 48 hours. It retries failed Drive deletes. Configuration snapshots no longer retain customer order copies or restore old jobs/passwords. Previously downloaded backups are under the owner's control. Cloud provider database recovery retention is governed separately by the provider.
- Existing Windows print agents and approval gates are unchanged; actual physical printing depends on the authorized PC being active, online, and connected to the assigned printer. Do not label the service fully verified until the cloud release and local readiness have been confirmed.
