"""News-Radar: findet Meldungen zu Neueröffnungen, Gründungen und Start-ups
in den Orten eines Kreises (über den öffentlichen Google-News-RSS-Feed)."""

import email.utils
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

from .regions import get_kreis

USER_AGENT = "Mozilla/5.0 (Leadgenerator-BW)"

TOPICS = {
    "eroeffnung": '("Neueröffnung" OR "neu eröffnet" OR "eröffnet" OR "Eröffnung")',
    "gruendung": '("Gründung" OR "gegründet" OR "Gründer" OR "Gründerin")',
    "startup": '("Startup" OR "Start-up" OR "Jungunternehmen" OR "Finanzierungsrunde")',
    "expansion": '("neuer Standort" OR "Neubau" OR "zieht um" OR "expandiert" OR "Filiale")',
    # Früh erkennen, was kommt: Ankündigungen, Bauanträge, Franchise, neue Mieter
    "ansiedlung": '("eröffnet bald" OR "kommt nach" OR "soll eröffnen" OR "Ansiedlung" OR "Spatenstich" OR "Bauantrag" '
                  'OR "Baugenehmigung" OR "Franchise" OR "Fachmarktzentrum" OR "Drive-in" OR "neuer Mieter")',
    # Wer zieht nach? Leerstand, Geschäftsaufgaben, Nachfolge
    "leerstand": '("Leerstand" OR "Nachmieter" OR "Nachfolger gesucht" OR "Geschäftsaufgabe" OR "schließt" OR "Ladenfläche")',
}
TOPIC_LABELS = {
    "eroeffnung": "Neueröffnung",
    "gruendung": "Gründung",
    "startup": "Start-up",
    "expansion": "Expansion / neuer Standort",
    "ansiedlung": "Kommt bald / Ansiedlung",
    "leerstand": "Leerstand / Nachmieter",
}

# Landesweit: Fachpresse (Gastro, Handel, Franchise) und Ankündigungen mit Bezug zu Baden-Württemberg.
# Die Treffer werden über die Ortsnamen im Titel den Kreisen zugeordnet.
BW_PLACES = ('("Baden-Württemberg" OR Stuttgart OR Karlsruhe OR Freiburg OR Heilbronn OR Ulm OR Reutlingen '
             'OR Esslingen OR Ludwigsburg OR Böblingen OR Sindelfingen OR Pforzheim OR Konstanz OR Tübingen '
             'OR Heidenheim OR Aalen OR Göppingen OR Waiblingen OR Offenburg OR Ravensburg OR Friedrichshafen)')
EXPANSION_QUERIES = {
    "Fachpresse": "(site:tageskarte.io OR site:hogapage.de OR site:lexpress-franchise.com OR site:franchiseportal.de "
                  "OR site:food-service.de OR site:ahgz.de OR site:gastgewerbe-magazin.de OR site:fmcg.de) " + BW_PLACES,
    "Franchise & Expansion": '("Franchisepartner" OR "Franchise-Partner" OR "expandiert nach" OR "erste Filiale" '
                             'OR "eröffnet erste" OR "neue Filialen" OR "Markteintritt") ' + BW_PLACES,
    "Ansiedlung": '("Ansiedlung" OR "siedelt sich an" OR "Spatenstich" OR "Bauantrag" OR "Baugenehmigung") '
                  '("Wirtschaftsförderung" OR "IHK" OR "Gemeinderat" OR "Gewerbegebiet") ' + BW_PLACES,
    "Leerstand & Insolvenz": '("Nachmieter" OR "Leerstand" OR "Insolvenz" OR "Geschäftsaufgabe" OR "Filiale schließt") ' + BW_PLACES,
    "Neue Mieter": '("Fachmarktzentrum" OR "Einkaufszentrum" OR "Gewerbeimmobilie") ("neuer Mieter" OR "Mieter stehen fest" '
                   'OR "zieht ein" OR "eröffnet") ' + BW_PLACES,
}


