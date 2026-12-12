"""Testlauf 8 (nur Lesen): Such-Endpunkt im Event-Cloud-Widget."""
import os, re, sys, urllib.request
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from leadgen import webcheck

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": webcheck.USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read(4_000_000).decode("utf-8", "replace")

js = get("https://widgets.event-cloud.com/brandings/cmt/launcher.js")
for word in ["numresultrows", "getEnvironmentShort()", "topicName", ".json\"", "/entity", "entityId", "dataApi", "searchApi", "api-", "/rest", "fetch(\"".replace('"', "")]:
    hits = [m.start() for m in re.finditer(re.escape(word), js)]
    print(f"WORT {word}: {len(hits)}")
    for i in hits[:5]:
        print("   ", re.sub(r"\s+", " ", js[max(0, i-300):i+300]))
print("JSON-PFADE", sorted(set(re.findall(r"[\"'`/]([A-Za-z0-9_/-]+\.json)", js)))[:80])
