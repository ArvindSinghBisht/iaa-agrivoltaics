#!/usr/bin/env python3
"""Build data/information-layer.json from the Drive Information Layer pack.

Reads tabular extracts under EXTRACT_DIR (default /tmp/iaa-extract) plus the
existing portal sample records, and writes a structured JSON pack that WP1
showcases and WP2 drives.
"""
from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "information-layer.json"
EXTRACT = Path(
    __import__("os").environ.get("IAA_EXTRACT_DIR", "/tmp/iaa-extract")
)
BASE = EXTRACT / "Information Layer" / "INFO LAYER" / "INFO LAYER"
ZIP_NAME = "Information-Layer.zip"


def num(x):
    try:
        if x is None or (isinstance(x, float) and pd.isna(x)):
            return None
        s = str(x).replace(",", "").strip()
        if s == "" or s.lower() == "nan":
            return None
        return float(s)
    except Exception:
        return None


def load_existing():
    if OUT.exists():
        return json.loads(OUT.read_text())
    return {}


def mandis():
    p = BASE / "Market Access & Value Chains" / "APMC mandis" / "india-mandi-directory.csv"
    df = pd.read_csv(p)
    rows = []
    for _, r in df.iterrows():
        rows.append(
            {
                "name": str(r.get("mandi") or "").strip(),
                "city": str(r.get("city") or "").strip() or None,
                "state": str(r.get("state") or "").strip(),
                "established": str(r.get("established") or "").replace(".0", ""),
                "area": str(r.get("area") or "").strip(),
                "source": "india-mandi-directory.csv",
            }
        )
    return [r for r in rows if r["name"] and r["state"]]


def state_solar_potential():
    p = (
        BASE
        / "Solar Resource & RE Infrastructure"
        / "RE clusters"
        / "State-wise Potential of Various Renewable Energy Technologies"
        / "State-potential.csv"
    )
    df = pd.read_csv(p)
    rows = []
    for _, r in df.iterrows():
        state = str(r.get("States/ UTs") or "").strip()
        if not state or state.lower().startswith("total"):
            continue
        rows.append(
            {
                "state": state,
                "solarMw": num(r.get("Solar (MW)")),
                "solarGw": num(r.get("Solar (GW)")),
                "windMw": num(r.get("Wind Power (MW) @ 120m")),
                "totalMw": num(r.get("Total (MW)")),
                "source": "State-potential.csv",
            }
        )
    return rows


def solar_parks():
    p = (
        BASE
        / "Solar Resource & RE Infrastructure"
        / "Solar parks"
        / "RS_Session_267_AU_2851_A_and_B.csv"
    )
    df = pd.read_csv(p)
    rows = []
    for _, r in df.iterrows():
        state = str(r.get("State") or "").strip()
        name = str(r.get("Name of Park") or "").strip()
        if not state or not name:
            continue
        rows.append(
            {
                "state": state,
                "name": name,
                "capacityMw": num(r.get("Capacity Sanctioned")),
                "installedMw": num(r.get("Projects Installed so far")),
                "source": "RS_Session_267_AU_2851_A_and_B.csv",
            }
        )
    return rows


def grid_reliability():
    p = (
        BASE
        / "Solar Resource & RE Infrastructure"
        / "Solar irradiance"
        / "Major_Cities_monthly_July_2026-2027.xlsx"
    )
    if not p.exists():
        return []
    df = pd.read_excel(p)
    # tolerate either already-shaped reliability or irradiance sheet
    cols = {c.lower(): c for c in df.columns}
    rows = []
    if "saifi" in cols or any("saifi" in c.lower() for c in df.columns):
        for _, r in df.iterrows():
            rows.append(
                {
                    "state": str(r.get("State") or r.get("state") or "").strip(),
                    "discom": str(r.get("DISCOM") or r.get("discom") or "").strip(),
                    "city": str(r.get("City") or r.get("city") or "").strip(),
                    "year": str(r.get("Year") or r.get("year") or "2026"),
                    "month": str(r.get("Month") or r.get("month") or "July"),
                    "saifi": num(r.get("SAIFI") or r.get("saifi")),
                    "saidi": str(r.get("SAIDI") or r.get("saidi") or ""),
                    "source": "Major_Cities_monthly reliability",
                }
            )
        return [r for r in rows if r["state"]]
    return []


