# Current release 0.5

The public WP1 frontend is now integrated with the uploaded source-data APIs. See WP1_FULLSTACK.md for current frontend behavior and coverage. The older backend module summary below remains applicable to its protected modules.

# Application delivery — version 0.4

This package is runnable application source, not a substitute consisting of database scripts. Setup manages database initialization internally through `npm run setup`.

## Working application functions

- Built-in local password accounts and secure server-side sessions. Login, profile, logout, rotation, session listing/revocation, password changes and administrator resets.
- User creation, account activation/deactivation, organisation-scoped roles and project memberships, audit events and session invalidation after sensitive changes.
- Named business endpoints for master data, source/dataset versions, infrastructure, geography, agriculture, knowledge, methods and monitoring definitions. Strict typed validation and existing publication permissions remain enforced.
- Project creation, revisions, typed profile-section records and independent review/publication.
- Monitoring obligations, typed/repeating answers and fact records, validation, sealed submission, review, correction, supersession and approved restricted dashboards.
- Planning assessments/scenarios/runs with capabilities, version pinning, idempotency and explainable calculation outputs.
- File upload/review/download, CSV/XLSX/JSON imports with provenance, quarantined errors and data-release workflows.
- Browser administration console and authenticated API workspace at `/backend/`, OpenAPI and client helpers. The information portal is retained at `/portal/index.html`.

## Setup and operations

No manual SQL execution is required to install or operate the application. The setup command uses the existing direct database connection, applies internal database updates and creates the first administrator. An internal migration source directory remains part of the implementation so installation is reproducible; it is not the backend entry point or the user workflow.

The new local account/session migration is additive. Existing migration files are not rewritten. OIDC remains optional for organisations with an existing provider. Configure AUTH_MODE explicitly in deployment.

## Verification and limits

Consult VERIFICATION.json for final test/build/runtime results. Tests exercise actual SQL in disposable embedded PostgreSQL/PostGIS; production uses native PostgreSQL/Neon. Your live Neon database is not modified during packaging. Real hosting load, native database infrastructure and source-data acceptance remain deployment checks.

Scientific methods and source data must still be reviewed by IAA/partners. The geometric shading engine does not invent weather-based ground temperature or grant grid hosting permission. File review is manual after off-system scanning; no external antivirus/email account is silently provisioned.

The administration console operates the backend APIs. It is not a claim that every control of the older static WP1/WP2/WP3 prototype has been rewritten into a full production frontend.
