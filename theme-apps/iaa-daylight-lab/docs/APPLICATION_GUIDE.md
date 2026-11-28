# Application API guide

Base path `/api/v1`. All examples use existing UUIDs returned by your application. The backend source includes controllers, services, repositories and validation; users do not need to write or run SQL to operate it.

## Sign in and administer users

POST `/auth/login`:
```json
{"email":"admin@example.org","password":"YourOwnStrongPassword"}
```

The response returns `data.accessToken`, `data.expiresAt` and `data.user`, and sets an HttpOnly SameSite cookie. Use `Authorization: Bearer <accessToken>` for API clients. The browser console uses the authenticated session. Tokens are random capabilities stored as hashes server-side; password hashes are salted scrypt. Logout/revocation takes effect immediately.

| Operation | Endpoint |
| --- | --- |
| Profile | GET /auth/profile |
| Sign out | POST /auth/logout |
| Rotate session token | POST /auth/refresh |
| List active own sessions | GET /auth/sessions |
| Revoke own session | DELETE /auth/sessions/:id |
| Change password | PUT /auth/password with currentPassword/newPassword |
| List/create users | GET/POST /users |
| View/update user | GET/PATCH /users/:id |
| Assign roles | PUT /users/:id/roles |
| Admin reset password | PUT /users/:id/password with newPassword |

Create a user, as administrator:
```json
{"email":"reviewer@example.org","displayName":"Project reviewer","password":"AnotherStrongPassword","role":"reviewer","organisationId":"<organisation-uuid>"}
```

Allowed roles: system_admin, reviewer, data_steward, project_user, management. Organisation is required except for system_admin. Accounts are administrator-created; public self-signup is not enabled. User updates accept displayName/isActive. Role assignment accepts `{roles:[{role,organisationId}]}`. Role/password changes revoke sessions. An administrator cannot disable their own account or remove their own final administrator role.

Built-in accounts are the default unless AUTH_MODE=oidc or a complete existing non-placeholder OIDC configuration selects external identity mode. Set AUTH_MODE explicitly in deployment. In external mode, password endpoints return EXTERNAL_IDENTITY and the existing JWT subject/role checks remain active.

Cookie-authenticated mutations need a valid Origin header; browser requests supply it. Non-browser clients can use the returned Bearer token. Cross-origin applications require an exact CORS_ALLOWED_ORIGINS entry. Do not store database credentials in frontend code.

## Master data and datasets

Business APIs use readable names:

- `/admin/reference/organisations`, `/units`, `/models`, `/crops`, `/seasons`, `/practices`, `/locales`, `/translations`, `/areas`.
- `/admin/data/sources`, `/datasets`, `/versions`, `/coverage`, `/collection-tasks`.
- `/admin/infrastructure/facilities`, `/facility-records`, `/substations`, `/substation-records`, `/feeders`, `/feeder-records`, `/feeder-loads`, `/solar-installations`, `/solar-records`.
- `/admin/geography/boundaries`, `/layers`, `/features`, `/land-parcels`, `/agro-zones`.
- `/admin/agriculture/land-statistics`, `/crop-production`, `/environment`, `/crop-suitability`, `/irrigation`.
- `/admin/knowledge/resources`, `/resource-versions`, `/resource-areas`, `/policies`, `/policy-versions`, `/policy-areas`.
- `/admin/planning/methods`, `/method-versions`, `/criteria`.
- `/admin/monitoring/periods`, `/indicators`, `/indicator-versions`, `/forms`, `/form-fields`, `/beneficiaries`.

Each supports GET list, POST create, GET /:id and PATCH /:id. These are authenticated administrator operations. They accept camelCase or canonical snake_case fields, but duplicate representations of the same field are rejected. Approval/status/release fields are controlled by workflow APIs. Reference/history records are retired rather than deleted.

Lists accept limit/offset/q and declared UUID reference filters such as sourceId or datasetVersionId. Other filters are refused rather than silently applied incorrectly.

Create an organisation:
```json
{"code":"PARTNER-01","name":"IAA partner","organisationType":"research"}
```

Create a source, then dataset:
```json
{"name":"Partner data release","sourceUri":"https://example.org/source","licence":"Partner permission reference"}
```
```json
{"sourceId":"<source-uuid>","code":"WEATHER-01","title":"District observations","domainNo":1}
```

