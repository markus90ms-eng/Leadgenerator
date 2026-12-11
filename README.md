# Leadgenerator BW

Vertriebstool zur Neukundensuche für Werbung (Außenwerbung / DOOH) in **Baden-Württemberg**.

- **Firmensuche** – alle 41 Stadt- und Landkreise des Gebiets (Baden-Württemberg ohne Heidelberg, Mannheim und Rhein-Neckar-Kreis), 98 Unterbranchen in 19 Hauptbranchen (z. B. Bau & Handwerk → Bad, Sanitär & Heizung), aufklappbar und mit Anzahl je Kreis. Quellen: OpenStreetMap und Overture Maps (u. a. Handwerksbetriebe ohne Ladengeschäft), Dubletten werden zusammengeführt; unsichere Einträge lassen sich zuschalten.
- **Neugründungen** – findet automatisch Betriebe, die neu eröffnet haben oder neu eingetragen wurden
- **News-Radar** – aktuelle Meldungen zu Neueröffnungen, Gründungen, Start-ups und neuen Standorten je Kreis
- **Werbepotenzial-Score** (0–100) – priorisiert nach Branche, Neueröffnung und Erreichbarkeit; Ketten werden abgewertet (Marketing läuft dort zentral)
- **Pipeline** – Status (Interessant → Kontaktiert → Termin → Angebot → Kunde) und Notizen je Lead, lokal gespeichert
- **CSV-Export** (Excel-tauglich) für CRM/Salesforce
- **Karte** mit allen Treffern
- **Pitch mit Claude** – Knopf pro Betrieb öffnet claude.ai mit einer fertigen Anfrage (Firmendaten, Ströer-Flächen in der Nähe, Gesprächsleitfaden); Claude sieht sich die Website an und schreibt einen individuellen Telefonpitch inkl. Einwandbehandlung.
- **Eigene Leads aus Fotos** – Fotos von Fahrzeug-, Schild- oder Plakatwerbung hochladen (auch mehrere, am Handy direkt aus Kamera/Galerie). Die Texterkennung läuft im Browser, erkennt Telefonnummer, Website, E-Mail und Firmenname und gleicht sie mit allen Betrieben in BW ab. Nach kurzer Prüfung wird daraus ein Lead mit Ströer-Flächen, Score, Pipeline und Pitch-Knopf. Die Fotos bleiben auf dem Gerät.
- **Foto-Ordner (Edge/Chrome am PC)** – im Reiter Eigene Leads „Ordner verbinden“: neue Fotos aus dem Ordner werden beim Öffnen der Seite (und alle 10 Minuten, solange sie offen ist) automatisch eingelesen und danach in den Unterordner „eingelesen“ verschoben.
- **Größe & Ampel** – geschätzte Unternehmensgröße (S/M/L) aus Rechtsform, Anzahl Standorte und Website-Angaben; Ampel (grün/gelb/rot) aus Aktivitätssignalen wie „sucht Personal“, Online-Shop, Social Media. Filter „ab mittel“, „nur grün“, „sucht Personal“. Edeka, Rewe & Co. zählen als Händlerverbund (oft selbstständige Kaufleute), nicht als Kette.
- **Website-Check** – jede Nacht werden bis zu 15.000 Firmen-Websites geprüft (Startseite, Impressum, Karriereseite; robots.txt wird beachtet, keine Personendaten). Nach etwa zwei bis drei Wochen sind alle Websites einmal erfasst, danach wird alle 90 Tage aufgefrischt.
- **Gruppen** – Betriebe mit gleicher Firmen-Website (z. B. alle Kinderhäuser eines Trägers) werden über alle Kreise als Gruppe erkannt: Abzeichen mit Anzahl Standorte, aufklappbare Liste mit vermuteter Zentrale, Schalter „Gruppen zusammenfassen“. Status, Notiz und Ansprechpartner gelten für die ganze Gruppe.
- **Impressum-Abgleich** – der Website-Check liest aus dem Impressum Firmierung, Anschrift, Telefon und Registereintrag. Bei Betrieben mit anderem Firmensitz steht „Sitz laut Impressum: …“, bei Gruppen die Zentrale (Gruppen-Websites werden zuerst geprüft). Ist das Impressum auf der Startseite nicht verlinkt, wird direkt `/impressum` probiert; stehen mehrere Firmen im Impressum, gilt die, die zur Website passt. Filter: Website mit/ohne, nur Gruppen/Einzelbetriebe, Firmensitz im Kreis/außerhalb; Sortierung nach Score, Ampel, Größe, Standorten, Ströer-Nähe, Name, Ort oder Branche.
- **Mail an Outlook** – Knopf „Mail“ bzw. Klick auf die E-Mail-Adresse: Vorlage wählen (nach dem Telefonat, Terminbestätigung, Unterlagen), Ansprechpartner eintragen, Text prüfen, in Outlook öffnen. Nur nach vorherigem Kontakt verwenden (UWG).
- **Nachschlagen** – Links zu North Data, Handelsregister und Jobbörse je Betrieb.
- **Ströer-Werbeträger im Umkreis** – zeigt pro Betrieb die Ströer-Flächen in der Nähe (Großfläche, City-Light, DOOH …), filterbar nach Trägerart, mit Kartenebene und CSV-Spalten. Quelle: öffentliche Ströer-Standortkarte; nur Ströer-eigene Flächen (Pächter 368, 252), ohne Preise.

