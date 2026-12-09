"""Testlauf 3 (nur Lesen): Gemeinderats-Vorlagen echt abrufen und ausgeben."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from leadgen import ratsinfo

items = ratsinfo.harvest(days=120)
print(f"ERGEBNIS {len(items)} relevante Vorlagen")
for i in items[:60]:
    print(f"ITEM {i['published']} | {i['topic']} | {i['title'][:150]} | {i['link'][:90]}")
