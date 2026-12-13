"use strict";
// Abgleich Handy <-> PC über einen PRIVATEN GitHub-Speicher (Repository) des Nutzers.
// Abgeglichen werden Eigene Leads und Meine Pipeline (Status, Notizen, Ansprechpartner).
// Zugangsschlüssel und Daten bleiben im Browser und im privaten Speicher – nie auf der
// öffentlichen Seite. Konflikte: pro Eintrag gewinnt die jüngere Änderung; Löschungen
// werden als "gelöscht am" vermerkt, damit sie nicht vom anderen Gerät zurückkommen.

const SYNC_FILES = { pipeline: "leadgenerator/pipeline.json", eigene: "leadgenerator/eigene.json" };
const SYNC = { cfg: load("sync", null), busy: false, again: false, timer: null, applying: false, lastPull: 0, error: "" };
const syncApi = () => load("syncApi", "") || "https://api.github.com";

// ---------- Löschvermerke ---------------------------------------------------
function syncDeleted() {
  const d = load("deleted", {});
  return { pipeline: d.pipeline || {}, eigene: d.eigene || {} };
}

function markDeleted(kind, id) {
  if (!id) return;
  const d = syncDeleted();
  d[kind][id] = new Date().toISOString();
  store("deleted", d);
}

// Nach einer Änderung kurz warten und dann abgleichen (mehrere Änderungen = ein Abgleich)
function syncSoon() {
  if (!SYNC.cfg || SYNC.applying) return;
  clearTimeout(SYNC.timer);
  SYNC.timer = setTimeout(syncNow, 2500);
}

