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
  if (!s && !j) return "";
  // Eigene Zeile direkt unter "Neu im Scan"
  return '<div class="occ-line">' + (s ? `<span class="badge season${s.urgent ? " urgent" : ""}" title="Plakate brauchen Vorlauf – jetzt für die Saison ansprechen">🌱 ${esc(seasonText(s))}</span>` : "")
    + (j ? `<span class="badge jubi" title="Gründungsjahr ${l.ws.gj} laut Website">🎉 ${j.n} Jahre (${j.year})</span>` : "") + "</div>";
}

// Für den Pitch an Claude
function occasionText(l) {
  const s = seasonFor(l), j = jubilee(l);
  return [s ? `Saison: ${seasonText(s)} – jetzt buchen, damit die Plakate rechtzeitig hängen` : "",
    j ? `Jubiläum: ${j.n} Jahre im Jahr ${j.year} (gegründet ${l.ws.gj}) – idealer Anlass für eine Kampagne` : ""].filter(Boolean).join("; ");
}

// ---------- Überblick "Anlässe & Trends" (Firmensuche) -------------------------
// Branchen, die im Branchenkalender nichts aussagen
const TREND_SKIP = new Set(["betrieb"]);
// Häufen sich durch Datenimporte, sind aber selten Außenwerbe-Kunden
const FRESH_SKIP = new Set(["kita", "schule", "privatschule", "hochschule", "bank"]);

function renderTrends() {
  const panel = $("#trends-panel");
  const data = state.kreisData[$("#kreis").value];
  panel.hidden = !data || state.tab !== "search" || !!state.starView || !!state.similar;
  if (panel.hidden) return;
  const per = trendCounts(data);
  const sum = $("#trends-sum");
  if (sum) sum.innerHTML = trendsSummary(per);
  if (!panel.open) return;
  ensureExtraData();
  const content = $("#trends-content");
  const editorOpen = content.querySelector("#season-editor:not([hidden])");
  content.innerHTML = trendsHtml(per);
  if (editorOpen) content.querySelector("#season-editor").replaceWith(editorOpen);
}

function trendCounts(data) {
  const since = monthsAgo(3);
  const per = {};
  for (const l of data.leads) {
    if (l.chain || TREND_SKIP.has(l.category)) continue;
    const c = (per[l.category] ||= { n: 0, hiring: 0, fresh: 0, jubi: 0 });
    c.n++;
    if (l.ws?.jobs || l.ws?.kar) c.hiring++;
    if (newReason(l, since)) c.fresh++;
    if (jubilee(l)) c.jubi++;
  }
  return per;
}

function trendsSummary(per) {
  const urgent = seasonsNow().list.filter((s) => s.urgent && s.cats.some((c) => per[c])).length;
  const jubis = Object.values(per).reduce((s, c) => s + c.jubi, 0);
  const exp = state.expansion ? expansionFor($("#kreis").value).filter((n) => n.kreise?.includes($("#kreis").value)).length : 0;
  return [urgent && `<span class="ts urgent">${urgent} ${urgent === 1 ? "Thema" : "Themen"} jetzt dringend</span>`,
    exp && `<span class="ts">${exp} Expansionsmeldungen</span>`,
    jubis && `<span class="ts">${jubis} Jubiläen</span>`].filter(Boolean).join("");
}

// Aktiv = genau diese eine Branche ist gerade ausgewählt
function onlyCatSelected() {
  const on = [...document.querySelectorAll("#cats input[value]:checked")];
  return on.length === 1 ? on[0].value : null;
}
const trendChip = (id, text, n, extra = "") =>
  `<button class="chip${onlyCatSelected() === id && (!extra.includes("trend-hiring") || $("#hiring").checked) ? " on" : ""}" data-trend-cat="${esc(id)}" ${extra}><span>${esc(text)}</span><span class="n">${n}</span></button>`;

// Höchstens `max` Chips zeigen, den Rest hinter "+N weitere"
function chipRow(chips, max = 4) {
  if (chips.length <= max) return `<div class="chips">${chips.join("")}</div>`;
  return `<div class="chips">${chips.slice(0, max).join("")}<details class="chips-more"><summary>+${chips.length - max} weitere</summary>${chips.slice(max).join("")}</details></div>`;
}

