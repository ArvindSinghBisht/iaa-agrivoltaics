# IAA Agrivoltaics Portal

One development file, one link.

**File:** [`public/index.html`](./public/index.html)  
**Local:** [IAA Agrivoltaics Portal](http://127.0.0.1:43123/) — run with `ADMIN_PASSWORD` set so admin sign-in works  

**Raw Information Layer (Drive):** [Information Layer pack](https://drive.google.com/file/d/1_TNz5FvDH5QF0wl2V-nuqAewZ3W7-dxe/view)

## Project path (WP1 → WP2 → WP3)

### WP1 — Information Explorer
Showcase **all raw Information Layer data** in the portal: crops / seasonal learning, feeders, substations, projects / AgriPV sites, livestock & productive use, market access (mandis, cold chain, dairies, FPOs), solar resource, land suitability, and policy/schemes. WP1 is the place to browse, map and catalogue what exists in the Drive pack.

Index of the current pack: [`data/information-layer-index.json`](./data/information-layer-index.json)  
Structured extract used by planning: [`data/information-layer.json`](./data/information-layer.json)

Rebuild structured extract from an unzipped pack:

```bash
python3 scripts/build-information-layer.py
```

Current extract includes mandis, feeders (portal + Haryana AP), substations (portal + AP + Uttarakhand), 2024-25 crop LUS for RJ/MH, solar parks, and Layer 1 tracker status.

### WP2 — Farm planning
Drive useful information **from that raw data**, with Indian agriculture knowledge in mind: how farmers grow crops, how produce moves to end consumers, and how a solar plant on the same field changes light and yield (**shading**).

Farmers and facilitators should get:
- field / cost / suitability readings
- suitable crops for better outcomes
- nearest **mandi**, **cold store**, **feeder** and **substation**
- shade & light impact when solar is added
- a downloadable **report** built from the raw pack (not guesswork)

Route: `#plan`

### WP3 — Monitoring & administration
Support **project users**, **IAA reviewers**, **authorised management** and **system administrators**.

- Project users maintain a site profile and submit quarterly / seasonal updates  
- Each submission is tracked as **draft → submitted → returned → approved / published**, with timestamps, reviewer details and correction history  
- Indicator catalogue covers energy & CUF, agricultural production, income & livelihoods, land-use efficiency, nature-positive practices, convergence and inclusion (partner definitions + baseline availability)  
- Only **approved** records feed management analytics  

Route: `#monitor`



## Share / clone

This project is ready to publish as a normal Git repo (`main` is up to date).

After you create the repository from the Cursor **Create repo** control, others can:

```bash
git clone <your-repo-url>
cd <repo>
npm run dev
```

Then open [http://127.0.0.1:43123/](http://127.0.0.1:43123/).

**Included for sharing**
- `index.html` — WP1 explorer + WP2 farm planning + WP3 monitoring SPA
- `data/information-layer.json` — structured extract WP2 drives from
- `data/information-layer-index.json` — Drive pack domain index
- `scripts/build-information-layer.py` — rebuild extract from an unzipped Information Layer pack
- Requirements PDFs/DOCX under `uploads/` (the large raw Drive zip stays out of git)

**Not committed (on purpose)**
- `.env` / database secrets
- `uploads/raw-wp2/` full Drive zip (too large — keep on Drive and link from README)

## Run

```bash
npm run dev
```

Serves root `index.html` on port **43123**.

## Cloud database

Neon Postgres connection lives in **`.env`** (`DATABASE_URL`, gitignored).

```bash
bash scripts/check-database.sh
```

## Design note

Local UI polish follows [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky (CC BY 4.0). Applied in the repo only; live hosts are unchanged until you ask to publish.
