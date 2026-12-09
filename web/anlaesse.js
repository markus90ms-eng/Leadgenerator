"use strict";
// Anlässe für einen Anruf: Saison-Kalender (Plakat braucht Vorlauf), Firmenjubiläen,
// was in deiner Pipeline gut läuft, und ein Überblick "Anlässe & Trends" je Kreis.

// ---------- Saison-Kalender ------------------------------------------------
// month = Saisonbeginn. "Jetzt ansprechen" heißt: Beginn in 2–14 Wochen (Buchung braucht Vorlauf).
const SEASONS = [
  { id: "neujahr", label: "Neujahrsvorsätze", month: 1, cats: ["fitness", "weiterbildung", "kursschule", "fahrschule", "nachhilfe", "steuer"] },
  { id: "fruehbucher", label: "Frühbucher & Hochzeiten", month: 1, cats: ["reisebuero", "schmuck", "eventlocation", "catering", "foto"] },
  { id: "hausgarten", label: "Frühjahr: Haus & Garten", month: 3, cats: ["galabau", "garten", "baustoffe", "dach", "metallbau", "maler", "elektro", "sanitaer", "boden", "bautraeger"] },
  { id: "mobil", label: "Frühjahr: Auto & Rad", month: 3, cats: ["autohaus", "fahrrad", "motorrad", "reifen", "werkstatt", "sportgeschaeft"] },
  { id: "ostern", label: "Ostern", month: 4, cats: ["baeckerei", "cafe", "blumen", "hobby", "hofladen"] },
  { id: "sommer", label: "Biergarten-, Eis- & Freizeitsaison", month: 5, cats: ["biergarten", "eis", "getraenke", "bar", "camping", "sportanlage", "erlebnis", "restaurant"] },
  { id: "azubi", label: "Azubi-Suche (Bewerbungsphase)", month: 8, cats: ["sanitaer", "elektro", "maler", "dach", "schreiner", "metallbau", "werkstatt", "baeckerei", "metzgerei", "friseur", "pflege", "logistik", "supermarkt"] },
  { id: "schule", label: "Schulanfang", month: 9, cats: ["optiker", "schuhe", "hobby", "nachhilfe", "kursschule", "bekleidung"] },
  { id: "herbst", label: "Herbst: Winterreifen & Heizen", month: 10, cats: ["reifen", "werkstatt", "sanitaer", "raumausstatter"] },
  { id: "weihnachten", label: "Weihnachtsgeschäft & Feiern", month: 11, cats: ["schmuck", "hobby", "elektronik", "handy", "parfuemerie", "bekleidung", "restaurant", "catering", "eventlocation", "blumen", "kultur", "handel_sonst"] },
];
const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

// Eigene Anpassungen (Monat ändern, Saison ausschalten) im Browser
const seasonSettings = () => load("seasons", {});
function seasonsEffective() {
  const own = seasonSettings();
  return SEASONS.map((s) => ({ ...s, month: own[s.id]?.month || s.month, off: !!own[s.id]?.off }));
}

// Saisons, die jetzt angesprochen werden sollten (Beginn in 2–14 Wochen), mit Startdatum
function activeSeasons(today = new Date()) {
  const out = [];
  for (const s of seasonsEffective()) {
    if (s.off) continue;
    let start = new Date(today.getFullYear(), s.month - 1, 1);
    if (start < today - 14 * 864e5) start = new Date(today.getFullYear() + 1, s.month - 1, 1);
    const weeks = (start - today) / (7 * 864e5);
    if (weeks >= -2 && weeks <= 14) out.push({ ...s, start, weeks, urgent: weeks <= 5 });
  }
  return out.sort((a, b) => a.start - b.start);
}

let seasonCache = { day: "", list: [], byCat: {} };
function seasonsNow() {
  const day = new Date().toISOString().slice(0, 10) + JSON.stringify(seasonSettings());
  if (seasonCache.day !== day) {
    const list = activeSeasons();
    const byCat = {};
    for (const s of list) for (const c of s.cats) (byCat[c] ||= s);
    seasonCache = { day, list, byCat };
  }
  return seasonCache;
}
const seasonFor = (l) => seasonsNow().byCat[l.category] || null;
const seasonText = (s) => `${s.label} ab ${MONTHS[s.start.getMonth()]}`;

// ---------- Jubiläen -------------------------------------------------------
// Gründungsjahr aus dem Website-Check (ws.gj); rund = durch 10 oder 25 teilbar
function jubilee(l) {
  const gj = l.ws?.gj;
  if (!gj) return null;
  const now = new Date(), y = now.getFullYear();
  // Ab Oktober ist das laufende Jahr für eine Kampagne zu spät -> nur noch das nächste
  for (const year of now.getMonth() >= 9 ? [y + 1] : [y, y + 1]) {
    const n = year - gj;
    if (n >= 10 && (n % 10 === 0 || n % 25 === 0)) return { n, year };
  }
  return null;
}