// Kacheln einzeln einklappbar; zugeklappte werden gemerkt
const cardClosed = () => new Set(load("trendCardsClosed", []));
const card = (id, title) => `<details class="tr-card" data-card="${id}"${cardClosed().has(id) ? "" : " open"}><summary><h4>${title}</h4></summary>`;
document.addEventListener("toggle", (e) => {
  const d = e.target;
  if (!d.matches?.("details.tr-card")) return;
  const closed = cardClosed();
  d.open ? closed.delete(d.dataset.card) : closed.add(d.dataset.card);
  store("trendCardsClosed", [...closed]);
}, true);

function trendsHtml(per) {
  const top = (key, min, skip) => Object.entries(per).filter(([c, v]) => v[key] >= min && !skip?.has(c)).sort((a, b) => b[1][key] - a[1][key]).slice(0, 6);
  const seasons = seasonsNow().list.map((s) => {
    const cats = s.cats.filter((c) => per[c]).sort((a, b) => per[b].n - per[a].n);
    if (!cats.length) return "";
    return `<div class="trend-season">
      <div class="ts-head"><b>${esc(s.label)}</b>${s.urgent ? '<span class="tag-urgent">jetzt dringend</span>' : ""}<span class="sub">ab ${MONTHS[s.start.getMonth()]}</span></div>
      ${chipRow(cats.map((c) => trendChip(c, catName(c), per[c].n)))}</div>`;
  }).join("");
  const hiring = top("hiring", 2).map(([c, v]) => trendChip(c, catName(c), v.hiring, 'data-trend-hiring="1"'));
  const fresh = top("fresh", 2, FRESH_SKIP).map(([c, v]) => trendChip(c, catName(c), v.fresh));
  const jubis = Object.values(per).reduce((s, c) => s + c.jubi, 0);
  const stats = pipelineStats();
  const good = Object.entries(stats).filter(([, s]) => s.good >= 2).sort((a, b) => b[1].good - a[1].good).slice(0, 5)
    .map(([c, s]) => trendChip(c, catName(c), `${s.good}×`));
  const ags = $("#kreis").value;
  const block = (title, hint, chips, empty) => `<div class="tr-block"><div class="tr-label">${title}${hint ? ` <span class="sub">${hint}</span>` : ""}</div>${chips.length ? chipRow(chips, 3) : `<span class="sub">${empty}</span>`}</div>`;
  // Feste Spalten: links Expansion + Betreiber, rechts Saison + Signale
  return `<div class="tr-cards">
    <div class="tr-col">
      ${card("expansion", "🚀 Kommt bald / Expansion")}${expansionTeaser(ags) || '<span class="sub">Gerade keine Meldungen für diesen Kreis.</span>'}</details>
      ${card("betreiber", "🏢 Große Betreiber im Kreis")}${operatorsHtml(ags)}</details>
    </div>
    <div class="tr-col">
      ${card("saison", "📅 Saison &amp; Vorlauf")}
        ${seasons || '<span class="sub">Gerade keine Saison in Sicht.</span>'}
        <a href="#" id="season-edit" class="small">Kalender anpassen</a>
        <div id="season-editor" hidden></div></details>
      ${card("signale", "📈 Signale im Kreis")}
        ${block("Suchen Personal", "laut Website", hiring, "Noch zu wenig Daten aus dem Website-Check.")}
        ${block("Neu erfasst oder eröffnet", "letzte 3 Monate", fresh, "Keine Häufung.")}
        <div class="tr-block"><div class="tr-label">Firmenjubiläen</div>${jubis ? `<button class="chip${$("#jubi-only").checked ? " on" : ""}" id="trend-jubi"><span>Betriebe mit Jubiläum zeigen</span><span class="n">${jubis}</span></button>` : '<span class="sub">Werden nach und nach erfasst (Website-Check).</span>'}</div>
        ${good.length ? block("Erfolgreiche Branchen", "aus deiner Pipeline", good, "") : ""}</details>
    </div>
    </div>`;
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
    // Nochmal klicken = wieder alle Branchen
    if (chip.classList.contains("on")) {
      if (chip.dataset.trendHiring) $("#hiring").checked = false;
      document.querySelectorAll("#cats input[value]").forEach((i) => (i.checked = true));
      catsChanged();
      return;
    }
    if (chip.dataset.trendHiring) $("#hiring").checked = true;
    onlyCategory(chip.dataset.trendCat);
    return;
  }
  if (e.target.closest("#trend-jubi")) { e.preventDefault(); const j = $("#jubi-only"); j.checked = !j.checked; state.limit = 200; render(); return; }
  if (e.target.closest("#season-edit")) {
    e.preventDefault();
    const ed = $("#season-editor");
    ed.hidden = !ed.hidden;
    ed.innerHTML = ed.hidden ? "" : seasonEditorHtml();
    return;
  }
  if (e.target.closest("#season-reset")) { e.preventDefault(); store("seasons", {}); seasonCache.day = ""; render(); $("#season-editor").innerHTML = seasonEditorHtml(); return; }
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


// ---------- Franchise: regionaler Partner statt Zentrale ---------------------
// Diese Marken werden meist von regionalen Franchise-Partnern betrieben – die entscheiden
// über lokale Werbung mit. Sie zählen daher nicht als (ausgeblendete) Kette.
const FRANCHISE = /\b(taco bell|kfc|pizza hut|burger king|mcdonald'?s|subway|domino'?s|five guys|wendy'?s|popeyes|dunkin|starbucks|backwerk|kamps|coffee fellows|l'osteria|hans im gl(?:ü|ue)ck|peter pane|vapiano|nordsee|clever ?fit|mrs\.? sporty|anytime fitness|kieser|injoy|easyfitness|bodystreet|schülerhilfe|schuelerhilfe|studienkreis|engel ?& ?völkers|engel ?& ?voelkers|re\/?max|town ?& ?country|fressnapf|obi|sixt|europcar|mister minit|joey'?s|call a pizza|smiley'?s|pizza max|ditsch|le crobag|yorma'?s|valora)\b/i;
const isFranchise = (l) => FRANCHISE.test(`${l.brand || ""} ${l.name || ""}`);

// ---------- Zusatzdaten: Expansions-Radar und große Betreiber -----------------
// state.expansion (data/news/expansion.json), state.operators (data/betreiber.json) und
// state.openOperator werden beim ersten Bedarf gesetzt (state entsteht erst in app.js)
let extraLoading = false;
// Keine Ansiedlung: Politik, Veranstaltungen, Messetermine (stehen im Messekalender) – wie news.py
const EXPANSION_NOISE = /\b(afd|cdu|csu|spd|fdp|grünen?|linke|bsw|partei\w*|wahl\w*|bürgermeisterwahl|landtag\w*|bundestag\w*|messen?|comic[ -]?con|konzert\w*|festival\w*|kongress\w*|tagung\w*|weihnachtsmarkt\w*|demo|demonstration\w*|polizei|unfall|prozess)\b/i;

function ensureExtraData() {
  if (extraLoading || (state.expansion && state.operators)) return;
  extraLoading = true;
  Promise.all([
    getJson("data/news/expansion.json").catch(() => ({ items: [] })),
    getJson("data/betreiber.json").catch(() => ({ items: [] })),
  ]).then(([exp, ops]) => {
    state.expansion = (exp.items || []).filter((n) => n.topic !== "Messen" && !EXPANSION_NOISE.test(n.title || ""));
    state.operators = ops.items || [];
    render();
  });
}

const expansionFor = (ags) => (state.expansion || []).filter((n) => !n.kreise?.length || n.kreise.includes(ags));

// Webagenturen und CMS-Hinweise aus dem Impressum sind keine Betreiber
const NOT_OPERATOR_JS = /\b(built by|powered by|produkt der|design by|webdesign|realisiert|realisation|umsetzung|programmierung|weblication|s-communication|wordpress|jimdo|wix)\b/i;
const LEGAL_ONLY = /^(aktiengesellschaft|gmbh|ag|kg|ug|e\.?\s?v\.?|gmbh & co\.? kg)\b/i;
const realOperators = () => (state.operators || []).filter((o) => !NOT_OPERATOR_JS.test(o.f) && !LEGAL_ONLY.test(o.f.trim()));

function operatorsHtml(ags) {
  const all = realOperators().filter((o) => o.kreise[ags]);
  if (!all.length) return '<span class="sub">Werden aus den Impressum-Daten erfasst.</span>';
  const show = state.opsAll ? all.slice(0, 20) : all.slice(0, 6);
  const rows = show.map((o) => `<button class="op-row${state.openOperator === o.f ? " on" : ""}" data-operator="${esc(o.f)}"
    title="${esc(o.cats.map(catName).join(", "))}"><span class="op-name">${esc(o.f)}</span><span class="op-n">${o.kreise[ags]} hier</span><span class="op-n sub">${o.n} in BW</span></button>`).join("");
  const more = all.length > 6 ? `<a href="#" id="ops-more" class="small">${state.opsAll ? "weniger" : `alle ${Math.min(all.length, 20)} zeigen`}</a>` : "";
  const open = (state.operators || []).find((o) => o.f === state.openOperator);
  const detail = open ? `<div class="operator-detail"><b>${esc(open.f)}</b>${open.sitz ? ` · Sitz laut Impressum: ${esc(open.sitz)}` : ""}
    · ${open.n} Standorte${open.jobs ? ` · bis zu ${open.jobs} offene Stellen` : ""}<div class="sub">Branchen: ${esc(open.cats.map(catName).join(", "))}</div>
    <ul>${open.m.map(([id, n, k, city]) => `<li>${esc(n)} <span class="sub">${esc(city)} · ${esc(kreisName(k))}</span></li>`).join("")}</ul>
    ${open.n > open.m.length ? `<div class="sub">… und ${open.n - open.m.length} weitere</div>` : ""}</div>` : "";
  return `<div class="op-list">${rows}</div>${more}${detail}`;
}

function expansionTeaser(ags) {
  const items = expansionFor(ags).filter((n) => n.kreise?.includes(ags));
  if (!items.length) return "";
  return `${items.slice(0, 4).map((n) => `<div class="exp-item"><a href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.title)}</a>
      <div class="sub">${esc(n.source)} · ${fmtDate(n.published)}${isFranchise({ name: n.title }) ? ' <span class="badge franchise">Franchise</span>' : ""}</div></div>`).join("")}
    ${items.length > 4 ? `<a href="#" id="exp-more" class="small">alle ${items.length} im News-Radar →</a>` : ""}`;
}

function expansionNewsHtml(ags) {
  const items = ags ? expansionFor(ags) : state.expansion || []; // ags = null: ganz BW
  if (!items.length) return "";
  return `<div class="exp-box"><b>🚀 Expansion &amp; Ansiedlungen</b> <span class="sub">Fachpresse, Franchise, Gemeinderat und neue Mieter – letzte 90 Tage, ${
    items.some((n) => n.kreise?.includes(ags)) ? "mit Bezug zu deinem Kreis zuerst" : "landesweit"}</span>
    ${[...items].sort((a, b) => (b.kreise?.includes(ags) ? 1 : 0) - (a.kreise?.includes(ags) ? 1 : 0)).slice(0, 40).map((n) => `
      <div class="news-item"><div><a class="title" href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.title)}</a>
        <div class="meta"><span class="badge topic${/^Werbeanlagen/.test(n.topic) ? " ad" : ""}">${esc(n.topic)}</span>${isFranchise({ name: n.title }) ? ' <span class="badge franchise">Franchise</span>' : ""}
        ${esc(n.ort || "Baden-Württemberg")} · ${esc(n.source)} · ${fmtDate(n.published)}</div></div></div>`).join("")}</div>`;
}

document.addEventListener("click", (e) => {
  const op = e.target.closest("[data-operator]");
  if (op) { e.preventDefault(); state.openOperator = state.openOperator === op.dataset.operator ? null : op.dataset.operator; render(); return; }
  if (e.target.closest("#ops-more")) { e.preventDefault(); state.opsAll = !state.opsAll; render(); return; }
  if (e.target.closest("#exp-more")) { e.preventDefault(); switchTab("news"); render(); }
});
