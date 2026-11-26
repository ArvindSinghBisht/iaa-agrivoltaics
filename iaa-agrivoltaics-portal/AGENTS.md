# IAA Agrivoltaics Portal — Cloud Agent notes

## Stack

- SPA in `public/index.html`, served by Next.js with admin API routes
- Dev server: `ADMIN_PASSWORD=… npm run dev` → `http://127.0.0.1:43123/`
- Admin username defaults to `admin` (`ADMIN_USERNAME` optional)
- **Shared cloud Postgres:** Neon (connection in `.env` as `DATABASE_URL`)

## Cloud database

`.env` holds `DATABASE_URL` (gitignored). Verify:

```bash
bash scripts/check-database.sh          # effective mode (expect CLOUD)
bash scripts/check-database.sh --all    # also runs LOCAL + UNSET checks
```

| Mode | Meaning |
|---|---|
| `CLOUD (remote host)` | Shared hosted Postgres |
| `LOCAL (loopback)` | Only on that VM |
| `UNSET` | `DATABASE_URL` is NOT set |

Neon DB is **claimed**. Manage it in the Neon console; keep `DATABASE_URL` updated if credentials rotate.

For every Cloud Agent to inherit it without `.env`, add the same URI as Cursor environment secret `DATABASE_URL`.

## Scripts

- `scripts/cloud-agent-install.sh`
- `scripts/cloud-agent-start.sh` — prefers `DATABASE_URL`, else local fallback
- `scripts/check-database.sh`

## Commands

```bash
npm run dev
```