GET/POST `/admin/data/datasets/:id/versions` lists/creates a version under that dataset. Create with `{versionLabel:"1",coverageNotes:"...",limitations:"..."}`. Supplied version rows remain draft/private until reviewed. Dedicated POST actions on `/admin/data/versions/:id/submit`, `/approve`, `/reject`, `/publish`, `/retire` accept reason. Publication also requires publicAllowed/planningAllowed/exportAllowed booleans. Independent review and unresolved import issues are enforced.

File upload/import endpoints remain `/files`, `/files/:id/review`, `/admin/imports`, `/admin/imports/:id/rows`, `/admin/issues/:id/resolve`. Use the existing detailed JSON examples in WORKFLOWS.md. No direct database operations are required.

## Projects

GET/POST `/projects`; GET `/projects/:id`. Creating a project:
```json
{"code":"IAA-001","organisationId":"<organisation-uuid>","profile":{"name":"Site A","areaId":"<district-uuid>","status":"planned","effectiveFrom":"2026-11-01","capacityDcMwp":2,"siteAreaHa":4}}
```

GET/PATCH `/project-versions/:id`. Version sections use `/project-versions/:id/:section` for GET/POST and `/:recordId` for PATCH/DELETE. Sections are partners, land-uses, designs, grid-connections, crops, notes, documents. The URL defines the parent; the server prevents accessing or deleting a record belonging to another parent.

Create a design under a version:
```json
{"arrayCode":"A","moduleTechnology":"mono-Si","moduleCount":100,"modulePowerWp":550,"clearanceM":3,"rowPitchM":6,"tiltDegrees":20,"azimuthDegrees":180}
```

POST `/project-versions/:id/submit`, `/approve`, `/return`, `/reject`, `/publish`, `/revoke` with a reason. Publication additionally needs an explicit public-field whitelist. Existing revision creation is `/internal/profiles/:id/revise`; it clones an editable draft and preserves historical baselines.

Project-linked obligations, matched baselines and beneficiary links use `/project-records/:id/obligations`, `/baselines`, `/beneficiaries` (same scoped GET/POST/PATCH/DELETE shape). Administrative writes retain their original role requirements.

## Monitoring returns

GET `/returns?projectId=:id` lists latest revisions for that project. POST `/returns` with obligationId/projectVersionId creates a draft. GET `/returns/:id` returns metadata and configurable answers; PUT `/:id/values` saves a typed indicator response.

Fact sections at `/returns/:id/:section`: energy, harvest, participation, inclusion, income, land, practices, schemes, progress, evidence. GET/POST section; PATCH/DELETE section/:recordId. Parent scoping, draft-only editing, types/ranges, baselines and evidence permissions are enforced.

Create an energy record:
```json
{"segmentCode":"A","startAt":"2026-01-01T00:00:00Z","endAt":"2026-01-02T00:00:00Z","generationMwh":12,"capacityDcMwp":1,"referenceHours":24,"meterReference":"Meter A"}
```

POST `/returns/:id/validate`; POST `/submit`, `/approve`, `/return`, `/reject` with `{}` or reason where required; POST `/correct` with reason; POST `/release` with action/reason. GET `/history`. Existing dashboards remain `/wp3/projects/:id/dashboard` and include only approved restricted releases. Correction approval supersedes the earlier approved revision atomically.

## Planning and public information

Existing WP1/WP2 APIs remain application services, not SQL endpoints. Use `/wp1/search`, `/features`, `/nearby`, `/layers`, `/districts`, `/datasets`, `/projects`, `/resources`, `/policies`, `/compare` and permitted exports.

WP2: create `/wp2/assessments`, store scenarios and create runs under its ID. Anonymous assessment follow-ups require X-Planning-Token from creation. The API workspace can select these endpoints; send that planning capability header from your frontend or Postman when operating anonymous assessments. Saved inputs/methods/dataset versions and gaps are retained. Configurable engines need reviewed data and approved methods; unsupported or incomplete analyses are explicitly withheld.

OpenAPI at `/api/v1/openapi` lists the application routes. `src/lib/client.ts` includes login, profile, logout, refresh, request and upload helpers. Database updates run through `npm run setup` as an internal application installation step.