def ap_substations():
    p = BASE / "Grid & Feeder Readiness" / "Substations" / "Andhrapradesh" / "AP_Substations.xlsx"
    df = pd.read_excel(p)
    rows = []
    for _, r in df.iterrows():
        name = str(r.get("substation_name") or "").strip()
        if not name:
            continue
        rows.append(
            {
                "id": str(r.get("id") or f"AP-{r.get('ss_uid')}"),
                "name": name,
                "state": "Andhra Pradesh",
                "district": None,
                "voltage": None,
                "capacityMva": None,
                "ownership": str(r.get("ownership") or "") or None,
                "type": str(r.get("type") or "") or None,
                "lat": None,
                "lon": None,
                "source": "AP_Substations.xlsx",
            }
        )
    return rows


def uk_substations():
    p = (
        BASE
        / "Grid & Feeder Readiness"
        / "Substations"
        / "Uttarakhand"
        / "uttarakhand substations.xlsx"
    )
    df = pd.read_excel(p, header=None)
    rows = []
    voltage_band = None
    for _, r in df.iterrows():
        a = str(r.iloc[0]).strip() if pd.notna(r.iloc[0]) else ""
        if not a or a.lower() == "nan":
            continue
        if "sub-station" in a.lower() or "sub-stations" in a.lower():
            if "name of the sub" in a.lower():
                continue
            voltage_band = a
            continue
        if a.lower().startswith("name of"):
            continue
        if a.lower().startswith("no. of"):
            continue
        total = num(r.iloc[2]) if len(r) > 2 else None
        ratio = str(r.iloc[3]).strip() if len(r) > 3 and pd.notna(r.iloc[3]) else None
        rows.append(
            {
                "id": "UK-" + re.sub(r"[^A-Za-z0-9]+", "-", a)[:40].strip("-"),
                "name": a,
                "state": "Uttarakhand",
                "district": None,
                "voltage": ratio or voltage_band,
                "capacityMva": total,
                "ownership": None,
                "type": "transmission",
                "lat": None,
                "lon": None,
                "source": "uttarakhand substations.xlsx",
                "band": voltage_band,
            }
        )
    return rows


def portal_substations():
    return [
        {
            "id": "SS-001",
            "name": "Aranya Distribution Substation",
            "state": "Rajasthan",
            "district": "Jodhpur",
            "voltage": "33/11 kV",
            "capacityMva": 10,
            "loadingPct": 58,
            "ownership": None,
            "type": "distribution",
            "lat": 26.34,
            "lon": 73.16,
            "source": "portal-sample",
        },
        {
            "id": "SS-002",
            "name": "Sahyadri Distribution Substation",
            "state": "Maharashtra",
            "district": "Pune",
            "voltage": "33/11 kV",
            "capacityMva": 16,
            "loadingPct": 61,
            "ownership": None,
            "type": "distribution",
            "lat": 18.74,
            "lon": 74.29,
            "source": "portal-sample",
        },
        {
            "id": "SS-003",
            "name": "Solapur Distribution Substation",
            "state": "Maharashtra",
            "district": "Solapur",
            "voltage": "33/11 kV",
            "capacityMva": 12,
            "loadingPct": 55,
            "ownership": None,
            "type": "distribution",
            "lat": 17.67,
            "lon": 75.90,
            "source": "portal-sample",
        },
    ]


def haryana_feeders(limit_agri=800):
    p = (
        BASE
        / "Grid & Feeder Readiness"
        / "Substations"
        / "Haryana"
        / "ListofFeedersbyDepartment.xlsx"
    )
    df = pd.read_excel(p)
    # Prefer agricultural feeders (Category AP)
    agri = df[df["Category"].astype(str).str.strip().str.upper().isin(["AP", "AP "])]
    if agri.empty:
        agri = df
    agri = agri.head(limit_agri)
    rows = []
    for i, r in agri.iterrows():
        name = str(r.get("Feeder Name") or "").strip()
        if not name:
            continue
        code = str(r.get("Feeder Code") or "").strip()
        rows.append(
            {
                "id": f"HR-{code or i}",
                "name": name,
                "state": "Haryana",
                "district": str(r.get("SubDivision") or "").strip() or None,
                "category": str(r.get("Category") or "").strip(),
                "substation": str(r.get("Substation Name") or "").strip() or None,
                "voltage": None,
                "loadMw": None,
                "capacityMw": None,
                "lat": None,
                "lon": None,
                "source": "ListofFeedersbyDepartment.xlsx",
            }
        )
    return rows


