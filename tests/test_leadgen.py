import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from leadgen import news, overpass, overture, ratsinfo, service, stroeer, webcheck  # noqa: E402
from leadgen.categories import CATEGORIES, GROUPS, classify, classify_overture  # noqa: E402
from leadgen.db import Store  # noqa: E402
from leadgen.regions import KREISE  # noqa: E402

RECENT = overpass.iso_months_ago(1)

OVERPASS_RESPONSE = {
    "elements": [
        {"type": "node", "id": 1, "lat": 48.68, "lon": 9.01, "version": 4, "timestamp": "2020-01-01T00:00:00Z",
         "tags": {"name": "Autohaus Müller", "shop": "car", "phone": "+49 7031 12345",
                  "website": "autohaus-mueller.de", "addr:street": "Hauptstr.", "addr:housenumber": "5",
                  "addr:postcode": "71034", "addr:city": "Böblingen"}},
        {"type": "way", "id": 2, "center": {"lat": 48.7, "lon": 9.0}, "version": 1, "timestamp": RECENT,
         "tags": {"name": "Pasta Nova", "amenity": "restaurant"}},
        {"type": "node", "id": 3, "lat": 48.7, "lon": 9.0, "version": 3, "timestamp": RECENT,
         "tags": {"name": "FitBox", "leisure": "fitness_centre", "start_date": RECENT[:7]}},
        {"type": "node", "id": 4, "lat": 48.7, "lon": 9.0, "version": 9, "timestamp": RECENT,
         "tags": {"name": "McDonald's", "amenity": "fast_food", "brand": "McDonald's"}},
        {"type": "node", "id": 5, "lat": 48.7, "lon": 9.0, "tags": {"amenity": "restaurant"}},  # ohne Name
    ]
}

STROEER_ROWS = [
    {"uid": "8115003:368:223774:GF", "sdaw": "368000022377402", "StoID": "7123", "Paechter": "0368",
     "StoNr": "223774", "Ortname": "B\u00f6blingen", "PLZ": "71034", "Anschlagart": "Gro\u00dffl\u00e4chen alle",
     "Standort": "TALSTR  10 PH LI/SINDELFINGER ALLEE", "Typ": "GF", "Netz": "0",
     "UTMBA": "48.6890684872", "UTMLA": "9.0077559091", "PreisFormatted": "47,85 \u20ac",
     "FotoName": "https://karte.stroeer.de/fileadmin/photos/08115003/135/00223774.jpg"},
    {"uid": "x", "sdaw": "252999", "Typ": "PVC", "UTMBA": "49.4", "UTMLA": "9.4", "Netz": "0"},  # außerhalb
    {"uid": "y", "sdaw": "135000009467301", "Paechter": "0135", "Typ": "GF",  # Fremdfläche
     "UTMBA": "48.6844566287", "UTMLA": "8.9943058044", "Netz": "0"},
]


def ov_row(oid, name, primary, hierarchy, lat, lon, conf=0.9, phones=None, websites=None, status=None, postcode="71034"):
    return {"id": oid, "names": {"primary": name}, "confidence": conf, "phones": phones, "websites": websites,
            "emails": None, "brand": None, "operating_status": status,
            "addresses": [{"freeform": "Teststr. 1", "postcode": postcode, "locality": "Böblingen", "country": "DE"}],
            "taxonomy": {"primary": primary, "hierarchy": hierarchy}, "bbox": {"xmin": lon, "ymin": lat}}


OVERTURE_ROWS = [
    # Dublette zu "Autohaus Müller" aus OSM (gleiche Telefonnummer, wenige Meter daneben)
    ov_row("aaaaaaaa-0000-0000-0000-000000000001", "Autohaus Müller GmbH", "auto_dealer",
           ["shopping", "vehicle_dealer", "auto_dealer"], 48.6801, 9.0102, phones=["+497031 12345"],
           websites=["https://www.autohaus-mueller.de/"]),
    ov_row("bbbbbbbb-0000-0000-0000-000000000002", "Bickel GmbH Bäder", "hvac_service",
           ["services_and_business", "home_service", "hvac_service"], 48.69, 9.02, phones=["04971 31570001"],
           websites=["https://bickelgmbh.de/"]),
    ov_row("abababab-0000-0000-0000-000000000009", "Bickel Kundendienst", "plumbing",
           ["services_and_business", "home_service", "plumbing"], 48.75, 9.05, phones=["07131 570001"],
           websites=["http://www.bickelgmbh.de/service"]),
    ov_row("acacacac-0000-0000-0000-000000000010", "Kinderhaus Spatzennest", "elementary_school",
           ["education", "school", "elementary_school"], 48.72, 9.04, websites=["https://element-i.de/"]),
    ov_row("cccccccc-0000-0000-0000-000000000003", "Maler Klein", "painting",
           ["services_and_business", "home_service", "painting"], 48.71, 9.03, conf=0.5, phones=["070311111"]),
    ov_row("dddddddd-0000-0000-0000-000000000004", "Alter Laden", "clothing_store",
           ["shopping", "fashion_and_apparel_store", "clothing_store"], 48.71, 9.03, status="permanently_closed"),
    ov_row("eeeeeeee-0000-0000-0000-000000000005", "Geldautomat", "atm", ["services_and_business", "financial_service", "atm"],
           48.71, 9.03),
    ov_row("ffffffff-0000-0000-0000-000000000006", "Draußen GmbH", "plumbing", ["services_and_business", "home_service", "plumbing"],
           49.5, 9.5),
]


def fake_overture_read(log=print, **kw):
    return [l for l in map(overture.place_to_lead, OVERTURE_ROWS) if l], "test"


