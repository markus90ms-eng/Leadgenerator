"use strict";
// Salesforce-Bestand (lokaler Scan) mit den Betrieben der Firmensuche abgleichen:
// erst Adresse (PLZ + Straße + Hausnummer), dann Name. Die Daten kommen nur vom lokalen Programm und bleiben im Browser.

const sfs = { rows: null, idx: {}, cache: {}, loadedAt: 0, loading: false };
state.openSf = new Set();

const sfsNorm = (s) => (s || "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, " ").trim();
const SFS_STOP = new Set("gmbh mbh co kg ag ug ek e k v ohg gbr und the inh inhaber haftungsbeschraenkt eg se kgaa der die das de".split(" "));
const sfsTokens = (s) => sfsNorm(s).split(" ").filter((t) => t.length >= 2 && !SFS_STOP.has(t));

function sfsAddr(a) {
  const m = (a || "").match(/\b(\d{5})\b/);
  const plz = m ? m[1] : "";
  let street = (m ? a.slice(0, m.index) : a || "").replace(/[,\s]+$/, "").split(",")[0];
  const hn = street.match(/(\d+)\s*[a-zA-Z]?\s*(?:[-/]\s*\d+\s*[a-zA-Z]?)?\s*$/);
  const nr = hn ? hn[1] : "";
  if (hn) street = street.slice(0, hn.index);
  const key = sfsNorm(street).replace(/strasse|str\b/g, "str").replace(/\s+/g, "");
  return { plz, key, nr };
}

// Lokales Programm (salesforce-bot/server.py) liefert den Bestandsscan
const SFS_API = "http://127.0.0.1:8766";
async function sfsCall(path) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(SFS_API + path, { signal: ctl.signal, cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

function sfsApply(d) {
  sfs.rows = d.rows || [];
  sfs.idx = {};
  sfs.cache = {};
  for (const r of sfs.rows) {
    const a = sfsAddr(`${r.strasse || ""}, ${r.plz || ""}`);
    if (!a.plz || !a.key) continue;
    (sfs.idx[a.plz] ||= []).push({ r, a, t: sfsTokens(r.name) });
  }
  sfs.loadedAt = Date.now();
}

// Quelle der Daten: "programm" (live vom lokalen Programm) oder "datei" (im Browser gemerkte Datei salesforce_bestand.json)
sfs.source = ""; sfs.stand = ""; sfs.fileName = "";

function sfsSourceUpdate() {
  const el = document.getElementById("sfs-source");
  if (!el) return;
  const n = sfs.rows ? sfs.rows.length : 0;
  const when = (iso) => { try { return new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }); } catch (_) { return iso; } };
  el.textContent = !sfs.rows ? "Keine Salesforce-Daten. Programm starten oder eine Datei laden."
    : sfs.source === "programm" ? `Quelle: Programm (live) · ${n} Accounts`
    : `Quelle: Datei ${sfs.fileName ? "„" + sfs.fileName + "“ " : ""}vom ${when(sfs.stand)} · ${n} Accounts`;
  const has = !!sfs.hasFile;
  document.getElementById("sfs-file-clear")?.toggleAttribute("hidden", !has);
  document.getElementById("sfs-file-reload")?.toggleAttribute("hidden", !(has && sfs.hasHandle));
}

// Kleiner Speicher im Browser (IndexedDB): die geladene Datei und – wo möglich – der Verweis auf die Datei
function sfIdb() {
  return new Promise((res, rej) => {
    const q = indexedDB.open("leadgen-sf", 1);
    q.onupgradeneeded = () => q.result.createObjectStore("kv");
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
async function sfIdbGet(k) { try { const db = await sfIdb(); return await new Promise((res, rej) => { const r = db.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); } catch (_) { return undefined; } }
async function sfIdbSet(k, v) { try { const db = await sfIdb(); await new Promise((res, rej) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); return true; } catch (_) { return false; } }
async function sfIdbDel(k) { try { const db = await sfIdb(); await new Promise((res) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").delete(k); t.oncomplete = res; t.onerror = res; }); } catch (_) {} }

// Datei salesforce_bestand.json einlesen (aus output/ des Programms)
async function sfsApplyFile(file, keep = true) {
  const d = JSON.parse(await file.text());
  if (!d || !Array.isArray(d.rows)) throw new Error("Das ist keine Salesforce-Bestandsdatei (salesforce_bestand.json).");
  const stand = d.exportiert || new Date(file.lastModified).toISOString();
  if (sfs.source !== "programm") {  // läuft das Programm, hat dessen Live-Stand Vorrang
    sfsApply(d);
    sfs.source = "datei"; sfs.stand = stand; sfs.fileName = file.name || "";
    state.sfOnly = null; state.starCache = null;
  }
  sfs.hasFile = true;
  if (keep) await sfIdbSet("data", { d, name: file.name || "", stand });
  sfsSourceUpdate();
  render();
}

async function sfsLoadStored() {
  const st = await sfIdbGet("data");
  if (st?.d?.rows && sfs.source !== "programm") {
    sfsApply(st.d);
    sfs.source = "datei"; sfs.stand = st.stand; sfs.fileName = st.name || ""; sfs.hasFile = true;
    sfsSourceUpdate();
    render();
  }
  const h = await sfIdbGet("handle");
  sfs.hasHandle = !!h;
  sfsSourceUpdate();
  if (h) {  // Wurde die Datei freigegeben, wird sie bei jedem Start neu eingelesen (so ist sie immer aktuell)
    try {
      if ((await h.queryPermission({ mode: "read" })) === "granted") await sfsApplyFile(await h.getFile());
    } catch (_) {}
  }
}

async function sfsPickFile() {
  try {
    if (window.showOpenFilePicker) {
      const [h] = await window.showOpenFilePicker({ types: [{ description: "Salesforce-Bestand", accept: { "application/json": [".json"] } }] });
      await sfIdbSet("handle", h);
      sfs.hasHandle = true;
      await sfsApplyFile(await h.getFile());
    } else {
      document.getElementById("sfs-file-input").click();
    }
  } catch (e) {
    if (e.name !== "AbortError") message("Datei konnte nicht geladen werden: " + e.message);
  }
}

async function sfsReloadFile() {
  try {
    const h = await sfIdbGet("handle");
    if (!h) return sfsPickFile();
    if ((await h.requestPermission({ mode: "read" })) !== "granted") return message("Ohne Freigabe kann die Datei nicht neu eingelesen werden.");
    await sfsApplyFile(await h.getFile());
    message("Salesforce-Datei neu eingelesen.");
    setTimeout(() => message(""), 2500);
  } catch (e) {
    message("Datei konnte nicht gelesen werden: " + e.message);
  }
}

async function sfsClearFile() {
  await sfIdbDel("data"); await sfIdbDel("handle");
  sfs.hasFile = false; sfs.hasHandle = false;
  if (sfs.source === "datei") { sfs.rows = null; sfs.idx = {}; sfs.cache = {}; sfs.source = ""; state.sfOnly = null; state.starCache = null; }
  sfsSourceUpdate();
  render();
}

// Daten vom lokalen Programm holen (hat Vorrang vor der Datei); ohne Programm bleibt die Datei
async function sfsRefresh() {
  try {
    sfsApply(await sfsCall("/scan"));
    sfs.source = "programm"; sfs.stand = new Date().toISOString();
    sfsSourceUpdate();
  } catch (e) {
    if (!sfs.rows) throw e;
  }
}

function sfsLoad(force) {
  if (sfs.loading || (!force && Date.now() - sfs.loadedAt < 60000)) return;
  sfs.loading = true;
  sfsCall("/scan").then((d) => {
    sfsApply(d);
    sfs.source = "programm"; sfs.stand = new Date().toISOString();
    sfsSourceUpdate();
    render();
  }).catch(() => { sfs.loadedAt = Date.now(); }).finally(() => { sfs.loading = false; });
}

function sfsMatch(l) {
  if (!sfs.rows) return null;
  if (l.id in sfs.cache) return sfs.cache[l.id];
  const a = sfsAddr(l.address);
  const lt = sfsTokens(l.name);
  let best = null;
  for (const c of sfs.idx[a.plz] || []) {
    if (c.a.key !== a.key || (a.nr && c.a.nr && a.nr !== c.a.nr)) continue; // Adresse muss stimmen
    const shared = lt.filter((t) => t.length >= 3 && c.t.some((u) => u === t || (t.length >= 5 && u.length >= 5 && (u.startsWith(t) || t.startsWith(u)))));
    if (!shared.length) continue; // Name muss zumindest teilweise passen (Impressum-Name weicht oft ab)
    if (!best || shared.length > best.n) best = { ...c, n: shared.length, shared };
  }
  return (sfs.cache[l.id] = best && { acc: best.r, shared: best.shared, hnr: !!(a.nr && best.a.nr) });
}

const SFS_SOON = 30;  // "bald frei": in den nächsten 30 Tagen

function sfsState(m) {
  const a = m.acc;
  if (a.sperre || (a.sperre_status && !/^[-–—\s]*$/.test(a.sperre_status))) return { c: "r", txt: "gesperrt, nicht kontaktieren" };
  if (a.offen && a.offen.length && a.offen_blockt !== false) return { c: "y", txt: "offene Aufgabe/Termin geplant (" + a.offen.join(", ") + ")", offen: true };
  if (!a.letzter_kontakt && a.keine_aktivitaet) return { c: "g", txt: "frei: noch nie kontaktiert (keine Aktivität)", ohne: true };
  if (!a.letzter_kontakt) return { c: "n", txt: a.gelesen ? "Kontaktdatum nicht lesbar" : "Kontaktdatum noch nicht gelesen" };
  const days = Math.floor((Date.now() - new Date(a.letzter_kontakt).getTime()) / 864e5);
  if (days > 90) return { c: "g", txt: "frei: letzter Kontakt über 3 Monate her", days };
  const left = 91 - days;  // Tage bis zum Freiwerden (frei, sobald der letzte Kontakt über 90 Tage her ist)
  const freiAb = new Date(new Date(a.letzter_kontakt).getTime() + 91 * 864e5).toISOString().slice(0, 10);
  const bald = left <= SFS_SOON;
  return { c: "y", txt: bald ? `bald frei: ab ${fmtDate(freiAb)} (in ${left} ${left === 1 ? "Tag" : "Tagen"})` : "kürzlich kontaktiert (unter 3 Monate)", days, bald, freiAb, left };
}

const sfsAttr = (a) => (a.opps > 0 || a.vg > 0);
const sfsAttrTxt = (a) => [a.opps > 0 ? a.opps + " Opportunit" + (a.opps === 1 ? "y" : "ies") : "", a.vg > 0 ? a.vg + " Vertriebsgesellschaft" + (a.vg === 1 ? "" : "en") : ""].filter(Boolean).join(", ");

// Opportunities (Phase, Betrag, Abschluss, gebucht?) und Kontakte (Name, Funktion, Telefon, E-Mail) aus dem Bestandsscan
function sfsExtrasRows(a) {
  const o = a.opps_liste || [], k = a.kontakte_liste || [];
  let out = "";
  if (o.length) {
    out += `<tr><td>Opportunities</td><td>${a.gebucht ? `<b class="sfs-good">schon gebucht</b>` : "bisher nicht gebucht (nach Phase)"}
      <table class="sfs-sub"><tr><th>Name</th><th>Phase</th><th>Betrag</th><th>Abschluss</th></tr>${o.map((x) => `<tr><td>${x.href ? `<a href="${esc(x.href)}" target="_blank" rel="noopener">${esc(x.name)}</a>` : esc(x.name)}</td><td>${esc(x.phase)}${x.gewonnen ? " ✓" : ""}</td><td>${esc(x.betrag)}</td><td>${esc(x.abschluss)}</td></tr>`).join("")}</table></td></tr>`;
  } else if (a.opps > 0) {
    out += `<tr><td>Opportunities</td><td>${a.opps} (Einzelheiten noch nicht gelesen)</td></tr>`;
  }
  if (k.length) {
    out += `<tr><td>Kontakte</td><td><table class="sfs-sub"><tr><th>Name</th><th>Funktion</th><th>Telefon</th><th>E-Mail</th></tr>${k.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.funktion)}</td><td>${x.telefon ? `<a href="tel:${esc(x.telefon.replace(/[^\d+]/g, ""))}">${esc(x.telefon)}</a>` : ""}</td><td>${x.email ? `<a href="mailto:${esc(x.email)}">${esc(x.email)}</a>` : ""}</td></tr>`).join("")}</table></td></tr>`;
  } else if (a.kontakte > 0) {
    out += `<tr><td>Kontakte</td><td>${a.kontakte} (Einzelheiten noch nicht gelesen)</td></tr>`;
  }
  return out;
}

// Salesforce-Kontakte und Opportunities direkt in der Spalte "Kontakt" der Firmenliste
function sfsContactBlock(l) {
  const m = sfsMatch(l);
  if (!m) return "";
  const a = m.acc, k = a.kontakte_liste || [], o = a.opps_liste || [];
  if (!k.length && !o.length) return "";
  const kl = k.slice(0, 6).map((x) => `<div class="sfs-k">👤 ${esc(x.name)}${x.funktion ? ` <span class="sub">${esc(x.funktion)}</span>` : ""}${x.telefon ? ` <a href="tel:${esc(x.telefon.replace(/[^\d+]/g, ""))}">☎ ${esc(x.telefon)}</a>` : ""}${x.email ? ` <a href="mailto:${esc(x.email)}">✉ ${esc(x.email)}</a>` : ""}</div>`).join("");
  const ol = o.slice(0, 6).map((x) => `<div class="sfs-k">💼 ${x.href ? `<a href="${esc(x.href)}" target="_blank" rel="noopener">${esc(x.name)}</a>` : esc(x.name)} <span class="sub">${esc(x.phase)}${x.gewonnen ? " ✓" : ""}${x.betrag ? " · " + esc(x.betrag) : ""}${x.abschluss ? " · " + esc(x.abschluss) : ""}</span></div>`).join("");
  const more = Math.max(0, k.length - 6) + Math.max(0, o.length - 6);
  return `<div class="sfs-block"><div class="sfs-head">Salesforce${a.gebucht ? ` <b class="sfs-good">· schon gebucht</b>` : ""}</div>${kl}${ol}${more ? `<div class="sub">+ ${more} weitere im Detail (S anklicken)</div>` : ""}</div>`;
}

function sfsDot(l) {
  const m = sfsMatch(l);
  if (!m) return "";
  const s = sfsState(m);
  const star = s.c === "g" && sfsAttr(m.acc);
  const tip = s.txt + (star ? " – besonders attraktiv: " + sfsAttrTxt(m.acc) : "");
  return `<div><button class="sfs-dot ${s.c}${star ? " star" : ""}" data-sfs="${esc(l.id)}" title="Salesforce: ${esc(tip)} – klicken für Details" aria-expanded="${state.openSf.has(l.id)}">S${star ? "<i>★</i>" : (s.bald && !s.offen ? "<i>⏳</i>" : "")}</button></div>`;
}

function sfsMonths(d) { return d < 60 ? `vor ${d} Tagen` : `vor ${Math.round(d / 30)} Monaten`; }

function sfsDetailHtml(l, colspan) {
  const m = sfsMatch(l);
  if (!m) return "";
  const a = m.acc, s = sfsState(m);
  const offen = a.offen && a.offen.length
    ? `<tr><td>Offene Aufgaben</td><td><b class="${a.offen_blockt === false ? "" : "sfs-bad"}">${esc(a.offen.join(", "))}</b> (geplanter Anruf/Termin) · ${a.offen_blockt === false ? "ohne Kommentar, zählt nicht als belegt" : esc(a.offen_hinweis || "belegt")}${a.offen_kommentar ? `<div class="sub">Kommentar: „${esc(a.offen_kommentar)}“</div>` : ""}</td></tr>` : "";
  const kontakt = s.ohne ? "<b>ohne</b> (keine Aktivität in Salesforce)" : a.letzter_kontakt ? `<b>${fmtDate(a.letzter_kontakt)}</b> (${sfsMonths(s.days ?? Math.floor((Date.now() - new Date(a.letzter_kontakt).getTime()) / 864e5))})${a.quelle ? " · Quelle: " + esc(a.quelle) : ""}${a.quellen ? `<div class="sub">Aktivität-Feld: ${esc(fmtDate(a.quellen.feld) || "–")} · Verlauf: ${esc(fmtDate(a.quellen.verlauf) || "–")} · Zuletzt geändert: ${esc(fmtDate(a.quellen.geaendert) || "–")}</div>` : ""}` : esc(s.txt);
  const sperre = s.c === "r" ? `<b class="sfs-bad">ja${a.sperre_status ? ": " + esc(a.sperre_status) : ""}</b>` : "nein";
  const frei = s.c === "g" ? `<b class="sfs-good">${s.ohne ? "ja, noch nie kontaktiert" : "ja, älter als 3 Monate"}</b>` : s.c === "y" ? (s.offen ? "nein, offene Aufgabe/Termin " + esc(a.offen.join(", ")) : s.bald ? `nein, kürzlich kontaktiert · <b class="sfs-soon">⏳ frei ab ${esc(fmtDate(s.freiAb))} (in ${s.left} ${s.left === 1 ? "Tag" : "Tagen"})</b>` : `nein, kürzlich kontaktiert · frei ab ${esc(fmtDate(s.freiAb))}`) : s.c === "r" ? "nein, gesperrt" : "unklar";
  return `<tr class="near-detail"><td colspan="${colspan}"><div class="near-box">
    <div class="near-head"><b>Salesforce: ${esc(a.name)}</b>
      ${a.url ? `<a class="pitch-btn" href="${esc(a.url)}" target="_blank" rel="noopener">In Salesforce öffnen ↗</a>` : ""}</div>
    <table class="sfs-table">
      <tr><td>Treffer</td><td>Adresse stimmt (${esc(a.strasse)}, ${esc(a.plz)} ${esc(a.ort)}) · Name passt in: ${esc(m.shared.join(", "))}</td></tr>
      <tr><td>Firmenstatus</td><td>${esc(a.status || "–")}</td></tr>
      <tr><td>Letzter Kontakt</td><td>${kontakt}</td></tr>
      ${offen}
      <tr><td>Gesperrt</td><td>${sperre}</td></tr>
      <tr><td>Frei?</td><td>${frei}</td></tr>
      ${sfsAttr(a) ? `<tr><td>Potenzial</td><td><b class="${s.c === "g" ? "sfs-good" : ""}">${s.c === "g" ? "★ besonders attraktiv: " : ""}${esc(sfsAttrTxt(a))}</b> im Account${a.kontakte ? " · " + a.kontakte + " Kontakte" : ""}</td></tr>` : ""}
      ${sfsExtrasRows(a)}
    </table></div></td></tr>`;
}

function sfsMatches(l) {
  const f = $("#sfs-filter")?.value;
  if (!f || !sfs.rows) return true;
  const m = sfsMatch(l);
  if (f === "nein") return !m;
  if (!m) return false;
  if (f === "ja") return true;
  const st = sfsState(m);
  if (f === "attraktiv") return st.c === "g" && sfsAttr(m.acc);
  if (f === "bald") return st.c === "y" && !!st.bald && !st.offen;
  return st.c === { frei: "g", kuerzlich: "y", gesperrt: "r" }[f];
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-sfs]");
  if (!b) return;
  const id = b.dataset.sfs;
  state.openSf.has(id) ? state.openSf.delete(id) : state.openSf.add(id);
  render();
});
document.addEventListener("change", (e) => { if (e.target.closest("#sfs-filter")) { state.limit = 200; render(); } });

// ---------- Stern-Betriebe aus allen Kreisen ---------------------------------
// Firmensuche zeigt dann nur Betriebe, deren Salesforce-Account einen Stern hat
// (frei + Opportunities/Vertriebsgesellschaft) – geladen werden nur die Kreise,
// in denen solche Accounts liegen; übrige Betriebe werden nicht behalten.
state.starView = null;
const sfsStar = (m) => !!m && sfsState(m).c === "g" && sfsAttr(m.acc);

async function sfsShowStars() {
  if (state.starBusy) return;
  state.starBusy = true;
  try {
    if (!sfs.rows) {
      message("Lade den Salesforce-Bestandsscan …", true);
      await sfsRefresh();
    }
    if (state.starCache?.scanAt === sfs.loadedAt) { state.starView = state.starCache; message(""); return; }
    const accs = sfs.rows.filter((r) => sfsStar({ acc: r }));
    if (!accs.length) return message("Im Bestandsscan gibt es keine Accounts mit Stern.");
    const meta = await getSearchMeta();
    const plzs = new Set(accs.map((r) => String(r.plz || "").trim()).filter(Boolean));
    const valid = new Set(state.meta.kreise.map((k) => k.ags));
    const queue = [...new Set([...plzs].map((p) => meta.plz?.[p]?.[0]).filter((a) => valid.has(a)))];
    const total = queue.length, rows = [];
    let done = 0;
    message(`★ Suche Stern-Betriebe in ${total} Kreisen …`, true);
    const work = async () => {
      while (queue.length) {
        const ags = queue.shift();
        const [companies] = await Promise.all([
          state.kreisData[ags] ? Promise.resolve(state.kreisData[ags]) : getJson(`data/kreis/${ags}.json`).catch(() => ({ leads: [] })),
          state.stroeerData[ags] ? null : getJson(`data/stroeer/${ags}.json`).catch(() => ({ items: [] })).then((d) => { state.stroeerData[ags] = d; }),
        ]);
        for (const l of companies.leads || []) {
          if (!plzs.has((l.address || "").match(/\b(\d{5})\b/)?.[1])) continue;
          if (sfsStar(sfsMatch(l))) rows.push({ ...l, kreis: ags });
        }
        done++;
        message(`★ Suche Stern-Betriebe: ${done} von ${total} Kreisen …`, true);
      }
    };
    await Promise.all([work(), work(), work()]);
    state.starView = state.starCache = { rows, scanAt: sfs.loadedAt, accs: accs.length };
    message("");
  } catch (e) {
    message(`Stern-Suche nicht möglich: ${e.message}. Läuft das Salesforce-Programm mit dem Bestandsscan auf deinem Rechner?`);
  } finally {
    state.starBusy = false;
    state.nearIndex = null;
    state.limit = 200;
    render();
  }
}

document.addEventListener("click", (e) => {
  if (e.target.closest("#sfs-stars")) { e.preventDefault(); if (state.tab !== "search") switchTab("search"); sfsShowStars(); }
  if (e.target.closest("#star-exit")) { e.preventDefault(); state.starView = null; state.limit = 200; render(); }
});
window.addEventListener("focus", () => sfsLoad());
window.addEventListener("load", () => { sfsLoadStored().catch(() => {}); sfsLoad(true); });
document.addEventListener("click", (e) => {
  if (e.target.closest("#sfs-file")) { e.preventDefault(); sfsPickFile(); }
  if (e.target.closest("#sfs-file-reload")) { e.preventDefault(); sfsReloadFile(); }
  if (e.target.closest("#sfs-file-clear")) { e.preventDefault(); sfsClearFile(); }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "sfs-file-input" && e.target.files?.[0]) sfsApplyFile(e.target.files[0]).catch((err) => message("Datei konnte nicht geladen werden: " + err.message));
});


// ---------- Reiter "Nur in Salesforce" -----------------------------------
// Accounts aus dem Bestandsscan, zu denen es in der Firmensuche keinen Betrieb gibt. Abgleich gegen die Kreise,
// in denen die PLZ der Accounts liegen (Kreise werden dafür geladen, übrige Betriebe nicht behalten).
state.sfOnly = null;
state.openSfo = new Set();
state.sfOnlyUi = { st: "", text: "", kreis: "", limit: 300 };

async function sfsOnlyLoad(force) {
  if (state.sfOnlyBusy) return;
  state.sfOnlyBusy = true;
  state.sfOnlyErr = "";
  try {
    if (force || !sfs.rows) {
      message("Lade den Salesforce-Bestandsscan …", true);
      await sfsRefresh();
    }
    if (!force && state.sfOnly?.scanAt === sfs.loadedAt) { message(""); return; }
    const meta = await getSearchMeta();
    const valid = new Set(state.meta.kreise.map((k) => k.ags));
    const plzs = new Set(sfs.rows.map((r) => String(r.plz || "").trim()).filter(Boolean));
    const queue = [...new Set([...plzs].map((p) => meta.plz?.[p]?.[0]).filter((x) => valid.has(x)))];
    const total = queue.length, matched = new Set();
    let done = 0;
    message(`Gleiche Salesforce mit der Firmensuche ab: ${total} Kreise …`, true);
    const work = async () => {
      while (queue.length) {
        const ags = queue.shift();
        const companies = state.kreisData[ags] || await getJson(`data/kreis/${ags}.json`).catch(() => ({ leads: [] }));
        for (const l of companies.leads || []) {
          if (!plzs.has((l.address || "").match(/\b(\d{5})\b/)?.[1])) continue;
          const m = sfsMatch(l);
          if (m) matched.add(m.acc);
        }
        done++;
        message(`Gleiche Salesforce mit der Firmensuche ab: ${done} von ${total} Kreisen …`, true);
      }
    };
    await Promise.all([work(), work(), work()]);
    const rows = sfs.rows.filter((r) => !matched.has(r) && r.land_de !== false);
    for (const r of rows) r._ags = meta.plz?.[String(r.plz || "").trim()]?.[0] || "";
    state.sfOnly = { rows, scanAt: sfs.loadedAt, total: sfs.rows.length, matched: matched.size, kreise: total };
    message("");
  } catch (e) {
    state.sfOnlyErr = e.message;
    message(`Abgleich nicht möglich: ${e.message}. Läuft „Salesforce_starten.bat“ mit dem Bestandsscan auf deinem Rechner?`);
  } finally {
    state.sfOnlyBusy = false;
    if (state.tab === "sfonly") render();
  }
}

function sfsOnlyList() {
  const ui = state.sfOnlyUi;
  const text = ui.text.trim().toLowerCase().split(/[,;]+/).map((t) => t.trim()).filter(Boolean);
  const want = { frei: ["g"], stern: ["g"], kuerzlich: ["y"], bald: ["y"], gesperrt: ["r"], unklar: ["n"] }[ui.st];
  const out = [];
  for (const r of state.sfOnly.rows) {
    const s = sfsState({ acc: r });
    if (want && !want.includes(s.c)) continue;
    if (ui.kreis && r._ags !== ui.kreis) continue;
    if (ui.st === "stern" && !sfsAttr(r)) continue;
    if (ui.st === "bald" && (!s.bald || s.offen)) continue;
    if (text.length && !text.some((t) => (/^\d+$/.test(t) ? String(r.plz || "").startsWith(t) : `${r.ort} ${r.name} ${r.strasse}`.toLowerCase().includes(t)))) continue;
    out.push({ r, s, star: s.c === "g" && sfsAttr(r) });
  }
  if (ui.st === "bald") out.sort((a, b) => (a.s.freiAb || "").localeCompare(b.s.freiAb || "") || (b.star - a.star));
  else out.sort((a, b) => (b.star - a.star) || (a.r.letzter_kontakt || "").localeCompare(b.r.letzter_kontakt || "") || String(a.r.plz).localeCompare(String(b.r.plz)));
  return out;
}

const sfsOnlyDetailRow = (r) => `<tr class="near-detail sfo-detail"><td colspan="7"><div class="near-box"><table class="sfs-table">${sfsExtrasRows(r)}</table></div></td></tr>`;

function sfsOnlyTable() {
  const list = sfsOnlyList(), ui = state.sfOnlyUi, so = state.sfOnly;
  state.sfOnlyVisible = list;
  $("#summary").innerHTML = `<b>${list.length}</b> Accounts nur in Salesforce · ${so.rows.length} von ${so.total} Accounts ohne passenden Betrieb in der Firmensuche (abgeglichen in ${so.kreise} Kreisen)`;
  const rows = list.slice(0, ui.limit).map(({ r, s, star }) => `<tr>
    <td><button class="sfs-dot ${s.c}${star ? " star" : ""}" title="${esc(s.txt)}" disabled style="opacity:1;cursor:default">S${star ? "<i>★</i>" : ""}</button></td>
    <td class="name">${esc(r.name)}<div class="sub">${esc(r.status || "")}${r.sperre ? " · Kontaktsperre" : ""}</div></td>
    <td>${esc(r.plz)} ${esc(r.ort)}<div class="sub">${esc(r.strasse)}${r._ags ? " · " + esc(kreisName(r._ags)) : ""}</div></td>
    <td>${s.ohne ? "<b>ohne</b>" : r.letzter_kontakt ? `<b>${esc(fmtDate(r.letzter_kontakt))}</b>` : `<span class="sub">${esc(s.txt)}</span>`}${s.offen ? `<div class="sub">offene Aufgabe ${esc(r.offen.join(", "))}</div>` : ""}</td>
    <td>${sfsAttr(r) ? `<b>${esc(sfsAttrTxt(r))}</b>` : `<span class="sub">–</span>`}</td>
    <td>${esc(r.owner || "")}</td>
    <td>${(r.opps_liste?.length || r.kontakte_liste?.length) ? `<button class="ib" data-sfo="${esc(r.id || r.url)}">${state.openSfo.has(r.id || r.url) ? "▾" : "▸"} Opp. &amp; Kontakte</button> ` : ""}${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">In Salesforce öffnen ↗</a>` : ""}</td></tr>`
    + (state.openSfo.has(r.id || r.url) ? sfsOnlyDetailRow(r) : "")).join("");
  $("#sfo-table").innerHTML = list.length
    ? `<div class="table-wrap"><table><thead><tr><th>S</th><th>Firma</th><th>PLZ / Ort</th><th>Letzter Kontakt</th><th>Potenzial</th><th>Inhaber</th><th></th></tr></thead><tbody>${rows}</tbody></table>${list.length > ui.limit ? `<div class="more"><button id="sfo-more">Weitere 300 anzeigen (${list.length - ui.limit} übrig)</button></div>` : ""}</div>`
    : `<p class="small">Keine Accounts mit diesem Filter.</p>`;
}

function sfsOnlyRender() {
  if (typeof updateMap === "function") updateMap([]);
  if (!state.sfOnly) {
    $("#summary").textContent = "";
    $("#results").innerHTML = state.sfOnlyErr ? `<p class="small">Noch nicht möglich: ${esc(state.sfOnlyErr)}</p>` : "";
    if (!state.sfOnlyBusy) sfsOnlyLoad();
    return;
  }
  const ui = state.sfOnlyUi;
  if (!$("#sfo-table")) {
    $("#results").innerHTML = `<div class="sfo-bar"><button id="sfo-csv">CSV-Export</button></div><div id="sfo-table"></div>`;
  }
  const sel = $("#sfo-kreis");
  if (sel && sel.options.length <= 1) {  // Kreise wie in der Firmensuche, nach Regierungsbezirk
    const groups = {};
    for (const k of state.meta.kreise) (groups[k.bezirk] ||= []).push(k);
    for (const [bezirk, kreise] of Object.entries(groups)) {
      const og = document.createElement("optgroup");
      og.label = bezirk;
      for (const k of kreise) og.append(new Option(k.name, k.ags));
      sel.append(og);
    }
    sel.value = ui.kreis;
  }
  sfsOnlyTable();
}

document.addEventListener("input", (e) => {
  if (e.target.id === "sfo-text") { state.sfOnlyUi.text = e.target.value; state.sfOnlyUi.limit = 300; if (state.sfOnly) sfsOnlyTable(); }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "sfo-st") { state.sfOnlyUi.st = e.target.value; state.sfOnlyUi.limit = 300; if (state.sfOnly) sfsOnlyTable(); }
  if (e.target.id === "sfo-kreis") { state.sfOnlyUi.kreis = e.target.value; state.sfOnlyUi.limit = 300; if (state.sfOnly) sfsOnlyTable(); }
});
document.addEventListener("click", (e) => {
  const sb = e.target.closest("[data-sfo]");
  if (sb) {  // Zeile direkt auf- oder zuklappen, ohne die Liste neu aufzubauen (sonst springt die Seite nach oben)
    const id = sb.dataset.sfo, tr = sb.closest("tr"), isOpen = state.openSfo.has(id);
    if (isOpen) {
      state.openSfo.delete(id);
      if (tr.nextElementSibling?.classList.contains("sfo-detail")) tr.nextElementSibling.remove();
    } else {
      const r = (state.sfOnlyVisible || []).map((x) => x.r).find((x) => (x.id || x.url) === id);
      if (r) { state.openSfo.add(id); tr.insertAdjacentHTML("afterend", sfsOnlyDetailRow(r)); }
    }
    sb.innerHTML = `${state.openSfo.has(id) ? "▾" : "▸"} Opp. &amp; Kontakte`;
    return;
  }
  if (e.target.closest("#sfo-more")) { state.sfOnlyUi.limit += 300; sfsOnlyTable(); }
  if (e.target.closest("#sfo-reload")) { state.sfOnly = null; sfsOnlyLoad(true); }
  if (e.target.closest("#sfo-csv")) {
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = (state.sfOnlyVisible || []).map(({ r, s, star }) => [r.name, r.plz, r.ort, r.strasse, r.status, s.txt + (star ? " ★" : ""), r.letzter_kontakt || (s.ohne ? "ohne" : ""), r.opps ?? "", r.vg ?? "", r.owner || "", r.url || ""]);
    const head = ["Firma", "PLZ", "Ort", "Straße", "Firmenstatus", "Frei", "Letzter Kontakt", "Opportunities", "Vertriebsgesellschaften", "Inhaber", "Link"];
    download(`nur_in_salesforce_${new Date().toISOString().slice(0, 10)}.csv`, "\ufeff" + [head, ...rows].map((r) => r.map(q).join(";")).join("\r\n"), "text/csv;charset=utf-8");
  }
});
