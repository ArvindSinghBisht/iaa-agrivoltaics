#!/usr/bin/env python3
"""Apply scripts/wp2-info-layer-block.js into index.html (WP2 Information Layer inputs)."""
from pathlib import Path
root = Path(__file__).resolve().parents[1]
html_path = root / 'index.html'
block = (root / 'scripts' / 'wp2-info-layer-block.js').read_text()
html = html_path.read_text()
start = html.find('const PLAN_UTILITY_SOLAR=[')
end = html.find('/* ── WP3 Monitoring Tool (in-SPA route) ───────────────────────────── */', start)
if start < 0 or end < 0:
    raise SystemExit('markers missing')
html = html[:start] + block + '\n\n' + html[end:]
html_path.write_text(html)
print('applied', len(block), 'chars')
