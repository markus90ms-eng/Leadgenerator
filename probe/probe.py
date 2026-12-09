"""Testlauf 2 (nur Lesen): Aufbau der OParl-Schnittstellen (Gemeinderats-Unterlagen) der Städte,
die eine haben. Gibt Struktur und Beispiel-Titel der neuesten Vorlagen aus."""
import json, urllib.parse, urllib.request

UA = "Mozilla/5.0 (compatible; Leadgenerator-BW/1.0; +https://markus90ms-eng.github.io/Leadgenerator/)"
SYSTEMS = ["https://goeppingen.gremien.info/oparl/system", "https://herrenberg.gremien.info/oparl/system",
           "https://buergerinfo.ulm.de/oparl/system", "https://ris.freiburg.de/oparl/system"]


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


for sysurl in SYSTEMS:
    try:
        system = get(sysurl)
        print(f"SYS {sysurl}: version={system.get('oparlVersion')} keys={sorted(system)[:12]}", flush=True)
        bodies = get(system["body"])
        blist = bodies.get("data", bodies if isinstance(bodies, list) else [])
        for body in blist[:2]:
            print(f"  BODY {body.get('name')} paper={body.get('paper')} keys={sorted(body)[:15]}", flush=True)
            url = body["paper"] + ("&" if "?" in body["paper"] else "?") + "modified_since=" + urllib.parse.quote("2026-11-01T00:00:00+01:00")
            papers = get(url)
            data = papers.get("data", [])
            print(f"  PAPERS modified_since -> {len(data)} auf Seite 1, links={list((papers.get('links') or {}).keys())}, pagination={papers.get('pagination')}", flush=True)
            for p in data[:12]:
                print(f"    - {p.get('date')} | {p.get('paperType')} | {p.get('name')[:140]} | web={p.get('web')}", flush=True)
            if data:
                print(f"    KEYS {sorted(data[0])}", flush=True)
    except Exception as e:
        print(f"SYS {sysurl}: FEHLER {e}", flush=True)