WEB_PAGES = {
    "https://bickelgmbh.de/": '<a href="/impressum">Impressum</a> <a href="/karriere">Karriere</a> '
                              '<a href="https://www.instagram.com/bickel/">Insta</a> In den Warenkorb',
    "https://bickelgmbh.de/impressum": "<p>Bickel GmbH<br>Werderstr. 85/1<br>74074 Heilbronn</p><p>Registergericht: AG Stuttgart HRB 102030</p>"
                                       "<p>Stammkapital: 50.000 €</p>",
    "https://bickelgmbh.de/karriere": "<ul><li>Anlagenmechaniker SHK (m/w/d)</li><li>Kundendienst (w/m/d)</li></ul>",
    "https://autohaus-mueller.de/": "<p>Willkommen</p>",
    "https://autohaus-mueller.de/robots.txt": "User-agent: *\nDisallow: /",
}


RSS_EXPANSION = b"""<?xml version="1.0"?><rss><channel>
<item><title>Taco Bell kommt nach Sindelfingen - Kreiszeitung</title><link>https://example.com/taco</link>
<source>Kreiszeitung</source><pubDate>Mon, 05 Oct 2026 08:00:00 GMT</pubDate></item>
<item><title>AfD haelt naechsten Bundesparteitag in der Messe Stuttgart ab - LUDWIGSBURG24</title><link>https://example.com/afd</link>
<source>LUDWIGSBURG24</source><pubDate>Tue, 08 Dec 2026 08:00:00 GMT</pubDate></item>
<item><title>Vienna Comic Con | Messe Stuttgart uebernimmt ab 2027 - yougame.at</title><link>https://example.com/vcc</link>
<source>yougame.at</source><pubDate>Thu, 26 Nov 2026 08:00:00 GMT</pubDate></item>
</channel></rss>"""


def fake_web_fetch(url, timeout=10):
    page = WEB_PAGES.get(url)
    return (url, page) if page else None


def fake_stroeer_get(params):
    # Erste Seite mit Daten und "weitere vorhanden", zweite Seite leer
    if params.get("redo"):
        return [[], 0, []]
    return [STROEER_ROWS, 1, []]


RSS = b"""<?xml version="1.0"?><rss><channel>
<item><title>Neues Caf\xc3\xa9 er\xc3\xb6ffnet in B\xc3\xb6blingen - SZ/BZ</title><link>https://example.com/a</link>
<pubDate>Mon, 05 Oct 2026 08:00:00 GMT</pubDate><source url="https://szbz.de">SZ/BZ</source></item>
</channel></rss>"""


class StroeerTest(unittest.TestCase):
    def test_parse_and_paging(self):
        calls = []
        with mock.patch.object(stroeer.Client, "get", side_effect=lambda p: calls.append(dict(p)) or fake_stroeer_get(p)):
            rows = stroeer.Client(pause=0).tile(48.6, 8.9, 48.7, 9.05)
        self.assertEqual(len(calls), 2)
        self.assertEqual(calls[0]["clear"], 1)
        self.assertEqual((calls[1]["redo"], calls[1]["counter"]), (1, 1))
        item = stroeer.parse(rows[0])
        self.assertEqual(item["standort"], "TALSTR 10 PH LI/SINDELFINGER ALLEE")
        self.assertEqual((item["lat"], item["paechter"]), (48.689068, "368"))
        self.assertEqual([stroeer.is_stroeer(r) for r in rows], [True, True, False])

    def test_flatten_params(self):
        flat = dict(stroeer._flatten("tx", {"bounds": {"sw": "1,2"}, "zoom": 14}, []))
        self.assertEqual(flat, {"tx[bounds][sw]": "1,2", "tx[zoom]": "14"})

    def test_tiles_cover_bw(self):
        boxes = list(stroeer.tiles())
        self.assertGreater(len(boxes), 300)
        self.assertTrue(any(s <= 48.689 <= n and w <= 9.007 <= e for s, w, n, e in boxes))


class RegionsTest(unittest.TestCase):
    def test_all_kreise_im_gebiet(self):
        self.assertEqual(len(KREISE), 41)  # BW ohne Heidelberg, Mannheim, Rhein-Neckar-Kreis
        self.assertEqual(sum(k["typ"] == "Stadtkreis" for k in KREISE.values()), 7)


