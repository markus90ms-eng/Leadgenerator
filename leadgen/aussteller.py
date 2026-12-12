"""Ausstellerlisten aus offiziellen Online-Ausstellerverzeichnissen.

Messe Stuttgart (CMT u. a.) betreibt ihr Verzeichnis mit Event-Cloud. Das
Verzeichnis lädt eine öffentliche Datei mit allen Ausstellern (Name, Anschrift,
Telefon, E-Mail, Website, Stand). Pro Messe und Nacht sind das zwei Abrufe:
Aussteller und Hallen/Stände. Die robots.txt des Datei-Servers gibt es nicht
(Antwort 403), das Verzeichnis auf messe-stuttgart.de ist laut robots.txt frei.
"""
import gzip
import json
import urllib.request

from . import webcheck

STATIC = "https://static.event-cloud.com"

# Schlüssel = Dateiname der Ausstellerliste auf der Seite (aussteller/<key>.json)
MESSEN = {
    "cmt-2027": {"topic": "2027_cmt", "source": "Ausstellerverzeichnis der Messe Stuttgart (CMT 2027)"},
}

# Bundesland über die PLZ (grob, reicht für "aus BW?")
_BW_PLZ = ("68", "69", "70", "71", "72", "73", "74", "75", "76", "77", "78", "79", "88", "89", "97")


def _get_json(url, timeout=60):
    req = urllib.request.Request(url, headers={"User-Agent": webcheck.USER_AGENT, "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read(80_000_000)
    return json.loads(gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw)


def _clean(value):
    return " ".join(str(value or "").split())


def _url(value):
    v = _clean(value)
    if not v or " " in v or "." not in v:
        return ""
    return v if v.lower().startswith(("http://", "https://")) else "https://" + v


def is_bw(row):
    """Firmensitz in Baden-Württemberg (PLZ-Bereich, nur Deutschland)."""
    return row.get("country", "Deutschland") == "Deutschland" and row.get("plz", "").startswith(_BW_PLZ)


def rows_from_eventcloud(orgas, halls):
    """Event-Cloud-Daten -> Zeilen der Ausstellerliste."""
    stands = {}
    for hall in halls or []:
        for s in hall.get("s") or []:
            stands[s.get("id")] = s.get("ln") or f"{hall.get('n', '')} | {s.get('n', '')}"
    rows = []
    for o in orgas or []:
        name = _clean(o.get("n"))
        if not name:
            continue
        street, plz, city, country = _clean(o.get("a")), _clean(o.get("pc")), _clean(o.get("c")), _clean(o.get("co"))
        place = " ".join(x for x in (plz, city) if x)
        row = {"id": str(o.get("id") or ""), "name": name,
               "location": ", ".join(x for x in (place, country) if x),
               "address": ", ".join(x for x in (street, place) if x) if street and place else "",
               "plz": plz, "country": country or "Deutschland"}
        stand = " · ".join(x for x in dict.fromkeys(stands.get(s.get("r"), "") for s in o.get("s") or []) if x)
        extra = {"stand": stand, "website": _url(o.get("w")), "phone": _clean(o.get("ph")),
                 "email": _clean(o.get("m")), "about": _clean(o.get("dt"))[:160], "linkedin": _url(o.get("sl"))}
        row.update({k: v for k, v in extra.items() if v})
        rows.append(row)
    rows.sort(key=lambda r: r["name"].casefold())
    return rows


def fetch(key, log=print):
    """Ausstellerliste einer Messe holen; None, wenn nicht erreichbar."""
    conf = MESSEN[key]
    try:
        orgas = _get_json(f"{STATIC}/{conf['topic']}/de/organizations_V5.json").get("orgas") or []
        try:
            halls = _get_json(f"{STATIC}/{conf['topic']}/de/hallsAndStands.json").get("halls") or []
        except Exception:
            halls = []
    except Exception as exc:
        log(f"Aussteller {key}: nicht erreichbar ({exc})")
        return None
    rows = rows_from_eventcloud(orgas, halls)
    log(f"Aussteller {key}: {len(rows)} Einträge, {sum(1 for r in rows if r.get('website'))} mit Website, "
        f"{sum(1 for r in rows if is_bw(r))} aus BW")
    return rows


def add_contacts(rows, cache):
    """Ansprechpartner laut Impressum aus dem Website-Check ergänzen."""
    for row in rows:
        sig = cache.get(webcheck.domain_of(row.get("website", ""))) or {}
        gf = (sig.get("imp") or {}).get("gf")
        if gf:
            row["gf"] = gf
    return rows


def payload(key, rows, today):
    return {"updated": today, "note": f"{MESSEN[key]['source']}, Stand {today}. Kontaktdaten laut Verzeichnis, "
                                      "Ansprechpartner laut Impressum der Website.", "rows": rows}