def portal_feeders():
    return [
        {
            "id": "AG-FDR-001",
            "name": "Aranya Agricultural Feeder",
            "state": "Rajasthan",
            "district": "Jodhpur",
            "category": "AP",
            "substation": "SS-001",
            "voltage": 11,
            "loadMw": 2.15,
            "capacityMw": 3.2,
            "saidi": 180,
            "saifi": 4,
            "lat": 26.28,
            "lon": 73.08,
            "source": "portal-sample",
        },
        {
            "id": "AG-FDR-002",
            "name": "Maru Agricultural Feeder",
            "state": "Rajasthan",
            "district": "Jodhpur",
            "category": "AP",
            "substation": "SS-001",
            "voltage": 33,
            "loadMw": 3.6,
            "capacityMw": 5,
            "saidi": 220,
            "saifi": 5,
            "lat": 26.51,
            "lon": 73.48,
            "source": "portal-sample",
        },
        {
            "id": "AG-FDR-003",
            "name": "Sahyadri Agricultural Feeder",
            "state": "Maharashtra",
            "district": "Pune",
            "category": "AP",
            "substation": "SS-002",
            "voltage": 11,
            "loadMw": 2.8,
            "capacityMw": 4.2,
            "saidi": 145,
            "saifi": 3,
            "lat": 18.69,
            "lon": 74.19,
            "source": "portal-sample",
        },
        {
            "id": "AG-FDR-004",
            "name": "Solapur Agricultural Feeder",
            "state": "Maharashtra",
            "district": "Solapur",
            "category": "AP",
            "substation": "SS-003",
            "voltage": 11,
            "loadMw": 2.4,
            "capacityMw": 3.5,
            "saidi": 160,
            "saifi": 3.5,
            "lat": 17.68,
            "lon": 75.91,
            "source": "portal-sample",
        },
    ]


def crop_land_use(states=("Rajasthan", "Maharashtra")):
    p = (
        BASE
        / "Cropping & Seasonal Learning"
        / "Directional yield, productivity trends"
        / "Area under crop"
        / "2024 - 25.xls"
    )
    df = pd.read_html(p)[0]
    want = set(states)
    state = None
    rows = []
    for _, r in df.iterrows():
        vals = [str(v).strip() for v in r.tolist()]
        if vals and vals[0].startswith("State:"):
            state = vals[0].split("State:", 1)[-1].strip()
            continue
        if vals and all(v.startswith("State:") for v in vals[:3] if v and v != "nan"):
            state = vals[0].split("State:", 1)[-1].strip()
            continue
        if state not in want:
            continue
        if not vals[0].isdigit():
            continue
        district = vals[1]
        if district.lower().startswith("total"):
            continue
        rows.append(
            {
                "state": state,
                "district": district.title() if district.islower() else district,
                "reportingAreaHa": num(vals[2]),
                "forestsHa": num(vals[3]),
                "netSownHa": num(vals[14]) if len(vals) > 14 else None,
                "croppedAreaHa": num(vals[15]) if len(vals) > 15 else None,
                "areaSownMoreThanOnceHa": num(vals[16]) if len(vals) > 16 else None,
                "year": "2024-25",
                "source": "Area under crop 2024-25 LUS",
            }
        )
    return rows


def land_agri_india():
    p = (
        BASE
        / "Land & Regional Suitability"
        / "Land use or land cover"
        / "agri or net sown area"
        / "Agricultural land (_ of land area).xls"
    )
    df = pd.read_excel(p, engine="xlrd", header=None)
    # row 3 is header years; find India
    years = [str(x) for x in df.iloc[3].tolist()]
    for i in range(4, len(df)):
        if str(df.iloc[i, 0]).strip() == "India":
            # last non-null year value
            vals = list(df.iloc[i].tolist())
            latest = None
            latest_year = None
            for y, v in zip(years, vals):
                n = num(v)
                if n is not None and y.replace(".0", "").isdigit():
                    latest = n
                    latest_year = y.replace(".0", "")
            return {
                "country": "India",
                "indicator": "Agricultural land (% of land area)",
                "latestPct": latest,
                "year": latest_year,
                "source": "World Development Indicators extract in Information Layer",
            }
    return None


def layer1_tracker():
    p = EXTRACT / "Information Layer" / "IAA_Layer1_Data_Tracker.xlsx"
    df = pd.read_excel(p, sheet_name="Tracker")
    rows = []
    for _, r in df.iterrows():
        rows.append(
            {
                "state": str(r.get("State") or "").strip(),
                "discom": str(r.get("DISCOM") or "").strip() or None,
                "dataPoint": str(r.get("Data Point") or "").strip(),
                "status": str(r.get("Status") or "Not Started").strip(),
                "assignedTo": str(r.get("Assigned To") or "").strip() or None,
                "source": "IAA_Layer1_Data_Tracker.xlsx",
            }
        )
    rows = [r for r in rows if r["state"] and r["dataPoint"]]
    by_status = {}
    by_state = {}
    for r in rows:
        by_status[r["status"]] = by_status.get(r["status"], 0) + 1
        by_state[r["state"]] = by_state.get(r["state"], 0) + 1
    return {
        "tasks": rows,
        "summary": {"byStatus": by_status, "byState": by_state, "total": len(rows)},
    }