class OverpassTest(unittest.TestCase):
    def test_query_contains_area_and_filters(self):
        q = overpass.build_query("08115", ["restaurant", "privatschule"], newer_than="2026-01-01T00:00:00Z")
        self.assertIn('nwr["amenity"~"^(school)$"]["operator:type"~"^(private|privat)$"]["name"]', q)
        self.assertIn('"de:amtlicher_gemeindeschluessel"="08115"', q)
        self.assertIn('"name"="Landkreis Böblingen"', q)
        self.assertIn('(newer:"2026-01-01T00:00:00Z")(area.kreis)', q)
        self.assertIn("out center meta;", q)

    def test_classify(self):
        self.assertEqual(classify({"shop": "car"}), "autohaus")
        self.assertEqual(classify({"craft": "electrician"}), "elektro")
        self.assertEqual(classify({"craft": "plumber"}), "sanitaer")
        self.assertEqual(classify({"shop": "bathroom_furnishing"}), "kuechen")
        self.assertEqual(classify({"craft": "basket_maker"}), "handwerk")  # Sammelbranche zuletzt
        self.assertEqual(classify({"amenity": "school", "operator:type": "private"}), "privatschule")
        self.assertEqual(classify({"amenity": "school"}), "schule")
        self.assertIsNone(classify({"amenity": "bench"}))
        self.assertEqual(classify_overture("hvac_service", ["services_and_business", "home_service", "hvac_service"]),
                         "sanitaer")
        self.assertEqual(classify_overture("pizza_restaurant", ["food_and_drink", "restaurant", "pizza_restaurant"]),
                         "restaurant")
        self.assertIsNone(classify_overture("atm", ["services_and_business", "financial_service", "atm"]))
        groups = {g for g, _ in GROUPS}
        self.assertTrue(all(c["group"] in groups for c in CATEGORIES.values()))

    def test_industry_search_refines_generic_company_with_explicit_trade(self):
        query = overpass.build_query("08115", ["catering"])
        self.assertIn('nwr["office"="company"]["name"~"', query)
        self.assertIn('partyservice', query)
        element = {"type": "node", "id": 1, "tags": {"office": "company", "name": "Esskultur Catering GmbH"}}
        with mock.patch.object(overpass, "run_query", return_value={"elements": [element]}):
            self.assertEqual(overpass.search("08115", ["catering"])[0]["category"], "catering")
        element["tags"]["name"] = "Esskultur GmbH"
        self.assertEqual(overpass.element_to_lead(element, "08115")["category"], "betrieb")
        element["tags"]["name"] = "Schreinerei und Zimmerei Maier"
        self.assertEqual(overpass.element_to_lead(element, "08115")["category"], "betrieb")
        element["tags"].update({"name": "Esskultur Catering", "amenity": "restaurant"})
        self.assertEqual(overpass.element_to_lead(element, "08115")["category"], "restaurant")

    def test_specialized_health_legal_and_retail_categories(self):
        for tags, category in (
            ({"shop": "chemist"}, "parfuemerie"),
            ({"shop": "wholesale"}, "industrie"),
            ({"amenity": "pharmacy", "shop": "medical_supply"}, "apotheke"),
            ({"amenity": "dentist"}, "zahnarzt"),
            ({"amenity": "hospital"}, "klinik"),
            ({"healthcare": "doctor"}, "arzt"),
            ({"office": "company", "healthcare": "audiologist"}, "optiker"),
            ({"office": "notary_public_office"}, "anwalt"),
            ({"office": "tax"}, "steuer"),
        ):
            with self.subTest(tags=tags):
                self.assertEqual(classify(tags), category)
        for primary, hierarchy, category in (
            ("drugstore", ["pharmacy_and_drug_store"], "parfuemerie"),
            ("orthodontics", ["specialized_health_care"], "zahnarzt"),
            ("hospital", ["specialized_health_care"], "klinik"),
            ("private_school", ["educational_facility"], "privatschule"),
            ("corporate_or_business_office", ["b2b_service"], "betrieb"),
            ("manufacturer", ["b2b_service"], "industrie"),
            ("professional_service", [], "betrieb"),
            ("business_consulting", ["professional_service"], "beratung"),
            ("university_housing", ["lodging"], None),
            ("unknown_campus_feature", ["education", "educational_facility"], None),
        ):
            with self.subTest(primary=primary):
                self.assertEqual(classify_overture(primary, hierarchy), category)

    def test_generic_duplicate_adopts_specific_category_only_with_matching_name(self):
        primary = {"name": "Esskultur GmbH", "category": "betrieb", "kind": "Firma",
                   "lat": 48.7, "lon": 9.0, "phone": "0711123456"}
        extra = {**primary, "name": "Esskultur", "category": "catering", "kind": "Catering"}
        merged, duplicates = overture.merge([primary.copy()], [extra])
        self.assertEqual(duplicates, 1)
        self.assertEqual((merged[0]["category"], merged[0]["kind"]), ("catering", "Catering"))
        for candidate in ({**extra, "name": "Andere Firma"}, {**extra, "unsure": True}):
            merged, _ = overture.merge([primary.copy()], [candidate])
            self.assertEqual(merged[0]["category"], "betrieb")
        merged, _ = overture.merge([{**primary, "category": "restaurant"}], [extra])
        self.assertEqual(merged[0]["category"], "restaurant")

    def test_parse_and_detect_new(self):
        with mock.patch.object(overpass, "run_query", return_value=OVERPASS_RESPONSE):
            leads = overpass.search("08115", [])
        self.assertEqual([l["name"] for l in leads], ["Autohaus Müller", "Pasta Nova", "FitBox", "McDonald's"])
        auto = leads[0]
        self.assertEqual(auto["address"], "Hauptstr. 5, 71034 Böblingen")
        self.assertEqual(leads[1]["lat"], 48.7)
        self.assertTrue(leads[3]["chain"])
        new = {l["name"]: l["new_reason"] for l in overpass.detect_new(leads, overpass.iso_months_ago(6))}
        self.assertEqual(new, {"Pasta Nova": "Neu eingetragen", "FitBox": "Neueröffnung"})


class ServiceTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = Store(os.path.join(self.tmp.name, "t.db"))

    def tearDown(self):
        self.store.conn.close()
        self.tmp.cleanup()

    def test_search_scores_and_fresh_detection(self):
        with mock.patch.object(overpass, "run_query", return_value=OVERPASS_RESPONSE) as rq:
            leads = service.search_companies(self.store, "08115", ["autohaus", "restaurant", "imbiss"])
            self.assertEqual(rq.call_count, 3)
            self.assertTrue(all(not l["fresh"] for l in leads))  # Erster Scan: nichts "neu seit letztem Scan"
            by_name = {l["name"]: l for l in leads}
            self.assertGreater(by_name["Autohaus Müller"]["score"], by_name["McDonald's"]["score"])
            self.assertEqual(by_name["Pasta Nova"]["new_reason"], "Neu eingetragen")

            # Status setzen -> landet in der Pipeline
            self.store.update("osm:node/1", status="kontaktiert", notes="Rückruf Freitag")
            self.assertEqual([l["name"] for l in self.store.pipeline()], ["Autohaus Müller"])

            # Neuer Betrieb taucht beim nächsten Scan auf -> fresh
            extra = {"type": "node", "id": 99, "lat": 1, "lon": 1, "tags": {"name": "Burger Lab", "amenity": "restaurant"}}
            rq.return_value = {"elements": OVERPASS_RESPONSE["elements"] + [extra]}
            leads = service.search_companies(self.store, "08115", ["autohaus", "restaurant", "imbiss"], refresh=True)
            self.assertEqual(leads[0]["name"], "Burger Lab")
            self.assertTrue(leads[0]["fresh"])
            auto = next(l for l in leads if l["name"] == "Autohaus Müller")
            self.assertEqual((auto["status"], auto["notes"]), ("kontaktiert", "Rückruf Freitag"))

    def test_search_uses_cache(self):
        with mock.patch.object(overpass, "run_query", return_value=OVERPASS_RESPONSE) as rq:
            service.search_companies(self.store, "08115", ["restaurant"])
            service.search_companies(self.store, "08115", ["restaurant"])
            self.assertEqual(rq.call_count, 1)

    def test_find_new(self):
        with mock.patch.object(overpass, "run_query", return_value=OVERPASS_RESPONSE):
            leads = service.find_new(self.store, "08115", [], months=6)
        self.assertEqual({l["name"] for l in leads}, {"Pasta Nova", "FitBox"})
        self.assertEqual(leads[0]["name"], "FitBox")  # Neueröffnung + Fitness schlägt Gastro

    def test_invalid_status(self):
        with self.assertRaises(ValueError):
            self.store.update("x", status="quatsch")


