"""Testlauf (nur Lesen, ehrliche Kennung): Welche Quellen sind für den Leadgenerator erreichbar?
- Gemeinderats-Systeme der großen Städte (offene OParl-Schnittstelle)
- Messe-Ausstellerverzeichnisse
- Handelsregister-Bekanntmachungen
Ergebnis steht im Protokoll des GitHub-Laufs."""
import json, re, sys, urllib.parse, urllib.request, urllib.robotparser

UA = "Mozilla/5.0 (compatible; Leadgenerator-BW/1.0; +https://markus90ms-eng.github.io/Leadgenerator/)"
CITIES = ["stuttgart.de", "esslingen.de", "ludwigsburg.de", "boeblingen.de", "sindelfingen.de", "leonberg.de",
          "waiblingen.de", "goeppingen.de", "heilbronn.de", "karlsruhe.de", "pforzheim.de", "reutlingen.de",
          "tuebingen.de", "ulm.de", "freiburg.de", "konstanz.de", "aalen.de", "heidenheim.de", "schwaebisch-gmuend.de",
          "kirchheim-teck.de", "nuertingen.de", "filderstadt.de", "herrenberg.de", "fellbach.de", "bietigheim-bissingen.de",
          "offenburg.de", "ravensburg.de", "friedrichshafen.de", "villingen-schwenningen.de", "baden-baden.de"]
RIS_HINT = re.compile(r"https?://[^\"'<> ]*(?:ratsinfo|buergerinfo|bürgerinfo|sitzung|gremien|sessionnet|allris|more-rubin|ris\.|/bi/|si0040|gemeinderat)[^\"'<> ]*", re.I)
OPARL_PATHS = ["/oparl/system", "/oparl/v1/system", "/oparl/1.0/system", "/public/oparl/system", "/bi/oparl/1.0/system.asp",
               "/oparl", "/api/oparl/system"]


def get(url, n=300000):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/json;q=0.9,*/*;q=0.5"})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, r.geturl(), r.headers.get("Content-Type", ""), r.read(n).decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, url, "", ""
    except Exception as e:
        return 0, url, "", str(e)[:120]


def allowed(url):
    base = "{0.scheme}://{0.netloc}".format(urllib.parse.urlsplit(url))
    st, _, _, body = get(base + "/robots.txt", 100000)
    if st != 200:
        return True
    rp = urllib.robotparser.RobotFileParser()
    rp.parse(body.splitlines())
    return rp.can_fetch("Leadgenerator-BW", url)


def ris_hosts(domain):
    hosts = set()
    for page in [f"https://www.{domain}/", f"https://www.{domain}/gemeinderat", f"https://www.{domain}/ratsinformationssystem"]:
        st, final, _, body = get(page)
        for m in RIS_HINT.finditer(body):
            u = urllib.parse.urlsplit(m.group(0))
            if u.netloc:
                hosts.add(f"{u.scheme}://{u.netloc}" + ("/" + u.path.strip("/").split("/")[0] if u.path.strip("/").split("/")[0] in ("bi", "public", "ris", "buergerinfo", "sessionnet") else ""))
    for sub in ["ratsinfo", "buergerinfo", "sitzungsdienst", "ris", "gemeinderat", "oparl"]:
        hosts.add(f"https://{sub}.{domain}")
    return hosts


def probe_oparl():
    found = {}
    for d in CITIES:
        hosts = ris_hosts(d)
        hits = []
        for h in sorted(hosts):
            for p in OPARL_PATHS:
                url = h.rstrip("/") + p
                st, final, ctype, body = get(url, 20000)
                if st == 200 and ("json" in ctype or body.lstrip().startswith("{")) and "oparl" in body.lower():
                    hits.append(final)
                    break
        ris = sorted(h for h in hosts if get(h + "/", 2000)[0] == 200)
        found[d] = {"oparl": hits, "ris": ris[:6]}
        print(f"RIS {d}: OParl={hits or '-'} | erreichbar={ris[:6]}", flush=True)
    return found


def probe_messen():
    for url in ["https://www.messe-stuttgart.de/", "https://www.messe-stuttgart.de/aussteller/", "https://www.messe-karlsruhe.de/",
                "https://www.messe-friedrichshafen.de/", "https://www.messe.freiburg.de/"]:
        st, final, ctype, body = get(url)
        links = sorted(set(re.findall(r'href="([^"]*(?:aussteller|exhibitor|ausstellerverzeichnis|messekalender|veranstaltungen)[^"]*)"', body, re.I)))[:12]
        print(f"MESSE {url}: {st} robots_ok={allowed(url)} links={links}", flush=True)


def probe_handelsregister():
    for url in ["https://www.handelsregister.de/rp_web/welcome.xhtml", "https://www.handelsregister.de/rp_web/bekanntmachungen.xhtml",
                "https://www.handelsregisterbekanntmachungen.de/"]:
        st, final, ctype, body = get(url)
        print(f"HR {url}: {st} final={final} robots_ok={allowed(url)} viewstate={'javax.faces.ViewState' in body} len={len(body)}", flush=True)


if __name__ == "__main__":
    probe_handelsregister()
    probe_messen()
    res = probe_oparl()
    print("JSON " + json.dumps(res, ensure_ascii=False))