# Keine Ansiedlung: Politik, Veranstaltungen und Messetermine (die stehen im Messekalender)
EXPANSION_NOISE = re.compile(
    r"\b(afd|cdu|csu|spd|fdp|grünen?|linke|bsw|partei\w*|wahl\w*|bürgermeisterwahl|landtag\w*|bundestag\w*|"
    r"messen?|comic[ -]?con|konzert\w*|festival\w*|kongress\w*|tagung\w*|weihnachtsmarkt\w*|"
    r"demo|demonstration\w*|polizei|unfall|prozess)\b", re.I)


def place_index():
    """Ortsname (klein) -> Kreisschlüssel, aus den wichtigsten Orten je Kreis."""
    from .regions import KREISE
    index = {}
    for ags, k in KREISE.items():
        for ort in k["orte"]:
            index.setdefault(ort.lower(), ags)
    return index


def search_expansion(days=90, fetch=None):
    """Landesweite Expansions- und Ansiedlungsmeldungen, den Kreisen über Ortsnamen zugeordnet."""
    fetch = fetch or _fetch
    places = place_index()

    def run(item):
        label, query = item
        try:
            return parse_feed(fetch(feed_url(query, days)), "ansiedlung", "")  # topic wird unten gesetzt
        except Exception:
            return []

    with ThreadPoolExecutor(max_workers=4) as pool:
        batches = list(pool.map(run, EXPANSION_QUERIES.items()))
    unique = {}
    for (label, _), batch in zip(EXPANSION_QUERIES.items(), batches):
        for it in batch:
            title = it["title"].lower()
            if EXPANSION_NOISE.search(title):
                continue
            it["topic"] = label
            it["kreise"] = sorted({ags for ort, ags in places.items() if re.search(rf"\b{re.escape(ort)}\b", title)})
            it["ort"] = ", ".join(o.title() for o in places if re.search(rf"\b{re.escape(o)}\b", title))[:80]
            unique.setdefault(re.sub(r"\W+", "", title), it)
    return sorted(unique.values(), key=lambda i: i["published"], reverse=True)


def feed_url(query, days):
    q = f"{query} when:{days}d"
    return "https://news.google.com/rss/search?" + urllib.parse.urlencode(
        {"q": q, "hl": "de", "gl": "DE", "ceid": "DE:de"}
    )


def parse_feed(xml_bytes, topic, ort):
    items = []
    root = ET.fromstring(xml_bytes)
    for item in root.iter("item"):
        title = (item.findtext("title") or "").strip()
        source = (item.findtext("source") or "").strip()
        if source and title.endswith(f" - {source}"):
            title = title[: -len(source) - 3]
        pub = item.findtext("pubDate") or ""
        try:
            published = email.utils.parsedate_to_datetime(pub).strftime("%Y-%m-%d")
        except (TypeError, ValueError):
            published = ""
        items.append({
            "title": title,
            "link": (item.findtext("link") or "").strip(),
            "source": source,
            "published": published,
            "topic": TOPIC_LABELS[topic],
            "ort": ort,
        })
    return items


def _fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def search_news(ags, topics=None, days=30, fetch=_fetch):
    kreis = get_kreis(ags)
    topics = topics or list(TOPICS)
    jobs = [(topic, ort) for topic in topics for ort in kreis["orte"]]

    def run(job):
        topic, ort = job
        try:
            return parse_feed(fetch(feed_url(f'{TOPICS[topic]} "{ort}"', days)), topic, ort)
        except Exception:
            return []

    with ThreadPoolExecutor(max_workers=6) as pool:
        results = [item for batch in pool.map(run, jobs) for item in batch]

    # Dubletten (gleicher Titel aus mehreren Abfragen) entfernen
    unique = {}
    for item in results:
        key = re.sub(r"\W+", "", item["title"].lower())
        unique.setdefault(key, item)
    return sorted(unique.values(), key=lambda i: i["published"], reverse=True)