class NewsTest(unittest.TestCase):
    def test_parse_and_dedupe(self):
        items = news.search_news("08115", ["eroeffnung"], fetch=lambda url: RSS)
        self.assertEqual(len(items), 1)  # gleicher Artikel aus 4 Orts-Abfragen -> 1x
        self.assertEqual(items[0]["title"], "Neues Café eröffnet in Böblingen")
        self.assertEqual(items[0]["published"], "2026-10-05")
        self.assertEqual(items[0]["topic"], "Neueröffnung")

    def test_feed_url(self):
        url = news.feed_url('"Startup" "Ulm"', 30)
        self.assertIn("news.google.com/rss/search", url)
        self.assertIn("when%3A30d", url)


try:
    import osmium  # noqa: F401
    import shapely  # noqa: F401
    HAS_OSMIUM = True
except ImportError:
    HAS_OSMIUM = False

MINI_OSM = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "mini.osm")


@unittest.skipUnless(HAS_OSMIUM, "osmium/shapely nicht installiert")
class WebExportTest(unittest.TestCase):
    def test_osm_import_assigns_kreis(self):
        from leadgen import osmimport

        leads, boundaries = osmimport.load(MINI_OSM)
        self.assertEqual(list(boundaries), ["08115"])
        names = {l["name"]: l for l in leads["08115"]}
        self.assertEqual(set(names), {"Autohaus Müller", "FitBox", "Pasta Nova"})  # ohne "Außerhalb" und Bank
        self.assertEqual(names["Pasta Nova"]["id"], "osm:way/200")
        self.assertEqual(names["FitBox"]["start_date"], "2026-09-01")
        self.assertEqual(names["Autohaus Müller"]["osm_version"], 3)

    def test_match_kreis(self):
        from leadgen.osmimport import match_kreis

        base = {"boundary": "administrative", "admin_level": "6"}
        self.assertEqual(match_kreis({**base, "de:amtlicher_gemeindeschluessel": "08115"}), "08115")
        self.assertEqual(match_kreis({**base, "de:amtlicher_gemeindeschluessel": "08212000"}), "08212")
        self.assertEqual(match_kreis({**base, "de:regionalschluessel": "084360000000"}), "08436")
        self.assertEqual(match_kreis({**base, "name": "Ortenaukreis"}), "08317")
        self.assertIsNone(match_kreis({**base, "admin_level": "8", "de:amtlicher_gemeindeschluessel": "08115003"}))

    def test_export_and_first_seen(self):
        from leadgen import webexport

        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, "site")
            real = news.search_news
            prev = {"updated": "2026-01-01", "leads": [{"id": "osm:node/10", "first_seen": ""}]}
            real_exp = news.search_expansion
            with mock.patch.object(news, "search_news", lambda ags, topics=None, days=30: real(ags, topics, days, fetch=lambda u: RSS)), \
                    mock.patch.object(news, "search_expansion", lambda days=90: real_exp(days, fetch=lambda u: RSS_EXPANSION)), \
                    mock.patch.object(ratsinfo, "harvest", lambda days=120, log=print: []), \
                    mock.patch("leadgen.aussteller._get_json", side_effect=lambda url, timeout=60: (
                        {"orgas": AusstellerTest.ORGAS} if "organizations" in url else {"halls": AusstellerTest.HALLS})), \
                    mock.patch.object(overture, "read_places", fake_overture_read), \
                    mock.patch.object(webcheck, "fetch", fake_web_fetch), \
                    mock.patch.object(webexport, "fetch_previous",
                                      lambda base, path: prev if path == "data/kreis/08115.json" else None):
                with mock.patch.object(stroeer.Client, "get", side_effect=fake_stroeer_get):
                    self.assertEqual(webexport.main(["--out", out, "--pbf", MINI_OSM, "--previous", "x"]), 0)
            with open(os.path.join(out, "data", "aussteller", "cmt-2027.json"), encoding="utf-8") as fh:
                self.assertEqual(len(json.load(fh)["rows"]), 3)
            leads = {}
            for name in ("08115.json", "08115-unsicher.json"):
                with open(os.path.join(out, "data/kreis", name), encoding="utf-8") as fh:
                    leads.update({l["name"]: l for l in json.load(fh)["leads"]})
            self.assertNotIn("first_seen", leads["Autohaus Müller"])  # schon bekannt
            self.assertTrue(leads["Pasta Nova"]["first_seen"])  # neu seit letztem Lauf
            # Overture: Dublette zusammengeführt, neue Betriebe ergänzt, aber nicht als "neu" markiert
            self.assertEqual(leads["Autohaus Müller"]["website"], "https://www.autohaus-mueller.de/")
            self.assertNotIn("Autohaus Müller GmbH", leads)
            bickel = leads["Bickel GmbH Bäder"]
            self.assertEqual((bickel["category"], bickel["phone"], bickel["kind"]), ("sanitaer", "07131570001", "Heizung & Klima"))
            self.assertNotIn("first_seen", bickel)
            self.assertEqual(leads["Maler Klein"]["u"], 1)
            self.assertEqual(leads["Kinderhaus Spatzennest"]["category"], "kita")  # nicht "Schule"
            self.assertFalse({"Alter Laden", "Geldautomat", "Draußen GmbH"} & set(leads))
            # Rechtsform aus dem Namen, Signale aus dem Website-Check
            self.assertEqual(bickel["rf"], "GmbH")
            imp = bickel["ws"].pop("imp")
            self.assertEqual(bickel["ws"], {"rf": "GmbH", "hr": 1, "kap": 50000, "kar": 1, "jobs": 2, "shop": 1, "soc": 1})
            self.assertEqual(imp, {"f": "Bickel GmbH", "s": "Werderstr. 85/1", "p": "74074", "o": "Heilbronn",
                                   "r": "HRB 102030, Amtsgericht Stuttgart"})
            self.assertEqual(bickel["gz"], "Heilbronn")  # Zentrale der Gruppe laut Impressum
            self.assertNotIn("ws", leads["Autohaus Müller"])  # robots.txt sperrt
            # Gruppe: Bickel hat zwei Standorte mit gleicher Website
            self.assertEqual((bickel["grp"], bickel["st"]), ("bickelgmbh.de", 2))
            with open(os.path.join(out, "data/gruppen", webexport.group_shard("bickelgmbh.de") + ".json"), encoding="utf-8") as fh:
                grp = json.load(fh)["bickelgmbh.de"]
            self.assertEqual((grp["name"], grp["n"], grp["zentrale"]), ("Bickel", 2, "07131570001"))
            with open(os.path.join(out, "data/web", webcheck.shard_of("autohaus-mueller.de") + ".json"), encoding="utf-8") as fh:
                self.assertEqual(json.load(fh)["sites"]["autohaus-mueller.de"]["rb"], 1)
            self.assertTrue(os.path.exists(os.path.join(out, "index.html")))
            with open(os.path.join(out, "data/meta.json"), encoding="utf-8") as fh:
                status = json.load(fh)["status"]
            self.assertEqual((status["08115"]["count"], status["08115"]["unsure"]), (6, 1))
            self.assertEqual(status["08115"]["osm"], 3)
            self.assertEqual(status["08111"]["count"], 0)
            self.assertEqual(status["08115"]["stroeer"], 1)  # einer innerhalb, einer außerhalb des Kreises
            with open(os.path.join(out, "data/stroeer/08115.json"), encoding="utf-8") as fh:
                item = json.load(fh)["items"][0]
            self.assertEqual((item["typ"], item["id"], item["paechter"]), ("GF", "368000022377402", "368"))
            self.assertNotIn("preis", item)
            with open(os.path.join(out, "data/suche/08115.json"), encoding="utf-8") as fh:
                self.assertIn("Bickel GmbH Bäder", {r[1] for r in json.load(fh)["rows"]})
            with open(os.path.join(out, "data/suche/meta.json"), encoding="utf-8") as fh:
                self.assertEqual(json.load(fh)["plz"]["71034"], ["08115", "Böblingen"])

    def test_search_index_normalizes_contacts(self):
        from leadgen.webexport import norm_domain, norm_phone, search_row

        self.assertEqual(norm_phone("+49 (0)711 12-34 56"), "0711123456")
        self.assertEqual(norm_phone("0049 7031 / 98765"), "0703198765")
        self.assertEqual(norm_domain("https://www.Baeckerei-Mueller.de/kontakt"), "baeckerei-mueller.de")
        self.assertEqual(norm_domain("info@gmx.de"), "")
        row = search_row({"id": "osm:node/1", "name": "X", "phone": "+49 711 123; 07031 222",
                          "email": "a@firma.de", "website": "firma.de"}, "08115")
        self.assertEqual(row, ["osm:node/1", "X", "08115", "07031222 0711123", "firma.de", ""])

    def test_webcheck_legal_form(self):
        self.assertEqual(webcheck.legal_form("Müller GmbH & Co. KG"), "GmbH & Co. KG")
        self.assertEqual(webcheck.legal_form("Registergericht: AG Stuttgart, Schmid GmbH"), "GmbH")
        self.assertEqual(webcheck.legal_form("Holz Meier UG (haftungsbeschränkt)"), "UG")
        self.assertEqual(webcheck.legal_form("Bäckerei Schmid"), "")
        self.assertEqual(webcheck.domain_of("https://www.Bickel-GmbH.de/kontakt"), "bickel-gmbh.de")

    def test_webcheck_impressum_without_link_and_several_firms(self):
        pages = {
            "https://www.johanniter.de/": "<p>Willkommen bei den Johannitern</p>",  # Link nur per JavaScript
            "https://www.johanniter.de/impressum/": (
                "<h1>Impressum</h1><p>Beispiel Service GmbH<br>Hauptstraße 1<br>70173 Stuttgart</p>"
                "<p>Johanniter-Unfall-Hilfe e.V.<br>Bundesgeschäftsstelle<br>Lützowstraße 94<br>10785 Berlin<br>"
                "Telefon: 030 26997-0</p><p>Johanniter-Stiftung<br>Finckensteinallee 111<br>12205 Berlin</p>"),
        }
        sig = webcheck.check("https://www.johanniter.de/kitas/stuttgart", "2026-10-15",
                             lambda url, timeout=10: (url, pages[url]) if url in pages else None)
        imp = sig["imp"]
        self.assertEqual((imp["f"], imp["p"], imp["o"], imp["s"]),
                         ("Johanniter-Unfall-Hilfe e.V.", "10785", "Berlin", "Lützowstraße 94"))
        self.assertEqual(imp["fx"], ["Beispiel Service GmbH"])
        self.assertEqual(sig["v"], webcheck.VERSION)
        # Startseite für jede Adresse (kein echtes Impressum) wird nicht als Impressum genommen
        sig = webcheck.check("https://beispiel.de/", "2026-10-15",
                             lambda url, timeout=10: (url, "<p>Willkommen</p>") if "robots" not in url else None)
        self.assertNotIn("imp", sig)
        self.assertTrue(webcheck.is_current({"v": 5}) and not webcheck.is_current({"v": 4}) and not webcheck.is_current({"v": 4}, strict=True))

    def test_ratsinfo_reads_newest_papers_both_orders(self):
        from datetime import date
        ulm = {"https://u/system": {"body": "https://u/bodies"},
               "https://u/bodies": {"data": [{"paper": "https://u/papers"}]},
               "https://u/papers": {"data": [
                   {"date": "2026-12-01", "name": "Bebauungsplan Fachmarktzentrum Nord", "paperType": "Beschlussvorlage"},
                   {"date": "2026-11-20", "name": "Haushaltssatzung 2027"},
                   {"date": "2026-11-10", "name": "Satzung über Werbeanlagen in der Innenstadt", "mainFile": {"accessUrl": "https://u/f.pdf"}}],
                   "links": {}}}
        more = {"https://m/system": {"body": "https://m/bodies"},
                "https://m/bodies": {"data": [{"paper": "https://m/paper"}]},
                "https://m/paper": {"data": [{"date": "2009-01-01", "name": "Bebauungsplan alt"}], "pagination": {"totalPages": 3}},
                "https://m/paper?page=3": {"data": [{"date": "2026-11-30", "name": "Bauvorhaben Drive-in Tankstelle Süd"}]},
                "https://m/paper?page=2": {"data": [{"date": "2026-08-01", "name": "Neubau Hotel am Bahnhof"}]},
                "https://m/paper?page=1": {"data": [{"date": "2009-01-01", "name": "Bebauungsplan alt"}]}}
        pages = {**ulm, **more}
        with mock.patch.object(ratsinfo, "CITIES", [("08421", "Ulm", "https://u/system"), ("08115", "Herrenberg", "https://m/system")]):
            items = ratsinfo.harvest(days=60, fetch=lambda url: pages[url], log=lambda m: None, today=date(2026, 12, 9))
        titles = [i["title"] for i in items]
        self.assertEqual(titles, ["Ulm: Bebauungsplan Fachmarktzentrum Nord", "Herrenberg: Bauvorhaben Drive-in Tankstelle Süd",
                                  "Ulm: Satzung über Werbeanlagen in der Innenstadt"])
        self.assertEqual(items[2]["topic"], "Werbeanlagen (Ströer)")
        self.assertEqual(items[2]["link"], "https://u/f.pdf")
        self.assertEqual(items[1]["kreise"], ["08115"])

    def test_expansion_radar_assigns_kreise(self):
        items = news.search_expansion(fetch=lambda url: RSS_EXPANSION)
        self.assertEqual(items[0]["title"], "Taco Bell kommt nach Sindelfingen")
        self.assertEqual(items[0]["kreise"], ["08115"])
        self.assertIn("Sindelfingen", items[0]["ort"])
        self.assertEqual(len(items), 1)  # Politik und Messetermine sind keine Ansiedlung

    def test_new_in_bw_across_kreise(self):
        from leadgen.webexport import build_new_bw
        rows = [
            ("08115", [{"id": "osm:1", "name": "Taco Bell", "brand": "Taco Bell", "chain": 1, "wd": 1, "first_seen": "2026-11-20"},
                       {"id": "osm:8", "name": "Bäckerei Maier", "brand": "Maier", "chain": 1, "first_seen": "2026-11-21"},
                       {"id": "osm:2", "name": "Alt", "first_seen": ""},
                       {"id": "ov:3", "name": "Unsicher", "u": 1, "first_seen": "2026-11-20"}]),
            ("08111", [{"id": "osm:4", "name": "Startup GmbH", "start_date": "2026-10-01"},
                       {"id": "osm:5", "name": "McDonald's", "brand": "McDonald's", "chain": 1, "first_seen": "2026-11-01"},
                       {"id": "osm:6", "name": "McDonald's", "brand": "McDonald's", "chain": 1},
                       {"id": "osm:7", "name": "Uralt", "start_date": "2001-01-01"}]),
        ]
        neu = build_new_bw(rows, "2026-12-10")
        ids = [r["id"] for r in neu["items"]]
        # Nur echte Neugründungen: Taco Bell (Marke neu in BW) und Startup (Eröffnungsdatum).
        # Bäckerei Maier und die neue McDonald's-Filiale sind nur "neu im Scan" -> nicht dabei.
        self.assertEqual(ids, ["osm:1", "osm:4"])
        by = {r["id"]: r for r in neu["items"]}
        self.assertEqual(by["osm:1"]["kreis"], "08115")
        self.assertEqual(by["osm:1"].get("nb"), 1)   # einziger Standort in BW -> neu nach BW gekommen
        self.assertIsNone(by["osm:4"].get("nb"))     # keine Marke, aber Eröffnungsdatum

    def test_build_operators_across_brands(self):
        from leadgen.webexport import build_operators
        imp = {"f": "Schaal Gastro GmbH", "p": "71384", "o": "Weinstadt"}
        leads = {"08115": [{"id": "a", "name": "Taco Bell", "category": "imbiss", "website": "tacobell.de", "ws": {"imp": imp}},
                           {"id": "b", "name": "KFC", "category": "imbiss", "website": "kfc.de", "ws": {"imp": imp}}],
                 "08111": [{"id": "c", "name": "Taco Bell", "category": "imbiss", "website": "tacobell.de", "ws": {"imp": imp}},
                           {"id": "d", "name": "Rathaus", "ws": {"imp": {"f": "Stadt Böblingen"}}}]}
        for firm in ("Built by Raphael GmbH", "powered by e-masters GmbH & Co. KG", "Aktiengesellschaft",
                     "Weblication ist ein Produkt der Scholl Communications AG", "S-Communication Services GmbH"):
            leads["08111"] += [{"id": firm + str(i), "name": "X", "ws": {"imp": {"f": firm}}} for i in range(4)]
        ops = build_operators(leads, min_sites=3)
        self.assertEqual(len(ops), 1)
        self.assertEqual((ops[0]["f"], ops[0]["n"], ops[0]["marken"], ops[0]["kreise"]),
                         ("Schaal Gastro GmbH", 3, 2, {"08115": 2, "08111": 1}))

    def test_impressum_contact_persons(self):
        cp = webcheck.contact_persons
        self.assertEqual(cp("Geschäftsführer: Max Muster, Erika Beispiel Registergericht: Amtsgericht Stuttgart"),
                         [("Max Muster", "Geschäftsführung"), ("Erika Beispiel", "Geschäftsführung")])
        self.assertEqual(cp("Vertreten durch den Geschäftsführer Dr. Hans-Peter Müller HRB 12345"),
                         [("Dr. Hans-Peter Müller", "Geschäftsführung")])
        self.assertEqual(cp("Inhaberin: Anna Schmidt Telefon 0711 1234"), [("Anna Schmidt", "Inhaber")])
        self.assertEqual(cp("vertreten durch: Kaiser Verwaltungs GmbH, diese vertreten durch Stefan Kaiser"),
                         [("Stefan Kaiser", "Geschäftsführung")])
        self.assertEqual(cp("Geschäftsführung: Muster GmbH Verwaltung"), [])
        imp = webcheck.impressum_data("<p>Bäckerei Maier GmbH<br>Hauptstraße 3<br>70173 Stuttgart</p><p>Geschäftsführer: Karl Maier</p>")
        self.assertEqual(imp["gf"], [["Karl Maier", "Geschäftsführung"]])

    def test_webcheck_refresh_older_checks(self):
        from leadgen.webexport import webcheck_targets
        leads = {"08111": [{"id": f"x{i}", "name": f"B{i}", "category": "maler", "website": f"b{i}.de"} for i in range(4)]}
        cache = {"b0.de": {"d": "2026-12-01", "v": 5, "imp": {"f": "B0 GmbH"}},   # ältere Version mit Impressum -> nachholen
                 "b1.de": {"d": "2026-11-01", "v": 5, "imp": {"f": "B1 GmbH"}},   # noch älter -> zuerst
                 "b2.de": {"d": "2026-12-01", "v": 5},                              # ohne Impressum -> bringt nichts
                 "b3.de": {"d": "2026-12-01", "v": webcheck.VERSION, "imp": {}}}    # schon aktuell
        self.assertEqual([d for d, _ in webcheck_targets(leads, cache, "2026-12-11")], ["b1.de", "b0.de"])
        self.assertEqual(webcheck_targets(leads, cache, "2026-12-11", refresh=1), [("b1.de", "b1.de")])
        leads["08111"].append({"id": "n", "name": "Neu", "category": "maler", "website": "neu.de"})
        self.assertEqual(webcheck_targets(leads, cache, "2026-12-11")[0][0], "neu.de")  # Neue immer vorne

    def test_webcheck_failed_refresh_keeps_data(self):
        cache = {"b0.de": {"d": "2026-12-01", "v": 5, "imp": {"f": "B0 GmbH"}}}
        webcheck.run([("b0.de", "https://b0.de")], cache, "2026-12-11", fetcher=lambda url: None, log=lambda *_: None)
        self.assertEqual(cache["b0.de"]["imp"], {"f": "B0 GmbH"})
        self.assertFalse(webcheck.needs_refresh(cache["b0.de"]))

    def test_webcheck_founding_year(self):
        self.assertEqual(webcheck.founding_year("Ihr Malerbetrieb seit 1977 in Böblingen", 2026), 1977)
        self.assertEqual(webcheck.founding_year("Gegründet im Jahr 1951. Neue Filiale seit 2021", 2026), 1951)
        self.assertEqual(webcheck.founding_year("est. 1990", 2026), 1990)
        self.assertEqual(webcheck.founding_year("seit 2026 neue Website, Telefon 0711 1977", 2026), 0)
        sig = webcheck.analyze("<p>Familienbetrieb seit 1976</p>")
        self.assertEqual(sig["gj"], 1976)

    def test_overture_phone_and_merge(self):
        self.assertEqual(overture.norm_phone("04971 31570001"), "07131570001")
        self.assertEqual(overture.norm_phone("497131570001"), "07131570001")
        self.assertEqual(overture.norm_phone("+49491628484420"), "01628484420")
        self.assertEqual(overture.norm_phone("+49 711 123456"), "0711123456")
        osm = [{"id": "osm:node/1", "name": "Bäckerei Schmid", "lat": 48.7, "lon": 9.0, "phone": ""}]
        extra = [
            {"id": "ov:1", "name": "Schmid Bäckerei GmbH", "lat": 48.7003, "lon": 9.0002, "phone": "0711999"},
            {"id": "ov:2", "name": "Bäckerei Schmid", "lat": 48.75, "lon": 9.0, "phone": ""},  # andere Filiale
            {"id": "ov:3", "name": "Sparkasse", "lat": 48.8, "lon": 9.1, "phone": "0711999"},  # gleiche Nummer, weit weg
        ]
        merged, dupes = overture.merge(osm, extra)
        self.assertEqual([l["id"] for l in merged], ["osm:node/1", "ov:2", "ov:3"])
        self.assertEqual((dupes, merged[0]["phone"]), (1, "0711999"))

    def test_first_seen_ignores_empty_or_baseline_data(self):
        from leadgen.webexport import carry_first_seen

        leads = [{"id": "a"}, {"id": "b"}]
        # Vorher leerer Stand -> nichts ist "neu"
        self.assertEqual(carry_first_seen(leads, {"updated": "2026-10-01", "leads": []}, "2026-10-08"), "2026-10-08")
        self.assertFalse(any(l.get("first_seen") for l in leads))
        # Alter Stand ohne baseline, in dem alles am selben Tag "neu" war -> zählt als baseline
        prev = {"updated": "2026-10-07", "leads": [{"id": "a", "first_seen": "2026-10-07"}]}
        self.assertEqual(carry_first_seen(leads, prev, "2026-10-08"), "2026-10-07")
        self.assertEqual([l["first_seen"] for l in leads], ["", "2026-10-08"])
        # Neue Datenquelle (Overture) -> Bestand, nicht "neu"
        prev = {"updated": "2026-10-07", "baseline": "2026-10-01", "leads": [{"id": "osm:node/1"}]}
        leads = [{"id": "osm:node/1"}, {"id": "osm:node/2"}, {"id": "ov:abc"}]
        carry_first_seen(leads, prev, "2026-10-08")
        self.assertEqual([l.get("first_seen") for l in leads], ["", "2026-10-08", None])


