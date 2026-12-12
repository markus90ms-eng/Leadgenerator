"""Testlauf 7 (nur Lesen): API-Adressen im Event-Cloud-Widget finden."""
import os, re, sys, urllib.request
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from leadgen import webcheck

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": webcheck.USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read(4_000_000).decode("utf-8", "replace")

js = get("https://widgets.event-cloud.com/brandings/cmt/launcher.js")
for word in ["graphql", "apiUrl", "baseUrl", "api.", "/api", "exhibitor", "Exhibitor", "companies", "event-cloud.com", "converia", "cmt"]:
    hits = [m.start() for m in re.finditer(re.escape(word), js)]
    print(f"WORT {word}: {len(hits)}")
    for i in hits[:6]:
        print("   ", re.sub(r"\s+", " ", js[max(0, i-160):i+200]))