## Fundament PRO – manuelle Unternehmensübergabe

Der Button **Fundament PRO** neben Pitch öffnet eine Vorschau mit ausgewählten Unternehmensdaten und einem Arbeitsauftrag für die Werbeberatung. Beim ersten Mal die freigegebene HTTPS-Adresse der KI-Plattform eintragen (ohne Zugangsdaten oder URL-Parameter). Die Adresse bleibt im Browser und wird nicht in die Pipeline-Synchronisation aufgenommen.

Mit **Kopieren & öffnen** wird der Auftrag in die Zwischenablage kopiert und die Plattform in einem neuen Tab geöffnet. Dort den passenden Assistenten auswählen und den Auftrag manuell einfügen. Falls Browser das Kopieren oder Öffnen blockieren, stehen eine Textvorschau, manuelles Kopieren und ein separater Link zur Verfügung.

Es gibt keine direkte API-Anbindung und keine automatische Nachrichtenübermittlung. Private Notizen, Ansprechpartner, Fotos und Zugangsdaten werden nicht in den Auftrag übernommen. Standardmäßig enthält der Auftrag keine CRM-Daten.

Optional lässt sich **Salesforce-Bestandsinformationen einbeziehen** je Unternehmen aktivieren, sofern die interne Freigabe zur Übermittlung an die freigegebene Unternehmensplattform vorliegt. Dazu wird der bereits vorhandene lokale Bestandsscan gelesen. Nur bei einem eindeutigen Namens- und Adressabgleich werden der Accountstatus, das letzte erfasste Kontaktdatum, die Anzahl offener Aufgaben/Termine, der Sperrstatus, ein vertrieblicher Hinweis und die Anzahl der Opportunities und Vertriebsgesellschaften ergänzt. Keine Freitextkommentare, Kontaktnamen oder internen Account-Links. Abrufzeitpunkt und Aktualität des Quellbestands sind voneinander zu unterscheiden. Fehlende oder mehrdeutige Treffer erfordern manuelle Prüfung; der Scan ist keine Kontaktfreigabe. Die Auswahl wird beim Schließen zurückgesetzt. Es werden keine CRM-Daten in GitHub geschrieben. Vor der Übergabe die Daten und die freigegebene Zieladresse prüfen. Werbeträgerzahlen sind keine bestätigte Verfügbarkeit; ein neuer Scan-Eintrag ist keine bestätigte Neueröffnung. Der bestehende Claude-Pitch bleibt unverändert.

## Web-Version (ohne Installation)

**https://markus90ms-eng.github.io/Leadgenerator/**

Einfach im Browser öffnen. Die Daten für alle 41 Kreise sammelt GitHub Actions automatisch jeden Morgen aus dem aktuellen OpenStreetMap-Abzug (Geofabrik) und dem offenen Overture-Maps-Datensatz „places“ (`.github/workflows/pages.yml`). Manuell aktualisieren: Reiter *Actions* → *Daten sammeln & Webseite veröffentlichen* → *Run workflow*.

