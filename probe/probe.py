"""Testlauf 6 (nur Lesen): Event-Cloud-Widget des CMT-Ausstellerverzeichnisses."""
import os, re, sys, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from leadgen import webcheck

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": webcheck.USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.read(3_000_000).decode("utf-8", "replace")
    except Exception as e:
        print("FEHLER", url, e); return ""

seen = set()
def urls_in(js):
    return sorted(set(re.findall(r"https?://[a-z0-9.-]+\.[a-z]{2,}[^\"'`\s)]*", js, re.I)))

launcher = get("https://widgets.event-cloud.com/brandings/cmt/launcher.js")
print("LAUNCHER", len(launcher)); print(launcher[:1500])
for u in urls_in(launcher)[:60]:
    print("  U", u[:200])
hosts = {urllib.parse.urlsplit(u).netloc for u in urls_in(launcher)} | {"widgets.event-cloud.com"}
for h in sorted(hosts):
    if "event-cloud" in h or "converia" in h or "cs" in h:
        print("ROBOTS", h, repr(get(f"https://{h}/robots.txt")[:800]))
# Nachgeladene Skripte durchsuchen
for u in urls_in(launcher):
    if u.endswith(".js") and u not in seen:
        seen.add(u); js = get(u); print("JS", u, len(js))
        for m in sorted(set(re.findall(r"[\"'`](/[a-z0-9_/{}.-]*(?:exhib|aussteller|company|companies|search|graphql|api)[a-z0-9_/{}.?=&-]*)[\"'`]", js, re.I)))[:60]:
            print("   PFAD", m[:200])
        for v in urls_in(js)[:40]:
            print("   U", v[:200])
