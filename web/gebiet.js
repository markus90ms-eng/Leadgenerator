// ---------- Gebiet: mehrere Kreise und „Neu in ganz BW“ --------------------
// Firmensuche: mehrere (oder alle) Kreise auf einmal – nur mit eingegrenzten Branchen.
// Neugründungen: ganz Baden-Württemberg aus data/neu.json, unabhängig vom gewählten Kreis.
// Nur Funktionen – die Datei wird vor app.js geladen.

const MULTI_MAX_CATS = 20;

const multiKreise = () => {
  if (!state.multi) {
    const valid = new Set(state.meta?.kreise?.map((k) => k.ags) || []);
    state.multi = load("multiKreise", []).filter((a) => valid.has(a));
  }
  return state.multi;
};
const multiView = () => state.tab === "search" && !state.starView && !state.similar && multiKreise().length >= 2;
const multiTooBroad = () => multiView() && selectedCats().length > MULTI_MAX_CATS;
const newBwView = () => state.tab === "new" && !!$("#new-bw")?.checked;
const areaName = () => newBwView() ? "ganz Baden-Württemberg"
  : multiKreise().length === state.meta.kreise.length ? "allen Kreisen" : `${multiKreise().length} Kreisen`;

function initArea() {
  const bw = $("#new-bw");
  bw.checked = load("newBw", true);
  document.body.classList.toggle("newbw-on", bw.checked);
  bw.onchange = () => {
    store("newBw", bw.checked);
    document.body.classList.toggle("newbw-on", bw.checked);
    state.limit = 200;
    if (!bw.checked) loadKreis(); else { renderCats(); render(); }
  };
  $("#multi-toggle").onclick = (e) => { e.preventDefault(); $("#multi-panel").hidden = !$("#multi-panel").hidden; };
  $("#multi-list").onchange = () => setMulti([...document.querySelectorAll("#multi-list input:checked")].map((i) => i.value));
  $("#multi-all").onclick = (e) => { e.preventDefault(); setMulti(state.meta.kreise.map((k) => k.ags)); };
  $("#multi-none").onclick = (e) => { e.preventDefault(); setMulti([]); };
  renderMultiList();
}

function renderMultiList() {
  const chosen = new Set(multiKreise());
  $("#multi-list").innerHTML = state.meta.kreise.map((k) =>
    `<label><input type="checkbox" value="${k.ags}" ${chosen.has(k.ags) ? "checked" : ""}> ${esc(k.name)}</label>`).join("");
  const n = chosen.size;
  $("#multi-toggle").textContent = n >= 2
    ? `▸ ${n === state.meta.kreise.length ? "Alle" : n} Kreise gewählt – ändern`
    : "▸ Mehrere Kreise / alle Kreise wählen";
  document.body.classList.toggle("multi-on", n >= 2);
}

function setMulti(list) {
  state.multi = list;
  store("multiKreise", list);
  state.starView = null;
  state.similar = null;
  state.limit = 200;
  renderMultiList();
  renderCats();
  render();
}

