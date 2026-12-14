"use strict";

// ---------- Statistik: Anrufe und Ergebnisse aus dem Status-Verlauf der Pipeline ----------
// Gezählt werden Termin, Angebot, Nicht erreicht, Später anrufen, Kunde und Kein Interesse. „Kunde“ ist nie ein Anruf (nur Ergebnis).
// Ungeeignet, Kollege dran und Zentrale entscheidet fließen nicht ein.
const STAT_STATUS = new Set(["termin", "angebot", "nicht_erreicht", "spaeter", "kunde", "kein_interesse"]);
const REACHED_FROM = new Set(["", "neu", "nicht_erreicht", "spaeter"]); // vorher nicht (oder nur vertröstet) im Gespräch -> dieser Schritt war ein Anruf

const dayOf = (iso) => new Date(iso).toLocaleDateString("sv-SE");
const STATS_START = "2026-12-14"; // ab diesem Tag wird gezählt (ältere Einträge bleiben außen vor)

function statPeriods() {
  const now = new Date();
  const today = now.toLocaleDateString("sv-SE");
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  return [
    ["Heute", today],
    ["Diese Woche", monday.toLocaleDateString("sv-SE")],
    ["Dieser Monat", today.slice(0, 8) + "01"],
    ["Gesamt", ""],
  ];
}

// Alle zählbaren Ereignisse: {day, s, key, call}
function statEvents() {
  const events = [];
  for (const [key, p] of Object.entries(state.pipeline)) {
    let prev = "";
    for (const h of p.hist || []) {
      if (STAT_STATUS.has(h.s) && dayOf(h.d) >= STATS_START) {
        events.push({ day: dayOf(h.d), s: h.s, key, call: h.s !== "kunde" && (h.s === "nicht_erreicht" || REACHED_FROM.has(prev)) });
      }
      prev = h.s;
    }
  }
  return events;
}

function statCounts(events, from) {
  const ev = events.filter((e) => e.day >= from);
  const count = (s) => ev.filter((e) => e.s === s).length;
  const calls = ev.filter((e) => e.call).length;
  const notReached = count("nicht_erreicht");
  // Leads, die im Zeitraum angerufen wurden: was ist aus ihnen geworden (auch später)?
  const keys = new Set(ev.filter((e) => e.call).map((e) => e.key));
  const since = from > STATS_START ? from : STATS_START;
  const reached = (s) => [...keys].filter((k) => (state.pipeline[k]?.hist || []).some((h) => h.s === s && dayOf(h.d) >= since)).length;
  return { calls, notReached, talks: calls - notReached, leads: keys.size,
    spaeter: count("spaeter"), termin: count("termin"), angebot: count("angebot"), kunde: count("kunde"), kein: count("kein_interesse"),
    fTermin: reached("termin"), fAngebot: reached("angebot"), fKunde: reached("kunde"), fKein: reached("kein_interesse") };
}

