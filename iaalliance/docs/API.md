# Application APIs

Start with APPLICATION_GUIDE.md, then the OpenAPI document served at `/api/v1/openapi`.

Use POST `/auth/login` for built-in password login. Use the returned Bearer accessToken, or the HttpOnly same-origin cookie, on protected calls. Existing OIDC verification remains available with AUTH_MODE=oidc. Public signup is disabled; administrators create accounts.

New business routes use readable entity names and accept camelCase input fields. Existing compatibility routes remain available. Workflow-state changes are explicit actions and cannot be assigned directly through record updates. Unknown fields, invalid references, unsupported filters, invalid parents and unauthorised roles are rejected.

JSON bodies use application/json and are limited to 256 KiB. File uploads are raw bytes with Content-Type and X-File-Name, capped at 5 MiB. Downloads and exports return bytes rather than JSON. Errors include code/message/requestId and X-Request-Id. Unknown routes return 404, wrong methods 405, invalid inputs 400/422, role denial 403 and missing sessions 401.

Run `npm run setup` to initialize the application. You do not need to open or execute database scripts manually.