// Kreisdaten (Betriebe + Ströer-Flächen) für mehrere Kreise nachladen, vier gleichzeitig
async function loadKreise(list, label) {
  const todo = list.filter((a) => !state.kreisData[a] && state.meta.status?.[a]?.count);
  if (!todo.length) return;
  const queue = [...todo];
  let done = 0;
  message(`Lade ${label}: 0 von ${todo.length} Kreisen …`, true);
  const work = async () => {
    while (queue.length) {
      const ags = queue.shift();
      try {
        const [companies, stroeerFeed] = await Promise.all([
          getJson(`data/kreis/${ags}.json`),
          state.stroeerData[ags] ? null : getJson(`data/stroeer/${ags}.json`).catch(() => ({ items: [] })),
        ]);
        for (const l of companies.leads) l.kreis = ags;
        state.kreisData[ags] = companies;
        if (stroeerFeed) state.stroeerData[ags] = stroeerFeed;
      } catch (_) { /* Kreis fehlt – die übrigen trotzdem zeigen */ }
      message(`Lade ${label}: ${++done} von ${todo.length} Kreisen …`, true);
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  state.nearIndex = null;
  message("");
}

function ensureMulti() {
  if (state.multiBusy) return;
  const list = multiKreise();
  if (!list.some((a) => !state.kreisData[a] && state.meta.status?.[a]?.count)) return;
  state.multiBusy = true;
  loadKreise(list, "Firmensuche").finally(() => { state.multiBusy = false; renderCats(); render(); });
}

async function ensureNewBw() {
  if (state.newBw || state.newBwBusy) return;
  state.newBwBusy = true;
  message("Lade Neugründungen aus ganz Baden-Württemberg …", true);
  try {
    state.newBw = await getJson("data/neu.json");
  } catch (_) {
    state.newBw = { items: [], missing: true };
  }
  state.newBwBusy = false;
  message("");
  renderCats();
  render();
  // Ströer-Flächen der betroffenen Kreise im Hintergrund nachladen („Ströer im Umkreis“)
  const queue = [...new Set(state.newBw.items.map((l) => l.kreis))].filter((a) => a && !state.stroeerData[a]);
  const work = async () => {
    while (queue.length) {
      const ags = queue.shift();
      state.stroeerData[ags] = await getJson(`data/stroeer/${ags}.json`).catch(() => ({ items: [] }));
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  state.nearIndex = null;
  if (newBwView()) render();
}

// Zeilen für die Gebietsansichten (null = normale Kreisansicht)
function areaRows() {
  if (newBwView()) {
    if (!state.newBw) { ensureNewBw(); return []; }
    const since = monthsAgo(+$("#months").value), cats = new Set(selectedCats());
    return state.newBw.items.filter((l) => cats.has(l.category) && newReason(l, since)).map((l) => enrich(l, since));
  }
  if (multiView()) {
    if (multiTooBroad()) return [];
    ensureMulti();
    const since = monthsAgo(12), cats = new Set(selectedCats()), rows = [];
    for (const ags of multiKreise()) {
      for (const l of state.kreisData[ags]?.leads || []) if (cats.has(l.category)) rows.push(enrich(l, since));
    }
    return rows;
  }
  return null;
}

// Betriebe für die Branchen-Zähler links
function areaLeads() {
  if (newBwView()) return state.newBw?.items || null;
  if (multiView()) {
    const loaded = multiKreise().map((a) => state.kreisData[a]).filter(Boolean);
    return loaded.length ? loaded.flatMap((d) => d.leads) : null;
  }
  return null;
}

function areaSummary(all, rows) {
  if (multiTooBroad()) {
    return `Mehrere Kreise: bitte links höchstens <b>${MULTI_MAX_CATS} Unterbranchen</b> anhaken (gerade ${selectedCats().length}).`
      + ` · <a href="#" id="multi-exit">nur ${esc(kreisName($("#kreis").value))} zeigen</a>`;
  }
  if (newBwView() && state.newBw?.missing) return "Die landesweite Liste entsteht beim nächsten nächtlichen Lauf.";
  if (!all.length) return state.newBwBusy || state.multiBusy ? "" : "Keine Betriebe – Branchen oder Zeitraum anpassen.";
  const nb = rows.filter((r) => r.nb).length;
  return `<b>${rows.length}</b> von ${all.length} Betrieben in ${areaName()}`
    + (nb ? ` · <b>${nb}</b> davon 🆕 neu nach BW gekommen` : "")
    + (hiddenCount(all) && !$("#show-hidden").checked ? ` · ${hiddenCount(all)} ausgeblendet` : "")
    + (doneCount(all) && !$("#show-done").checked ? ` · ${doneCount(all)} in deiner Pipeline` : "")
    + (multiView() ? ` · <a href="#" id="multi-exit">nur ${esc(kreisName($("#kreis").value))} zeigen</a>` : "");
}

// Kopf über der Liste „Neu in ganz BW“: angekündigte Ansiedlungen (Expansions-Radar, Gemeinderat)
function newBwHead() {
  if (!newBwView()) return "";
  ensureExtraData();
  const items = (state.expansion || []).slice(0, 6);
  if (!items.length) return "";
  return `<div class="exp-box"><b>🚀 Angekündigt in BW</b> <span class="sub">Expansion, Franchise, Gemeinderat – noch nicht eröffnet, daher nicht in der Liste</span>
    ${items.map((n) => `<div class="exp-item"><a href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.title)}</a>
      <span class="sub"> · ${esc(n.ort || "Baden-Württemberg")} · ${esc(n.source)} · ${fmtDate(n.published)}</span>${isFranchise({ name: n.title }) ? ' <span class="badge franchise">Franchise</span>' : ""}</div>`).join("")}</div>`;
}

document.addEventListener("click", (e) => {
  if (e.target.closest("#multi-exit")) { e.preventDefault(); setMulti([]); }
});
