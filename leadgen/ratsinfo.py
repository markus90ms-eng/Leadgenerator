"""Gemeinderats-Unterlagen über die offene OParl-Schnittstelle der Ratsinformationssysteme.

Sitzungsvorlagen kündigen Ansiedlungen oft Monate vor der Eröffnung an (Bebauungsplan,
Bauvorhaben, Einzelhandel, Gastronomie, Tankstelle …). Abgerufen werden nur Städte, die
OParl anbieten; gelesen werden nur die neuesten Vorlagen. Für Ströer besonders wichtig:
Vorlagen zu Werbeanlagen (z. B. Bebauungsplan zur Steuerung von Fremdwerbeanlagen).
"""

import json
import re
import urllib.parse
import urllib.request
from datetime import date, timedelta

UA = "Mozilla/5.0 (compatible; Leadgenerator-BW/1.0; +https://markus90ms-eng.github.io/Leadgenerator/)"

# (Kreis, Stadt, OParl-System) – per Testlauf geprüft
CITIES = [
    ("08115", "Herrenberg", "https://herrenberg.gremien.info/oparl/system"),
    ("08421", "Ulm", "https://buergerinfo.ulm.de/oparl/system"),
    ("08311", "Freiburg", "https://ris.freiburg.de/oparl/system"),
    ("08117", "Göppingen", "https://goeppingen.gremien.info/oparl/system"),
]

# Für Ströer direkt relevant: Regeln und Flächen für Außenwerbung
WERBUNG = re.compile(r"werbeanlage|fremdwerbung|außenwerbung|aussenwerbung|plakat|litfa|digitale werbe|werbetr[äa]ger|werbesatzung", re.I)
# Ansiedlung, Bauvorhaben, Handel, Gastronomie – Hinweise auf neue Betriebe
ANSIEDLUNG = re.compile(
    r"bebauungsplan|bauvorhaben|bauantrag|bauvoranfrage|ansiedlung|einzelhandel|fachmarkt|nahversorg|supermarkt|"
    r"discounter|lebensmittelmarkt|gastronomie|restaurant|hotel|tankstelle|drive|kino|fitness|ärztehaus|"
    r"aerztehaus|pflegeheim|nutzungsänderung|vorhabenbezogen|investor|einkaufszentrum|leerstand|gewerbegebiet|"
    r"gewerbeansiedlung|quartier", re.I)
# Kein Hinweis auf Betriebe (Verwaltungsalltag)
SKIP = re.compile(r"haushalt|jahresabschluss|wirtschaftsplan|niederschrift|bekanntgabe|anfrage der|antrag der fraktion|"
                  r"wahl|entsendung|gebühr|friedhof|jagd|sitzungstermine|grundsteuer|reinigung|schneeräum|brücke|"
                  r"schule|schul|sporthalle|feuerwehr|kanal|straßenbau|erdwärme|vergabeverfahren|kindertages|kita", re.I)


def _get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", "replace"))


def _with_page(url, page):
    parts = urllib.parse.urlsplit(url)
    query = dict(urllib.parse.parse_qsl(parts.query))
    query["page"] = str(page)
    return urllib.parse.urlunsplit(parts._replace(query=urllib.parse.urlencode(query)))


def recent_papers(system_url, since, fetch=_get, max_pages=4):
    """Vorlagen ab `since` (ISO-Datum). Manche Systeme liefern die neuesten zuerst, andere die
    ältesten zuerst (dann von hinten lesen)."""
    system = fetch(system_url)
    bodies = fetch(system["body"])
    out = []
    for body in (bodies.get("data") or [])[:1]:
        first = fetch(body["paper"])
        pag = first.get("pagination") or {}
        pages = [first]
        # Mit Seitenzahl (z. B. more!-Systeme): älteste zuerst -> die letzten Seiten lesen
        if (pag.get("totalPages") or 0) > 1:
            last = pag["totalPages"]
            pages = [fetch(_with_page(body["paper"], p)) for p in range(last, max(0, last - max_pages), -1)]
        else:
            nxt = (first.get("links") or {}).get("next")
            while nxt and len(pages) < max_pages and min((p.get("date") or "9") for p in pages[-1].get("data") or [{}]) >= since:
                pages.append(fetch(nxt))
                nxt = (pages[-1].get("links") or {}).get("next")
        for page in pages:
            for p in page.get("data") or []:
                if (p.get("date") or "") >= since and p.get("name") and not p.get("deleted"):
                    out.append(p)
    return out


def harvest(days=120, fetch=_get, log=print, today=None):
    """Relevante Gemeinderats-Vorlagen als Radar-Meldungen."""
    since = ((today or date.today()) - timedelta(days=days)).isoformat()
    items, seen = [], set()
    for ags, city, url in CITIES:
        try:
            papers = recent_papers(url, since, fetch)
        except Exception as e:
            log(f"Gemeinderat {city}: nicht abrufbar ({str(e)[:80]})")
            continue
        n = 0
        for p in papers:
            name = re.sub(r"\s+", " ", p["name"]).strip()
            key = (city, name.lower())
            if key in seen or SKIP.search(name):
                continue
            werbung = bool(WERBUNG.search(name))
            if not werbung and not ANSIEDLUNG.search(name):
                continue
            seen.add(key)
            main = p.get("mainFile") or {}
            link = (main.get("accessUrl") or main.get("downloadUrl")) if isinstance(main, dict) else ""
            items.append({
                "title": f"{city}: {name}",
                "link": link or p.get("web") or p.get("id") or "",
                "source": f"Gemeinderat {city}" + (f" · {p.get('paperType')}" if p.get("paperType") else ""),
                "published": (p.get("date") or "")[:10],
                "topic": "Werbeanlagen (Ströer)" if werbung else "Gemeinderat",
                "kreise": [ags],
                "ort": city,
            })
            n += 1
        log(f"Gemeinderat {city}: {len(papers)} neue Vorlagen, {n} relevant")
    return sorted(items, key=lambda i: i["published"], reverse=True)