// ---------- Was in deiner Pipeline gut läuft ----------------------------------
const GOOD_STATUS = new Set(["kunde", "angebot", "termin", "interessant"]);
let pipeStatsCache = { key: "", stats: {} };
function pipelineStats() {
  const key = JSON.stringify(Object.values(state.pipeline).map((p) => [p.status, p.lead?.category]));
  if (pipeStatsCache.key === key) return pipeStatsCache.stats;
  const stats = {};
  for (const p of Object.values(state.pipeline)) {
    const c = p.lead?.category;
    if (!c) continue;
    const s = (stats[c] ||= { good: 0, bad: 0 });
    if (GOOD_STATUS.has(p.status)) s.good++;
    else if (p.status === "kein_interesse") s.bad++;
  }
  pipeStatsCache = { key, stats };
  return stats;
}

// Zusätzliche Score-Punkte aus Saison, Jubiläum und deinen Erfahrungen
function occasionScore(l) {
  const parts = [];
  const s = seasonFor(l);
  if (s) parts.push([8, `Saison: ${seasonText(s)}`]);
  const j = jubilee(l);
  if (j) parts.push([7, `${j.n} Jahre Jubiläum ${j.year}`]);
  const ps = pipelineStats()[l.category];
  if (ps && ps.good >= 2 && ps.good > ps.bad) parts.push([6, `Branche läuft bei dir gut (${ps.good}× Interesse/Termin/Kunde)`]);
  else if (ps && ps.bad >= 3 && !ps.good) parts.push([-6, `Branche bisher ohne Erfolg (${ps.bad}× kein Interesse)`]);
  return parts;
}

function occasionBadges(l) {
  const s = seasonFor(l), j = jubilee(l);
  return (s ? `<span class="badge season${s.urgent ? " urgent" : ""}" title="Plakate brauchen Vorlauf – jetzt für die Saison ansprechen">🌱 ${esc(seasonText(s))}</span>` : "")
    + (j ? `<span class="badge jubi" title="Gründungsjahr ${l.ws.gj} laut Website">🎉 ${j.n} Jahre (${j.year})</span>` : "");
}

// Für den Pitch an Claude
function occasionText(l) {
  const s = seasonFor(l), j = jubilee(l);
  return [s ? `Saison: ${seasonText(s)} – jetzt buchen, damit die Plakate rechtzeitig hängen` : "",
    j ? `Jubiläum: ${j.n} Jahre im Jahr ${j.year} (gegründet ${l.ws.gj}) – idealer Anlass für eine Kampagne` : ""].filter(Boolean).join("; ");
}

// ---------- Überblick "Anlässe & Trends" (Firmensuche) -------------------------
function trendsHtml() {
  const data = state.kreisData[$("#kreis").value];
  if (!data || state.tab !== "search" || state.starView || state.similar) return "";
  const since = monthsAgo(3);
  const per = {};
  for (const l of data.leads) {
    if (l.chain) continue;
    const c = (per[l.category] ||= { n: 0, hiring: 0, fresh: 0, jubi: 0 });
    c.n++;
    if (l.ws?.jobs || l.ws?.kar) c.hiring++;
    if (newReason(l, since)) c.fresh++;
    if (jubilee(l)) c.jubi++;
  }
  const name = (id) => state.meta.categories.find((c) => c.id === id)?.name || id;
  const chip = (id, text, extra = "") => `<button class="chip" data-trend-cat="${esc(id)}" ${extra}>${esc(text)}</button>`;
  const top = (key, min) => Object.entries(per).filter(([, c]) => c[key] >= min).sort((a, b) => b[1][key] - a[1][key]).slice(0, 6);
  const seasons = seasonsNow().list.map((s) => `<div class="trend-season${s.urgent ? " urgent" : ""}"><b>${esc(s.label)}</b> <span class="sub">ab ${MONTHS[s.start.getMonth()]}${s.urgent ? " – jetzt dringend" : ""}</span>
    <div>${s.cats.filter((c) => per[c]).map((c) => chip(c, `${name(c)} (${per[c].n})`)).join("")}</div></div>`).join("");
  const hiring = top("hiring", 2).map(([c, v]) => chip(c, `${name(c)}: ${v.hiring}`, 'data-trend-hiring="1"')).join("");
  const fresh = top("fresh", 2).map(([c, v]) => chip(c, `${name(c)}: ${v.fresh} neu`)).join("");
  const jubis = Object.values(per).reduce((s, c) => s + c.jubi, 0);
  const stats = pipelineStats();
  const good = Object.entries(stats).filter(([, s]) => s.good >= 2).sort((a, b) => b[1].good - a[1].good).slice(0, 5)
    .map(([c, s]) => chip(c, `${name(c)}: ${s.good}× Erfolg`)).join("");
  const open = load("trendsOpen", true);
  return `<details class="trends" ${open ? "open" : ""}><summary>📈 Anlässe &amp; Trends in ${esc(kreisName($("#kreis").value))}</summary>
    <div class="trends-grid">
      <div><div class="label">🌱 Jetzt ansprechen (Saison)</div>${seasons || '<span class="sub">Gerade keine Saison in Sicht.</span>'}
        <a href="#" id="season-edit" class="small">Kalender anpassen</a></div>
      <div><div class="label">👷 Suchen Personal (Recruiting-Plakate)</div>${hiring || '<span class="sub">Noch zu wenig Daten aus dem Website-Check.</span>'}
        <div class="label">🆕 Neu am Markt (3 Monate)</div>${fresh || '<span class="sub">Keine Häufung.</span>'}
        <div class="label">🎉 Jubiläen dieses und nächstes Jahr</div>${jubis ? `<button class="chip" id="trend-jubi">${jubis} Betriebe zeigen</button>` : '<span class="sub">Werden nach und nach erfasst (Website-Check).</span>'}
        ${good ? `<div class="label">✅ Läuft bei dir gut</div>${good}` : ""}</div>
    </div>
    <div id="season-editor" hidden></div></details>`;
}