Status und Notizen der Pipeline werden im Browser gespeichert; über *Meine Pipeline → Sicherung speichern* lassen sie sich als Datei sichern.

Einmalige Einrichtung: *Settings → Pages → Build and deployment → Source: GitHub Actions*.

## Lokale Version: Installation & Start

Benötigt nur **Python 3.9+** (keine weiteren Pakete).

- **Windows:** Doppelklick auf `start.bat`
- **Mac/Linux:** `./start.sh`

Der Browser öffnet sich unter http://127.0.0.1:8765.

> Die erste Suche pro Kreis/Branche dauert 30–90 Sekunden (OpenStreetMap-Abfrage). Danach liegen die Ergebnisse 24 h im Cache.

## Neugründungen automatisch suchen lassen

```
python app.py scan                                  # alle Kreise, letzte 6 Monate
python app.py scan --kreis 08115 08116 --monate 3
python app.py scan --branchen gastro fitness autohaus
python app.py kreise                                # Liste der Kreisschlüssel
```

Ergebnis: `exports/neugruendungen_JJJJ-MM-TT.csv`. Betriebe, die seit dem letzten Scan dazugekommen sind, sind in der Oberfläche als **„NEU seit letztem Scan“** markiert.

Wöchentlich automatisch (Windows-Aufgabenplanung): Aufgabe erstellen → Programm `python`, Argumente `app.py scan --kreis 08115 08116`, „Starten in“ = dieser Ordner.

## Wie werden Neugründungen erkannt?

| Signal | Quelle |
|---|---|
| Eröffnungsdatum (`start_date`/`opening_date`) im gewählten Zeitraum | OpenStreetMap |
| Betrieb im Zeitraum erstmals in der Karte eingetragen | OpenStreetMap |
| Betrieb taucht beim wiederholten Scan zum ersten Mal auf | eigene Datenbank |
| Pressemeldungen zu Eröffnung, Gründung, Start-up, Expansion | Google News |

Hinweis: Handelsregister-Neueintragungen und Gewerbeanmeldungen sind nicht frei maschinenlesbar verfügbar. Der News-Radar und der regelmäßige Scan decken einen großen Teil ab; Treffer lassen sich per „Als Lead merken“ in die Pipeline übernehmen.

## Datenschutz & Recht

Alle Leads, Status und Notizen liegen nur lokal in `leads.db` bzw. im Browser. Genutzt werden ausschließlich offen lizenzierte Firmendaten: © OpenStreetMap-Mitwirkende (ODbL) und Overture Maps Foundation (CDLA-Permissive-2.0). Bei der Kaltakquise die UWG-Regeln beachten (B2B-Anrufe nur bei mutmaßlicher Einwilligung, keine Werbe-E-Mails ohne Einwilligung).

## Tests

```
python -m unittest discover -s tests
```