function renderStats() {
  const events = statEvents();
  const periods = statPeriods();
  const data = periods.map(([, from]) => statCounts(events, from));
  const pct = (a, b) => (b ? ` <span class="st-pct">${Math.round((100 * a) / b)} %</span>` : "");
  const row = (label, f, hint = "", cls = "") =>
    `<tr class="${cls}"><th scope="row">${label}${hint ? `<div class="sub">${hint}</div>` : ""}</th>${data.map((d) => `<td>${f(d)}</td>`).join("")}</tr>`;
  $("#summary").innerHTML = `<b>Statistik</b> · aus deinem Status-Verlauf in „Meine Pipeline“ (ohne Ungeeignet, Kollege dran, Zentrale entscheidet)`;
  if (!events.length) {
    $("#results").innerHTML = `<div class="empty">Die Statistik zählt ab dem ${STATS_START.slice(8, 10)}.${STATS_START.slice(5, 7)}.${STATS_START.slice(0, 4)}. Noch keine Anrufe erfasst. Sobald du in der Firmensuche oder Pipeline einen Status setzt
      (Termin, Angebot, Nicht erreicht, Später anrufen, Kunde, Kein Interesse), erscheint er hier.</div>`;
    return;
  }
  // Anrufe je Tag, letzte 30 Tage
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    if (d.toLocaleDateString("sv-SE") >= STATS_START) days.push(d.toLocaleDateString("sv-SE"));
  }
  const perDay = Object.fromEntries(days.map((d) => [d, { calls: 0, ok: 0 }]));
  for (const e of events) {
    if (perDay[e.day] && e.call) {
      perDay[e.day].calls++;
      if (e.s !== "nicht_erreicht") perDay[e.day].ok++;
    }
  }
  const max = Math.max(1, ...Object.values(perDay).map((v) => v.calls));
  const bars = days.map((d) => {
    const v = perDay[d];
    const we = [0, 6].includes(new Date(d).getDay());
    return `<div class="st-bar${we ? " we" : ""}" title="${d.slice(8, 10)}.${d.slice(5, 7)}.: ${v.calls} Anrufe, davon ${v.ok} erreicht">
      <span class="st-fill" style="height:${(100 * v.calls) / max}%"><span class="st-ok" style="height:${v.calls ? (100 * v.ok) / v.calls : 0}%"></span></span>
      <small>${d.slice(8, 10)}</small></div>`;
  }).join("");

  $("#results").innerHTML = `<div class="stats">
    <div class="st-cards">${periods.map(([label], i) => `<div class="st-card"><div class="st-label">${label}</div>
      <div class="st-big">${data[i].calls}</div><div class="sub">Anrufe · ${data[i].talks} erreicht</div></div>`).join("")}</div>

    <h3>Anrufe je Tag (letzte 30 Tage, ab ${STATS_START.slice(8, 10)}.${STATS_START.slice(5, 7)}.)</h3>
    <div class="st-chart">${bars}</div>
    <div class="st-legend"><span class="st-key ok"></span> erreicht <span class="st-key"></span> nicht erreicht</div>

    <h3>Was ist passiert?</h3>
    <div class="table-wrap"><table class="st-table">
      <thead><tr><th></th>${periods.map(([label]) => `<th>${label}</th>`).join("")}</tr></thead>
      <tbody>
        ${row("☎ Anrufe", (d) => `<b>${d.calls}</b>`, "jeder Anrufversuch")}
        ${row("Nicht erreicht", (d) => d.notReached + pct(d.notReached, d.calls))}
        ${row("Erreicht", (d) => d.talks + pct(d.talks, d.calls))}
        ${row("🔁 Später nochmal anrufen", (d) => d.spaeter, "erreicht, Rückruf gewünscht")}
        ${row("📅 Termine vereinbart", (d) => d.termin)}
        ${row("📄 Angebote abgegeben", (d) => d.angebot)}
        ${row("✅ Aufträge (Kunde)", (d) => `<b>${d.kunde}</b>`, "", "st-win")}
        ${row("✖ Kein Interesse", (d) => d.kein)}
      </tbody></table></div>

    <h3>Was ist aus den angerufenen Betrieben geworden?</h3>
    <p class="sub">Betriebe, die im Zeitraum angerufen wurden – und wie viele davon (bis heute) einen Termin, ein Angebot oder einen Auftrag ergeben haben.</p>
    <div class="table-wrap"><table class="st-table">
      <thead><tr><th></th>${periods.map(([label]) => `<th>${label}</th>`).join("")}</tr></thead>
      <tbody>
        ${row("Angerufene Betriebe", (d) => `<b>${d.leads}</b>`)}
        ${row("→ Termin", (d) => d.fTermin + pct(d.fTermin, d.leads))}
        ${row("→ Angebot", (d) => d.fAngebot + pct(d.fAngebot, d.leads))}
        ${row("→ Auftrag", (d) => `<b>${d.fKunde}</b>` + pct(d.fKunde, d.leads), "", "st-win")}
        ${row("→ Kein Interesse", (d) => d.fKein + pct(d.fKein, d.leads))}
      </tbody></table></div>
    <p class="sub">Gezählt ab ${STATS_START.slice(8, 10)}.${STATS_START.slice(5, 7)}.${STATS_START.slice(0, 4)}; ältere Pipeline-Einträge zählen nicht mit.</p>
  </div>`;
}
