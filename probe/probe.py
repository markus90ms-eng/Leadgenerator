"""Testlauf 5 (nur Lesen): Datenquelle des CMT-Ausstellerverzeichnisses finden."""
import os, re, sys, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from leadgen import webcheck

URL = "https://www.messe-stuttgart.de/cmt/ausstellung/unternehmen-produkte/ausstellerverzeichnis/"
final, html = webcheck.fetch(URL, timeout=20)
for m in re.finditer(r"<(iframe|div|section|script)[^>]*(?:exhib|ausstell|data-api|data-src|data-url|vue|app)[^>]*>", html, re.I):
    print("TAG", m.group(0)[:400])
for m in re.finditer(r"(?:iframe|frame)[^>]+src=\"([^\"]+)\"", html, re.I):
    print("IFRAME", m.group(1))
idx = [m.start() for m in re.finditer(r"Ausstellerverzeichnis", html)]
for i in idx[-3:]:
    print("UMGEBUNG", re.sub(r"\s+", " ", html[i-600:i+900]))
for js in ["https://www.messe-stuttgart.de/assets/Generated/main.min.js",
           "https://cdnlmsmkdb3maindev.azureedge.net/web/plus_project/master/assets/generated/main.js"]:
    got = webcheck.fetch(js, timeout=30)
    print("JS", js, len(got[1]) if got else None)
    if got:
        for m in sorted(set(re.findall(r"[\"'`]((?:https?:)?//[^\"'`\s]{6,}|/api/[^\"'`\s]+|/[a-z0-9_/-]*(?:exhibitor|aussteller|search|catalog)[a-z0-9_/.-]*)[\"'`]", got[1], re.I)))[:80]:
            print("   URL", m[:200])