class ServerTest(unittest.TestCase):
    def test_api_roundtrip(self):
        import app

        tmp = tempfile.TemporaryDirectory()
        app.Handler.store = Store(os.path.join(tmp.name, "t.db"))
        server = ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_address[1]}"
        try:
            meta = json.load(urllib.request.urlopen(base + "/api/meta"))
            self.assertEqual(len(meta["kreise"]), 41)
            self.assertIn("<title>Leadgenerator BW</title>", urllib.request.urlopen(base + "/").read().decode())
            with mock.patch.object(overpass, "run_query", return_value=OVERPASS_RESPONSE):
                leads = json.load(urllib.request.urlopen(base + "/api/search?kreis=08115&cats=restaurant,imbiss"))
            self.assertEqual({l["name"] for l in leads}, {"Pasta Nova", "McDonald's"})
            req = urllib.request.Request(base + "/api/leads/" + urllib.request.quote(leads[0]["id"], safe=""),
                                         data=json.dumps({"status": "termin"}).encode(), method="POST")
            self.assertTrue(json.load(urllib.request.urlopen(req))["ok"])
            pipeline = json.load(urllib.request.urlopen(base + "/api/pipeline"))
            self.assertEqual(pipeline[0]["status"], "termin")
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(base + "/api/search?kreis=99999")
            self.assertEqual(ctx.exception.code, 404)
        finally:
            server.shutdown()
            app.Handler.store.conn.close()
            tmp.cleanup()


