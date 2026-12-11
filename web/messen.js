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

const exhibitorLoads = new Map();

async function toggleMesseExhibitors(button) {
  const panel = document.getElementById(button.getAttribute("aria-controls"));
  const opening = panel.hidden;
  panel.hidden = !opening;
  button.setAttribute("aria-expanded", String(opening));
  if (!opening || panel.dataset.loaded) return;

  const key = button.dataset.exhibitorToggle;
  panel.textContent = "Aussteller werden geladen …";
  if (!exhibitorLoads.has(key)) exhibitorLoads.set(key, getJson(`aussteller/${key}.json`));
  try {
    const data = await exhibitorLoads.get(key);
    if (panel.dataset.loaded) return;
    panel.innerHTML = `<p class="messe-exhibitor-caption">${data.rows.length} Einträge · ${esc(data.note)}</p>
      <input type="search" class="messe-exhibitor-search" aria-label="Ausstellerliste durchsuchen" placeholder="Aussteller, Ort oder Stand">
      <div class="messe-exhibitor-table" tabindex="0" role="region" aria-label="Ausstellerliste">
        <table>
          <thead><tr><th>Aussteller</th><th>Geschäftsadresse / Firmenort</th><th>Messestand</th><th>Link</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>`;
    const search = panel.querySelector(".messe-exhibitor-search");
    const body = panel.querySelector("tbody");
    const renderRows = () => {
      const term = search.value.trim().toLocaleLowerCase("de");
      const rows = data.rows.filter((row) => [row.name, row.address, row.location, row.stand].join(" ")
        .toLocaleLowerCase("de").includes(term));
      body.innerHTML = rows.map((row) => `<tr>
        <td>${esc(row.name)}</td>
        <td>${esc(row.address || row.location || "–")}</td>
        <td>${esc(row.stand || "–")}</td>
        <td>${row.website ? `<a href="${esc(row.website)}" target="_blank" rel="noopener">Website ↗</a>` : ""}${row.profile ? ` <a href="${esc(row.profile)}" target="_blank" rel="noopener">Quelle ↗</a>` : ""}</td>
      </tr>`).join("") || '<tr><td colspan="4">Keine passenden Aussteller.</td></tr>';
    };
    search.addEventListener("input", renderRows);
    renderRows();
    panel.dataset.loaded = "1";
  } catch {
    exhibitorLoads.delete(key);
    panel.textContent = "Aussteller konnten nicht geladen werden. Erneut aufklappen oder das Veranstalterverzeichnis öffnen.";
  }
}

function initMessen() {
  $("#messe-text").addEventListener("input", renderMessen);
  $("#messe-city").addEventListener("change", renderMessen);
  $("#messe-type").addEventListener("change", renderMessen);
  $("#results").addEventListener("click", (event) => {
    const button = event.target.closest("[data-exhibitor-toggle]");
    if (button) toggleMesseExhibitors(button);
  });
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
      ${event.exhibitors ? `<div class="messe-exhibitor-actions">
        <a class="messe-exhibitors" href="${esc(event.exhibitors)}" target="_blank" rel="noopener" aria-label="Aussteller für ${esc(event.name)}">Aussteller ↗</a>
        ${event.exhibitorList ? `<button class="messe-exhibitor-toggle" type="button" aria-label="Ausstellerliste für ${esc(event.name)}" aria-expanded="false" aria-controls="aussteller-${esc(event.exhibitorList)}" data-exhibitor-toggle="${esc(event.exhibitorList)}"></button>` : ""}
      </div>` : ""}
      <a class="messe-organizer" href="${esc(event.url)}" target="_blank" rel="noopener" aria-label="Veranstalter für ${esc(event.name)}">Zum Veranstalter ↗</a>
      ${event.exhibitorList ? `<div class="messe-exhibitor-panel" id="aussteller-${esc(event.exhibitorList)}" hidden></div>` : ""}
    </li>`).join("")}</ul>
  </section>`).join("");
}