// ---------- GitHub-Zugriff ------------------------------------------------
async function ghCall(path, opt = {}) {
  const r = await fetch(`${syncApi()}/repos/${SYNC.cfg.repo}${path}`, {
    ...opt,
    cache: "no-store",
    headers: { Authorization: `Bearer ${SYNC.cfg.token}`, Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28", ...(opt.body ? { "Content-Type": "application/json" } : {}) },
  });
  if (r.status === 404 && opt.allow404) return null;
  if (!r.ok) {
    const err = new Error(r.status === 401 ? "Zugangsschlüssel ungültig oder abgelaufen"
      : r.status === 403 ? "Zugangsschlüssel hat keine Berechtigung für diesen Speicher"
      : r.status === 404 ? "Speicher nicht gefunden (Name prüfen, Schlüssel muss Zugriff darauf haben)"
      : `GitHub antwortet mit Fehler ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return r.json();
}

const b64ToText = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
function textToB64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function ghRead(path) {
  const meta = await ghCall(`/contents/${path}`, { allow404: true });
  if (!meta) return { data: null, sha: null };
  // Dateien über 1 MB liefert die Inhalts-Schnittstelle ohne Inhalt -> über den Blob holen
  const b64 = meta.content && meta.encoding === "base64" ? meta.content : (await ghCall(`/git/blobs/${meta.sha}`)).content;
  return { data: JSON.parse(b64ToText(b64)), sha: meta.sha };
}

const ghWrite = (path, data, sha) => ghCall(`/contents/${path}`, {
  method: "PUT",
  body: JSON.stringify({ message: `Abgleich ${new Date().toISOString()}`, content: textToB64(JSON.stringify(data)), ...(sha ? { sha } : {}) }),
});

// ---------- Zusammenführen ------------------------------------------------
const entryTime = (e) => Date.parse(e?.updated || e?.created || 0) || 0;

function mergeKind(local, localDel, remote) {
  const del = { ...(remote?.deleted || {}) };
  for (const [id, t] of Object.entries(localDel)) if (!del[id] || t > del[id]) del[id] = t;
  const items = {}, theirs = remote?.items || {};
  for (const id of new Set([...Object.keys(local), ...Object.keys(theirs)])) {
    const a = local[id], b = theirs[id];
    const pick = !a ? b : !b ? a : entryTime(b) > entryTime(a) ? b : a;
    if (del[id] && Date.parse(del[id]) >= entryTime(pick)) continue;
    items[id] = pick;
  }
  // Löschvermerke nach 120 Tagen vergessen
  const cutoff = new Date(Date.now() - 120 * 864e5).toISOString();
  for (const id of Object.keys(del)) if (del[id] < cutoff) delete del[id];
  return { items, deleted: del };
}

// ---------- Abgleich ------------------------------------------------------
async function syncNow() {
  if (!SYNC.cfg) return;
  if (SYNC.busy) { SYNC.again = true; return; }
  SYNC.busy = true;
  syncStatus("Gleiche ab …");
  try {
    const dels = syncDeleted();
    const local = { pipeline: state.pipeline, eigene: state.eigene };
    const result = {};
    for (const kind of ["pipeline", "eigene"]) {
      for (let attempt = 0; ; attempt++) {
        const { data, sha } = await ghRead(SYNC_FILES[kind]);
        const merged = mergeKind(local[kind], dels[kind], data);
        result[kind] = merged;
        if (data && JSON.stringify(data.items) === JSON.stringify(merged.items)
          && JSON.stringify(data.deleted || {}) === JSON.stringify(merged.deleted)) break;
        try {
          await ghWrite(SYNC_FILES[kind], { version: 1, updated: new Date().toISOString(), ...merged }, sha);
          break;
        } catch (e) {
          if (attempt < 3 && (e.status === 409 || e.status === 422)) continue; // anderes Gerät war schneller
          throw e;
        }
      }
    }
    syncApply(result);
    SYNC.error = "";
    SYNC.lastPull = Date.now();
    store("syncLast", new Date().toISOString());
  } catch (e) {
    SYNC.error = e.message || String(e);
  } finally {
    SYNC.busy = false;
    syncStatus();
    if (SYNC.again) { SYNC.again = false; syncSoon(); }
  }
}

function syncApply(result) {
  const before = JSON.stringify([state.pipeline, state.eigene]);
  // Während des Übernehmens nicht erneut abgleichen
  SYNC.applying = true;
  try {
    // Einträge, die sich während des Abgleichs lokal geändert haben, nicht überschreiben
    for (const kind of ["pipeline", "eigene"]) {
      const cur = state[kind];
      for (const [id, e] of Object.entries(cur)) {
        const m = result[kind].items[id];
        if (m && entryTime(e) > entryTime(m)) result[kind].items[id] = e;
      }
    }
    // Löschungen, die während des Abgleichs dazukamen, gelten weiter
    const now = syncDeleted();
    for (const kind of ["pipeline", "eigene"]) {
      for (const [id, t] of Object.entries(now[kind])) {
        const d = result[kind].deleted;
        if (!d[id] || t > d[id]) d[id] = t;
        const it = result[kind].items[id];
        if (it && Date.parse(d[id]) >= entryTime(it)) delete result[kind].items[id];
      }
    }
    state.pipeline = migratePipeline(result.pipeline.items);
    state.eigene = result.eigene.items;
    store("pipeline", state.pipeline);
    storeEigene();
    store("deleted", { pipeline: result.pipeline.deleted, eigene: result.eigene.deleted });
  } finally {
    SYNC.applying = false;
  }
  if (JSON.stringify([state.pipeline, state.eigene]) !== before) {
    updatePipeBadge();
    if (state.tab === "eigene" && !document.body.classList.contains("app")) ensureOwnKreise().then(() => render());
    else render();
  }
}

// ---------- Einstellungen in der Filterleiste --------------------------------
function syncStatus(text) {
  const el = $("#sync-status");
  if (!el) return;
  const connected = !!SYNC.cfg;
  $("#sync-form").hidden = connected;
  $("#sync-actions").hidden = !connected;
  if (text) { el.textContent = text; el.className = "stand"; return; }
  if (!connected) { el.textContent = "Nicht verbunden"; el.className = "stand"; return; }
  if (SYNC.error) { el.textContent = "Abgleich fehlgeschlagen: " + SYNC.error; el.className = "stand bad"; return; }
  const last = load("syncLast", "");
  el.textContent = `Verbunden mit ${SYNC.cfg.repo}` + (last ? ` · abgeglichen ${new Date(last).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "")
    + ` · ${Object.keys(state.eigene).length} eigene Leads, ${Object.keys(state.pipeline).length} in der Pipeline`;
  el.className = "stand ok";
}

async function syncConnect() {
  const repo = $("#sync-repo").value.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$|\/$/g, "");
  const token = $("#sync-token").value.trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return syncStatus("Speicher bitte als Konto/Name angeben, z. B. markus90ms-eng/leadgenerator-daten");
  if (!token) return syncStatus("Bitte den Zugangsschlüssel eintragen.");
  SYNC.cfg = { repo, token };
  syncStatus("Prüfe den Speicher …");
  try {
    const info = await ghCall("");
    if (!info.private) throw new Error("Der Speicher ist öffentlich. Bitte nur einen privaten Speicher verwenden.");
    if (info.permissions && !info.permissions.push) throw new Error("Der Schlüssel darf in diesen Speicher nicht schreiben.");
  } catch (e) {
    SYNC.cfg = null;
    SYNC.error = "";
    return syncStatus("Verbinden nicht möglich: " + e.message);
  }
  store("sync", SYNC.cfg);
  $("#sync-token").value = "";
  await syncNow();
}

function syncDisconnect() {
  if (!confirm("Abgleich auf diesem Gerät trennen? Deine Daten bleiben auf diesem Gerät und im Speicher erhalten.")) return;
  SYNC.cfg = null;
  SYNC.error = "";
  store("sync", null);
  syncStatus();
}

document.addEventListener("click", (e) => {
  if (e.target.closest("#sync-connect")) { e.preventDefault(); syncConnect(); }
  if (e.target.closest("#sync-now")) { e.preventDefault(); syncNow(); }
  if (e.target.closest("#sync-off")) { e.preventDefault(); syncDisconnect(); }
  if (e.target.closest("#sync-help")) { e.preventDefault(); $("#sync-steps").hidden = !$("#sync-steps").hidden; }
});
// Beim Öffnen und beim Zurückkehren zur Seite (z. B. App wieder im Vordergrund) abgleichen
window.addEventListener("load", () => { syncStatus(); if (SYNC.cfg) syncNow(); });
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && SYNC.cfg && Date.now() - SYNC.lastPull > 20000) syncNow();
});
