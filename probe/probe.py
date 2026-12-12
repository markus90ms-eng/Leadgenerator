"""Testlauf 9 (nur Lesen): Öffentliche Ausstellerdatei des Event-Cloud-Verzeichnisses."""
import json, os, re, sys, urllib.request
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from leadgen import webcheck

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": webcheck.USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, r.read(60_000_000).decode("utf-8", "replace")
    except Exception as e:
        return str(e), ""

for u in ["https://widgets.event-cloud.com/brandings/cmt/branding.js", "https://widgets.event-cloud.com/brandings/cmt/"]:
    st, b = get(u); print("BRANDING", u, st, len(b))
    for m in re.findall(r"topicName\W{1,4}([\"'][^\"']+[\"'])", b)[:5]: print("   TOPIC", m)
    for m in re.findall(r"\"env\"\s*:\s*\"[^\"]+\"|env:\s*\"[^\"]+\"", b)[:3]: print("   ENV", m)
st, rob = get("https://static.event-cloud.com/robots.txt"); print("STATIC-ROBOTS", st, repr(rob[:600]))
topics = set(re.findall(r"topicName\W{1,4}[\"']([^\"']+)", b)) | {"cmt", "cmt2027", "2027_cmt", "messe-stuttgart_cmt"}
for t in topics:
    url = f"https://static.event-cloud.com/{t}/de/organizations_V5.json"
    st, body = get(url); print("ORGS", url, st, len(body))
    if body:
        try:
            d = json.loads(body)
        except Exception as e:
            print("  KEIN JSON", body[:300]); continue
        print("  TYP", type(d).__name__, list(d)[:10] if isinstance(d, dict) else len(d))
        orgs = d.get("orgas") if isinstance(d, dict) else d
        if isinstance(d, dict):
            for k, v in d.items():
                if isinstance(v, list): print("  LISTE", k, len(v)); orgs = orgs or v
        print("  FELDER", sorted({k for o in orgs[:500] for k in o})[:60])
        for o in orgs[:3]: print("  BEISPIEL", json.dumps(o, ensure_ascii=False)[:900])
        web = sum(1 for o in orgs if re.search(r"https?://|www\.", json.dumps(o)))
        print("  MIT WEB/URL", web, "von", len(orgs))
        break
