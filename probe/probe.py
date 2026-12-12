"""Testlauf 11 (nur Lesen): Stände der CMT-Aussteller (Event-Cloud)."""
import gzip, json, os, sys, urllib.request
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from leadgen import webcheck

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": webcheck.USER_AGENT, "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=60) as r:
        raw = r.read(80_000_000)
    return json.loads(gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw)

orgs = get("https://static.event-cloud.com/2027_cmt/de/organizations_V5.json")["orgas"]
for o in orgs[:3]:
    print("ORG", o["n"], {k: o.get(k) for k in ["s", "st", "pr", "tg", "ca", "crp", "li", "fx", "sx", "mo", "olb"]})
hs = get("https://static.event-cloud.com/2027_cmt/de/hallsAndStands.json")
print("HS-KEYS", list(hs)[:10])
halls = hs.get("halls") or []
print("HALLEN", len(halls))
for h in halls[:2]:
    print("HALLE", json.dumps({k: v for k, v in h.items() if k != "s"}, ensure_ascii=False)[:400], "STAENDE", len(h.get("s") or []))
    for s in (h.get("s") or [])[:3]: print("   STAND", json.dumps(s, ensure_ascii=False)[:300])
