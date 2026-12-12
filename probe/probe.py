"""Testlauf 4 (nur Lesen): Ausstellerverzeichnisse – robots.txt und Seitenaufbau prüfen."""
import os, re, sys, urllib.parse, urllib.robotparser
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from leadgen import webcheck

SITES = {
    "messe-stuttgart": "https://www.messe-stuttgart.de/cmt/ausstellung/unternehmen-produkte/ausstellerverzeichnis/",
    "art-karlsruhe": "https://ausstellerverzeichnis.art-karlsruhe.de/vis/v1/de/search?oid=95&lang=1&_query=&f_type=profile",
}
for name, url in SITES.items():
    root = "{0.scheme}://{0.netloc}".format(urllib.parse.urlsplit(url))
    print(f"===== {name} {root}")
    got = webcheck.fetch(root + "/robots.txt")
    rob = got[1] if got else ""
    print("ROBOTS-ANFANG\n" + rob[:3000] + "\nROBOTS-ENDE")
    rp = urllib.robotparser.RobotFileParser(); rp.parse(rob.splitlines())
    print("ERLAUBT verzeichnis:", rp.can_fetch(webcheck.ROBOT_NAME, url), "| crawl-delay:", rp.crawl_delay(webcheck.ROBOT_NAME))
    page = webcheck.fetch(url, timeout=20)
    if not page:
        print("SEITE: nicht abrufbar"); continue
    final, html = page
    print("SEITE", final, len(html), "Zeichen")
    links = sorted(set(re.findall(r'href="([^"]+)"', html)))
    prof = [l for l in links if re.search(r"aussteller|exhibitor|profile|/vis/", l, re.I)]
    print("PROFIL-LINKS", len(prof)); [print("  L", l[:160]) for l in prof[:40]]
    for m in re.findall(r'(?:data-[a-z-]*(?:url|api|src)[a-z-]*|src)="([^"]+)"', html)[:40]:
        print("  SRC", m[:160])
    for m in re.findall(r'https?://[^"\'\s<>]*(?:api|json|search)[^"\'\s<>]*', html)[:30]:
        print("  API?", m[:160])
    txt = webcheck.text_of(html)
    print("TEXT", txt[:1500])
    # erstes Profil testweise öffnen (nur wenn robots erlaubt)
    for l in prof[:3]:
        full = urllib.parse.urljoin(final, l)
        if full.rstrip("/") == final.rstrip("/") or not rp.can_fetch(webcheck.ROBOT_NAME, full):
            continue
        p = webcheck.fetch(full, timeout=20)
        if p:
            t = webcheck.text_of(p[1])
            print("PROFIL", full, "\n   ", t[:1200])
            print("   EXTERNE LINKS", [x for x in re.findall(r'href="(https?://[^"]+)"', p[1]) if urllib.parse.urlsplit(x).netloc not in full][:25])
            break