### Bedienung der Liste
- **Score-Kreis**: Zahl = Score, Farbe = Ampel (grün/gelb/rot), Buchstabe = geschätzte Größe; beim Darüberfahren stehen alle Gründe.
- **Knopfleiste unter jedem Betrieb**: Pitch · Mail | Karte · Google · North Data · Jobs | Ausblenden.
- **Filterleiste**: Stadt-/Landkreis, Stichwortsuche und Branchen stehen oben. Unter „Weitere Filter“ zeigt die Zahl, wie viele Filterbereiche von der Standardeinstellung abweichen.
- **Eigene Leads ↔ Firmensuche**: Beim Öffnen von „Eigene Leads“ wird jeder eigene Lead mit der Firmensuche abgeglichen (Telefon, Website, E-Mail oder Name + PLZ). Bei einem Treffer kommen die aktuellen Daten dazu (Kontakt, Branche, Website-Check, Impressum, Gruppe, Ströer-Flächen), Foto und erkannter Text bleiben. Status und Notiz gelten für beide Einträge; in der Firmensuche zeigt „📷 Eigener Lead“, dass der Betrieb schon da ist.
- **★ Sterne in allen Kreisen** (Filter „Salesforce“): zeigt alle Betriebe, deren Salesforce-Account laut Bestandsscan einen Stern hat (frei + Opportunities/Vertriebsgesellschaft), aus allen Kreisen in einer Liste. Geladen werden nur die Kreise, in denen solche Accounts liegen.
- **Handy-App und Abgleich Handy ↔ PC**: Die Seite lässt sich auf dem Handy zum Startbildschirm hinzufügen („Leads“, öffnet direkt „Eigene Leads“ mit Knopf „Foto aufnehmen“). Eigene Leads, Status und Notizen werden über einen privaten GitHub-Speicher des Nutzers abgeglichen (`web/sync.js`, Fine-grained-Token nur mit „Contents: Read and write“ für diesen Speicher). Pro Eintrag gewinnt die jüngere Änderung, Löschungen werden vermerkt. Öffentliche Speicher werden abgelehnt.
- **Anlässe & Trends** (`web/anlaesse.js`): Saison-Kalender (Branchen, deren Saison in 2–14 Wochen beginnt; Kalender im Browser anpassbar), Firmenjubiläen aus dem Gründungsjahr der Website (`ws.gj`), Score-Bonus für Branchen, die in der eigenen Pipeline gut laufen, Überblick je Kreis (Saison, Personalsuche, Neueröffnungen, Jubiläen) und „Ähnliche zeigen“ für Kunden/Termine in der Pipeline.
- **Früherkennung**: Franchise-Marken (z. B. Taco Bell, KFC, Burger King) gelten nicht als ausgeblendete Kette, sondern als „Franchise: regionaler Partner“. Der **Expansions-Radar** sucht täglich landesweit in Fachpresse (Gastro, Handel, Franchise), nach Franchise-/Expansionsmeldungen, Ansiedlungen (Gemeinderat, Wirtschaftsförderung, IHK) und neuen Mietern in Fachmarktzentren (`data/news/expansion.json`, Zuordnung zu Kreisen über Ortsnamen); lokal gibt es das neue Thema „Kommt bald / Ansiedlung“. **Große Betreiber** (`data/betreiber.json`): Betriebe mit derselben Firma laut Impressum über Standorte, Kreise und Marken.
- **Gemeinderats-Radar** (`leadgen/ratsinfo.py`): neueste Sitzungsvorlagen über die offene OParl-Schnittstelle (derzeit Ulm, Freiburg, Herrenberg; Göppingen antwortet fehlerhaft) – Bebauungspläne, Bauvorhaben, Einzelhandel, Gastronomie usw.; Vorlagen zu Werbeanlagen werden als „Werbeanlagen (Ströer)“ hervorgehoben. Testläufe für neue Quellen: `probe/probe.py` (eigener Workflow, nur Lesen).

## Neu in ganz BW

- **Neugründungen → „ganz Baden-Württemberg zeigen“** (Standard): Neueröffnungen, Startups und neue Filialen aus allen Kreisen in einer Liste, unabhängig vom gewählten Kreis. Quelle ist `data/neu.json`, die der nächtliche Lauf baut (letzte 12 Monate, lückenlos; 24 Monate nur für einen einzelnen Kreis). Bekannte Marken (mit Wikidata-Eintrag), deren Standorte in BW alle neu sind, tragen das Abzeichen „🆕 neu in BW“ und werden auch bei „Ketten ausblenden“ gezeigt. Darüber stehen angekündigte Ansiedlungen aus dem Expansions-Radar.
- **Firmensuche**: Stadt oder Landkreis über „Stadt-/Landkreis“ auswählen. Saison und Werbeanlässe stehen oberhalb der Treffer im aufklappbaren Branchenkalender.
- Kollegen sehen Firmensuche und Neugründungen.
- **Keine Treffer wegen Filtern**: Blenden die Filter alle Betriebe aus, nennt die Liste die aktiven Filter und bietet „Filter zurücksetzen“.
- **Expansions-Radar** ohne Messen (stehen im Messekalender), Politik und Veranstaltungen (`EXPANSION_NOISE` in `leadgen/news.py` und `web/anlaesse.js`).