function seasonEditorHtml() {
  const own = seasonSettings();
  return `<div class="season-editor"><b>Saison-Kalender anpassen</b> <span class="sub">(Monat = Saisonbeginn; angezeigt wird 2–14 Wochen vorher)</span>
    ${seasonsEffective().map((s) => `<label class="check"><input type="checkbox" data-season-on="${s.id}" ${s.off ? "" : "checked"}>
      <span>${esc(s.label)}</span> <select data-season-month="${s.id}">${MONTHS.map((m, i) => `<option value="${i + 1}" ${s.month === i + 1 ? "selected" : ""}>${m}</option>`).join("")}</select></label>`).join("")}
    ${Object.keys(own).length ? '<a href="#" id="season-reset" class="small">Standard wiederherstellen</a>' : ""}</div>`;
}

// Nur eine Branche zeigen (aus dem Überblick oder "Ähnliche zeigen")
function onlyCategory(cat) {
  document.querySelectorAll("#cats input[value]").forEach((i) => (i.checked = i.value === cat));
  catsChanged();
}

document.addEventListener("click", (e) => {
  const chip = e.target.closest("[data-trend-cat]");
  if (chip) {
    e.preventDefault();
    if (chip.dataset.trendHiring) $("#hiring").checked = true;
    onlyCategory(chip.dataset.trendCat);
    return;
  }
  if (e.target.closest("#trend-jubi")) { e.preventDefault(); $("#jubi-only").checked = true; state.limit = 200; render(); return; }
  if (e.target.closest("#season-edit")) {
    e.preventDefault();
    const ed = $("#season-editor");
    ed.hidden = !ed.hidden;
    ed.innerHTML = ed.hidden ? "" : seasonEditorHtml();
    return;
  }
  if (e.target.closest("#season-reset")) { e.preventDefault(); store("seasons", {}); render(); return; }
  const sim = e.target.closest("[data-similar]");
  if (sim) { e.preventDefault(); showSimilar(sim.dataset.similar); return; }
  if (e.target.closest("#similar-exit")) { e.preventDefault(); state.similar = null; state.sort = { key: "score", dir: -1 }; setAllCats(false); renderCats(true); render(); }
});
document.addEventListener("change", (e) => {
  const on = e.target.dataset?.seasonOn, mon = e.target.dataset?.seasonMonth;
  if (on || mon) {
    const own = seasonSettings();
    const id = on || mon;
    own[id] = { ...own[id], ...(on ? { off: !e.target.checked } : { month: +e.target.value }) };
    store("seasons", own);
    seasonCache.day = "";
    state.limit = 200;
    render();
    const ed = $("#season-editor");
    if (ed) { ed.hidden = false; ed.innerHTML = seasonEditorHtml(); }
  }
});
document.addEventListener("toggle", (e) => { if (e.target.classList?.contains("trends")) store("trendsOpen", e.target.open); }, true);

// ---------- "Ähnliche zeigen" (aus der Pipeline) --------------------------------
// Gleiche Branche im Kreis des Kunden, sortiert nach Ströer-Flächen in der Nähe
function showSimilar(key) {
  const p = state.pipeline[key];
  const lead = p?.lead;
  if (!lead?.category) return message("Für diesen Lead ist keine Branche bekannt.");
  state.similar = { name: lead.gn || lead.name, category: lead.category };
  const kreis = lead.kreis || $("#kreis").value;
  switchTab("search");
  onlyCategory(lead.category);
  state.sort = { key: "near_count", dir: -1 };
  if ($("#kreis").value !== kreis) { $("#kreis").value = kreis; store("kreis", kreis); loadKreis(); }
  else render();
}