if __name__ == "__main__":
    unittest.main()


class AusstellerTest(unittest.TestCase):
    ORGAS = [
        {"id": "1", "n": "ACE - Auto Club Europa e.V.", "a": "Schmidener Str. 227", "pc": "70374", "c": "Stuttgart",
         "co": "Deutschland", "ph": "+49 711 - 5 30 32 31", "m": "promo@ace.de", "w": "www.ace.de",
         "sl": "https://www.linkedin.com/company/ace", "dt": "Automobilclub", "s": [{"r": "012__1A38B"}, {"r": "06__6B15"}]},
        {"id": "2", "n": "ACCURA Versicherungsmakler GmbH", "a": "Eichendorffstr. 134", "pc": "90491", "c": "Nürnberg",
         "co": "Deutschland", "w": "https://www.accura.de/", "s": [{"r": "03__3A02"}]},
        {"id": "3", "n": "ACR Brändli AG", "pc": "5330", "c": "Bad Zurzach", "co": "Schweiz", "w": "keine Angabe"},
    ]
    HALLS = [{"n": "Halle 1 Galerie", "s": [{"id": "012__1A38B", "n": "1A38B", "ln": "Halle 1 Galerie | 1A38B"}]},
             {"n": "Halle 6", "s": [{"id": "06__6B15", "n": "6B15", "ln": "Halle 6 | 6B15"}]}]

    def test_rows_from_eventcloud(self):
        from leadgen import aussteller
        rows = aussteller.rows_from_eventcloud(self.ORGAS, self.HALLS)
        ace = next(r for r in rows if r["id"] == "1")
        self.assertEqual(ace["name"], "ACE - Auto Club Europa e.V.")
        self.assertEqual(ace["address"], "Schmidener Str. 227, 70374 Stuttgart")
        self.assertEqual(ace["stand"], "Halle 1 Galerie | 1A38B · Halle 6 | 6B15")
        self.assertEqual(ace["website"], "https://www.ace.de")
        self.assertEqual(ace["email"], "promo@ace.de")
        self.assertTrue(aussteller.is_bw(ace))
        accura = next(r for r in rows if r["id"] == "2")
        self.assertFalse(aussteller.is_bw(accura))  # Nürnberg
        acr = next(r for r in rows if r["id"] == "3")
        self.assertNotIn("website", acr)  # "keine Angabe" ist keine Adresse
        self.assertFalse(aussteller.is_bw(acr))
        self.assertNotIn("stand", acr)  # Stand unbekannt -> Feld fehlt

    def test_exhibitor_targets_and_contacts(self):
        from leadgen import aussteller, webexport
        rows = aussteller.rows_from_eventcloud(self.ORGAS, self.HALLS)
        cache = {"accura.de": {"d": "2026-12-01", "v": webcheck.VERSION}}
        self.assertEqual(webexport.exhibitor_targets({"cmt-2027": rows}, cache, "2026-12-12"),
                         [("ace.de", "https://www.ace.de")])
        cache["ace.de"] = {"d": "2026-12-12", "v": webcheck.VERSION, "imp": {"gf": [["Max Muster", "Vorstand"]]}}
        self.assertEqual(webexport.exhibitor_targets({"cmt-2027": rows}, cache, "2026-12-12"), [])
        aussteller.add_contacts(rows, cache)
        self.assertEqual(next(r for r in rows if r["id"] == "1")["gf"], [["Max Muster", "Vorstand"]])