def parse_agripv_kml():
    p = (
        BASE
        / "Agrivoltaics Site Registry"
        / "Existing Agrivoltaics sites"
        / "AgriPV_Sites_India.kml"
    )
    if not p.exists():
        return []
    tree = ET.parse(p)
    ns = {"k": "http://www.opengis.net/kml/2.2"}
    rows = []
    for i, pm in enumerate(tree.findall(".//k:Placemark", ns), 1):
        name = (pm.findtext("k:name", default="", namespaces=ns) or "").strip()
        coords = pm.findtext(".//k:coordinates", default="", namespaces=ns) or ""
        parts = coords.strip().split(",")
        lon = num(parts[0]) if len(parts) > 0 else None
        lat = num(parts[1]) if len(parts) > 1 else None
        desc = pm.findtext("k:description", default="", namespaces=ns) or ""
        state = None
        for key in ("State", "state"):
            m = re.search(rf"{key}\s*[:=]\s*([^<\n]+)", desc)
            if m:
                state = m.group(1).strip()
                break
        rows.append(
            {
                "id": f"APV-{i:03d}",
                "name": name or f"AgriPV site {i}",
                "state": state or "",
                "city": None,
                "capacityMw": None,
                "lat": lat,
                "lon": lon,
                "source": "AgriPV_Sites_India.kml",
            }
        )
    return rows


def state_policies_from_existing(existing):
    return existing.get("statePolicies") or []


def utility_from_existing(existing):
    return existing.get("utilitySolar") or []


def main():
    if not BASE.exists():
        raise SystemExit(
            f"Extract dir missing: {BASE}. Unzip selected Information Layer files first."
        )
    existing = load_existing()
    print("building…")

    mandi_rows = mandis()
    pot = state_solar_potential()
    parks = solar_parks()
    reli = grid_reliability() or existing.get("gridReliability") or []
    subs = portal_substations() + ap_substations() + uk_substations()
    feeders = portal_feeders() + haryana_feeders()
    crops = crop_land_use()
    land = land_agri_india()
    tracker = layer1_tracker()
    agripv = existing.get("agripvSites") or parse_agripv_kml()

    # Prefer Jodhpur/Pune/Solapur crop rows near the top for WP2
    priority = {"jodhpur", "pune", "solapur"}
    crops_sorted = sorted(
        crops,
        key=lambda r: (0 if r["district"].lower() in priority else 1, r["state"], r["district"]),
    )

    payload = {
        "title": "IAA Information Layer structured extract",
        "sourceZip": ZIP_NAME,
        "sourceDrive": "https://drive.google.com/file/d/1_TNz5FvDH5QF0wl2V-nuqAewZ3W7-dxe/view",
        "generatedNote": "Built by scripts/build-information-layer.py for WP1 showcase and WP2 drivers. Gaps stay empty when coordinates or hosting studies are missing.",
        "agripvSites": agripv,
        "mandis": mandi_rows,
        "stateSolarPotential": pot,
        "solarParks": parks,
        "gridReliability": reli,
        "utilitySolar": utility_from_existing(existing),
        "statePolicies": state_policies_from_existing(existing),
        "substations": subs,
        "feeders": feeders,
        "cropLandUse": crops_sorted,
        "landAgriIndia": land,
        "layer1Tracker": tracker,
        "inputTemplate": existing.get("inputTemplate") or [],
        "coverageStates": sorted(
            {
                *(existing.get("coverageStates") or []),
                "Rajasthan",
                "Maharashtra",
                "Haryana",
                "Andhra Pradesh",
                "Uttarakhand",
            }
        ),
        "counts": {
            "agripvSites": len(agripv),
            "mandis": len(mandi_rows),
            "substations": len(subs),
            "feeders": len(feeders),
            "cropLandUse": len(crops_sorted),
            "solarParks": len(parks),
            "layer1Tasks": tracker["summary"]["total"],
        },
    }
    OUT.write_text(json.dumps(payload, indent=2))
    print("wrote", OUT)
    print(json.dumps(payload["counts"], indent=2))


if __name__ == "__main__":
    main()
