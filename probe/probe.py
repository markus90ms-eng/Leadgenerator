"""Testlauf 10 (nur Lesen): Event-Cloud-Ausstellerdatei der CMT entpacken und Felder zeigen."""
import gzip, json, os, re, sys, urllib.request
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from leadgen import webcheck

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": webcheck.USER_AGENT, "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=60) as r:
        raw = r.read(80_000_000)
        print("HEADER", dict(r.headers))
    return gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw

d = json.loads(get("https://static.event-cloud.com/2027_cmt/de/organizations_V5.json"))
print("TYP", type(d).__name__, list(d)[:20] if isinstance(d, dict) else len(d))
orgs = None
if isinstance(d, dict):
    for k, v in d.items():
        print("KEY", k, type(v).__name__, len(v) if hasattr(v, "__len__") else v)
        if isinstance(v, list) and v and isinstance(v[0], dict) and orgs is None: orgs = v
else:
    orgs = d
print("ANZAHL", len(orgs))
print("FELDER", sorted({k for o in orgs for k in o}))
for o in orgs[:4]: print("BEISPIEL", json.dumps(o, ensure_ascii=False)[:1500])
for key in ["web", "w", "url", "website", "homepage", "p", "phone", "tel", "e", "email", "mail", "z", "zip", "c", "city", "a", "adr"]:
    n = sum(1 for o in orgs if o.get(key))
    if n: print("FELD", key, n)
txt = json.dumps(orgs, ensure_ascii=False)
print("URLS", len(re.findall(r"https?://", txt)), "MAILS", len(re.findall(r"[\w.+-]+@[\w-]+\.[\w.]+", txt)))
for name in ["ACE", "Auto Club Europa", "Fahrradgigant", "ACCURA"]:
    for o in orgs:
        if name.lower() in json.dumps(o, ensure_ascii=False).lower():
            print("TREFFER", name, json.dumps(o, ensure_ascii=False)[:1200]); break
