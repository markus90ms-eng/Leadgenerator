"use strict";

const messeDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" });
const messeDate = new Intl.DateTimeFormat("de-DE", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});
const messeMonth = new Intl.DateTimeFormat("de-DE", {
  month: "long", year: "numeric", timeZone: "UTC",
});
let messeEvents = null;
let messeLoading = false;

function initMessen() {
  $("#messe-text").addEventListener("input", renderMessen);
  $("#messe-city").addEventListener("change", renderMessen);
  $("#messe-type").addEventListener("change", renderMessen);
}

async function loadMessen() {
  if (messeLoading) return;
  messeLoading = true;
  try {
    const data = await getJson("messen.json");
    messeEvents = data.sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name, "de"));
    for (const city of [...new Set(messeEvents.map((e) => e.city))].sort((a, b) => a.localeCompare(b, "de"))) {
      $("#messe-city").append(new Option(city, city));
    }
  } catch {
    if (state.tab === "messen") {
      $("#summary").textContent = "Messekalender Baden-Württemberg";
      $("#results").innerHTML = '<div class="empty">Die Messetermine konnten nicht geladen werden. <button id="messe-retry">Erneut laden</button></div>';
      $("#messe-retry").onclick = renderMessen;
    }
  } finally {
    messeLoading = false;
  }
  if (messeEvents && state.tab === "messen") renderMessen();
}

function renderMessen() {
  if (!messeEvents) {
    $("#summary").textContent = "Messekalender Baden-Württemberg";
    $("#results").innerHTML = '<div class="empty">Messetermine werden geladen …</div>';
    loadMessen();
    return;
  }
  const today = messeDay.format(new Date());
  const text = $("#messe-text").value.trim().toLocaleLowerCase("de");
  const city = $("#messe-city").value;
  const careerOnly = $("#messe-type").value === "career";
  const rows = messeEvents.filter((e) => e.end >= today && (!city || e.city === city) && (!careerOnly || e.career)
    && `${e.name} ${e.city} ${e.topic}`.toLocaleLowerCase("de").includes(text));
  $("#summary").innerHTML = `<b>Messekalender Baden-Württemberg</b> · ${rows.length} ${rows.length === 1 ? "Termin" : "Termine"}`;
  if (!rows.length) {
    $("#results").innerHTML = '<div class="empty">Keine kommenden Messen für diese Auswahl.</div>';
    return;
  }
  const grouped = new Map();
  for (const event of rows) {
    const month = event.start.slice(0, 7);
    if (!grouped.has(month)) grouped.set(month, []);
    grouped.get(month).push(event);
  }
  $("#results").innerHTML = [...grouped].map(([month, events]) => `<section class="messe-month">
    <h2>${messeMonth.format(new Date(`${month}-01`))}</h2>
    <ul>${events.map((event) => `<li class="messe-event">
      <div class="messe-date">${messeDate.formatRange(new Date(event.start), new Date(event.end))}</div>
      <div><h3>${esc(event.name)}</h3><span>${esc(event.city)} · ${esc(event.topic)}</span></div>
      ${event.exhibitors ? `<a class="messe-exhibitors" href="${esc(event.exhibitors)}" target="_blank" rel="noopener" aria-label="Aussteller für ${esc(event.name)}">Aussteller ↗</a>` : ""}
      <a class="messe-organizer" href="${esc(event.url)}" target="_blank" rel="noopener" aria-label="Veranstalter für ${esc(event.name)}">Zum Veranstalter ↗</a>
    </li>`).join("")}</ul>
  </section>`).join("");
}
