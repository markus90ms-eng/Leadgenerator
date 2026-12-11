// Landesweite Neugründungen aus data/neu.json.

// Echte Neugründung: Eröffnungsdatum im Zeitraum oder Marke ganz neu in BW.
// "Neu eingetragen" und "Neu im Scan" allein zählen nicht (oft nur ein Datenimport).
function isFounding(l, since) {
  if (l.start_date && l.start_date >= since) return true;
  return !!(l.nb || nbIds().has(l.id)) && !!newReason(l, since);
}
const nbIds = () => state.newBw?.nbIds || new Set();

const newBwView = () => state.tab === "new" && !!$("#new-bw")?.checked;
function initArea() {
  const bw = $("#new-bw");
  bw.checked = load("newBw", true);
  document.body.classList.toggle("newbw-on", bw.checked);
  syncMonths();
  bw.onchange = () => {
    store("newBw", bw.checked);
    document.body.classList.toggle("newbw-on", bw.checked);
    syncMonths();
    state.limit = 200;
    if (!bw.checked) loadKreis(); else { renderCats(); render(); }
  };
}

// Landesweite Liste deckt 12 Monate lückenlos ab – 24 Monate nur für einen einzelnen Kreis
function syncMonths() {
  const bw = $("#new-bw").checked, opt = $("#months option[value='24']");
  if (!opt) return;
  opt.hidden = opt.disabled = bw;
  if (bw && $("#months").value === "24") $("#months").value = "12";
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
  state.newBw.nbIds = new Set(state.newBw.items.filter((l) => l.nb).map((l) => l.id));
  state.newBwBusy = false;
  message("");
  renderCats();
  render();
  if (!newBwView()) return; // Kreisansicht braucht nur die "neu in BW"-Kennung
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
    return state.newBw.items.filter((l) => cats.has(l.category) && isFounding(l, since)).map((l) => enrich(l, since));
  }
  return null;
}

// Betriebe für die Branchen-Zähler links
function areaLeads() {
  return newBwView() ? state.newBw?.items || null : null;
}

function areaSummary(all, rows) {
  if (state.newBw?.missing) return "Die landesweite Liste entsteht beim nächsten nächtlichen Lauf.";
  if (!all.length) return state.newBwBusy ? "" : "Keine Betriebe – Branchen oder Zeitraum anpassen.";
  const nb = rows.filter((r) => r.nb).length;
  return `<b>${rows.length}</b> von ${all.length} Betrieben in Baden-Württemberg`
    + (nb ? ` · <b>${nb}</b> davon neu in Baden-Württemberg` : "")
    + (hiddenCount(all) && !$("#show-hidden").checked ? ` · ${hiddenCount(all)} ausgeblendet` : "")
    + (doneCount(all) && !$("#show-done").checked ? ` · ${doneCount(all)} in deiner Pipeline` : "");
}

// Kopf über der Neugründungs-Liste: angekündigte Ansiedlungen (Expansions-Radar)
function newBwHead() {
  if (state.tab !== "new") return "";
  ensureExtraData();
  const items = (state.expansion || []).slice(0, 8);
  if (!items.length) return "";
  const all = (state.expansion || []).length;
  return `<details class="exp-box" open><summary>🚀 Kommt bald nach Baden-Württemberg <span class="sub">(Fachpresse &amp; Ankündigungen)</span></summary>
    ${items.map((n) => `<div class="exp-item"><a href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.title)}</a>
      <span class="sub"> · ${esc(n.ort || "Baden-Württemberg")} · ${esc(n.source)} · ${fmtDate(n.published)}</span>${isFranchise({ name: n.title }) ? ' <span class="badge franchise">Franchise</span>' : ""}</div>`).join("")}
    ${all > 8 ? `<a href="#" id="exp-more" class="small">alle ${all} im News-Radar →</a>` : ""}</details>`;
}
