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
  // Nächtlich aktualisierte Liste (mit Kontaktdaten) zuerst, sonst die mitgelieferte
  if (!exhibitorLoads.has(key)) exhibitorLoads.set(key, getJson(`data/aussteller/${key}.json`).catch(() => getJson(`aussteller/${key}.json`)));
  try {
    const data = await exhibitorLoads.get(key);
    if (panel.dataset.loaded) return;
    panel.innerHTML = `<p class="messe-exhibitor-caption">${data.rows.length} Einträge · ${esc(data.note)}</p>
      <input type="search" class="messe-exhibitor-search" aria-label="Ausstellerliste durchsuchen" placeholder="Aussteller, Ort oder Stand">
      <div class="messe-exhibitor-table" tabindex="0" role="region" aria-label="Ausstellerliste">
        <table>
          <thead><tr><th>Aussteller</th><th>Geschäftsadresse / Firmenort</th><th>Messestand</th><th class="messe-lead-col"><span class="sr-only">Wie in der Firmensuche zeigen</span></th></tr></thead>
          <tbody></tbody>
        </table>
      </div>`;
    const search = panel.querySelector(".messe-exhibitor-search");
    const body = panel.querySelector("tbody");
    const renderRows = () => {
      const term = search.value.trim().toLocaleLowerCase("de");
      const rows = data.rows.filter((row) => [row.name, row.address, row.location, row.stand, row.about].join(" ")
        .toLocaleLowerCase("de").includes(term));
      body.innerHTML = rows.map((row) => `<tr>
        <td>${esc(row.name)}</td>
        <td>${esc(row.address || row.location || "–")}</td>
        <td>${esc(row.stand || "–")}</td>
        <td class="messe-lead-col"><button type="button" class="messe-lead-btn" data-exhibitor-lead="${data.rows.indexOf(row)}"
          aria-expanded="false" title="Wie in der Firmensuche zeigen: Score, Kontakt, Pitch, Status">▸</button></td>
      </tr>`).join("") || '<tr><td colspan="4">Keine passenden Aussteller.</td></tr>';
    };
    search.addEventListener("input", renderRows);
    body.addEventListener("click", (e) => {
      const b = e.target.closest("[data-exhibitor-lead]");
      if (b) toggleExhibitorLead(b, data.rows[+b.dataset.exhibitorLead], key, button.closest(".messe-event"));
    });
    renderRows();
    panel.dataset.loaded = "1";
  } catch {
    exhibitorLoads.delete(key);
    panel.textContent = "Aussteller konnten nicht geladen werden. Erneut aufklappen oder das Veranstalterverzeichnis öffnen.";
  }
}

// ---------- Aussteller wie in der Firmensuche zeigen ----------------------
// Zuordnung zur Firmensuche nur bei Website-Treffer oder Name + gleicher PLZ.
const messeLeadCache = new Map();
const LEAD_COLS = ["Score", "Betrieb", "Branche", "Adresse", "Kontakt", "Aktionen", "Status / Notiz", "Ströer im Umkreis"];

async function ensureKreisLoaded(ags) {
  if (!state.kreisData[ags]) {
    const companies = await getJson(`data/kreis/${ags}.json`);
    for (const l of companies.leads) l.kreis = ags;
    state.kreisData[ags] = companies;
  }
  if (!state.stroeerData[ags]) {
    state.stroeerData[ags] = await getJson(`data/stroeer/${ags}.json`).catch(() => ({ items: [] }));
    state.nearIndex = null;
  }
}

async function exhibitorLead(row, key, idx, eventEl) {
  // Stabile ID über den Namen: gleiche Firma auf mehreren Messen = ein Pipeline-Eintrag
  const id = "messe:" + row.name.toLocaleLowerCase("de").replace(/[^a-z0-9äöüß]+/g, "-").replace(/^-|-$/g, "");
  if (messeLeadCache.has(id)) return messeLeadCache.get(id);
  const meta = await getSearchMeta();
  const where = row.address || row.location || "";
  const plz = where.match(/\b(\d{5})\b/)?.[1] || "";
  const inGermany = !row.location || /Deutschland/.test(row.location);
  const ags = inGermany ? meta.plz?.[plz]?.[0] || "" : "";
  // Domains der Messe selbst (Ausstellerprofil) sagen nichts über die Firma
  const own = new Set([...eventEl.querySelectorAll("a[href]")].map((a) => normDomain(a.href)));
  const domains = [row.website, row.profile].map((u) => normDomain(u || "")).filter((d) => d && !own.has(d));
  let lead = null;
  if (ags) {
    await loadShards([ags]);
    const hit = findCandidates(searchIndex, { phones: [], domains, emails: [], names: [row.name], plz, kreis: ags, address: where }, row.name)
      .find((c) => c.kreis === ags && (c.why.includes("Website") || (c.why.includes("Name") && c.why.includes("PLZ"))));
    if (hit) {
      await ensureKreisLoaded(ags);
      const found = state.kreisData[ags].leads.find((l) => l.id === hit.id);
      // Lücken mit den Angaben aus dem Ausstellerverzeichnis füllen
      if (found) lead = { ...found, phone: found.phone || row.phone, email: found.email || row.email, website: found.website || row.website,
        ws: found.ws?.imp?.gf || !row.gf ? found.ws : { ...found.ws, imp: { ...found.ws?.imp, gf: row.gf } } };
    }
  }
  const city = where.replace(/,?\s*Deutschland$/, "").replace(/^\d{5}\s*/, "").trim();
  const result = lead ? { lead, found: true } : { found: false, lead: {
    id, name: row.name, kind: [row.about, row.stand && "Stand " + row.stand].filter(Boolean).join(" · ") || "Aussteller",
    category: "", kreis: ags, address: row.address || where, city, phone: row.phone || "", email: row.email || "",
    website: row.website || (domains[0] ? "https://" + domains[0] : ""), source_link: row.profile || "",
    ...(row.gf ? { ws: { imp: { gf: row.gf } } } : {}) } };
  result.bw = inGermany && /^(6[89]|7\d|8[89]|97)/.test(plz);
  messeLeadCache.set(id, result);
  return result;
}

async function toggleExhibitorLead(button, row, key, eventEl) {
  const tr = button.closest("tr");
  const next = tr.nextElementSibling;
  if (next?.classList.contains("messe-lead-row")) {
    next.remove();
    button.setAttribute("aria-expanded", "false");
    return;
  }
  button.setAttribute("aria-expanded", "true");
  const detail = document.createElement("tr");
  detail.className = "messe-lead-row";
  detail.innerHTML = `<td colspan="4"><p class="sub">Wird mit der Firmensuche abgeglichen …</p></td>`;
  tr.after(detail);
  try {
    const { lead, found, bw } = await exhibitorLead(row, key, +button.dataset.exhibitorLead, eventEl);
    const draw = () => {
      const l = enrich(lead, monthsAgo(12));
      const note = found
        ? `✓ In der Firmensuche gefunden · ${esc(kreisName(l.kreis))}`
        : bw ? `Nicht sicher in der Firmensuche gefunden – Angaben aus dem Ausstellerverzeichnis${l.kreis ? ` (${esc(kreisName(l.kreis))})` : ""}`
          : "Firmensitz außerhalb Baden-Württembergs – Angaben aus dem Ausstellerverzeichnis";
      detail.innerHTML = `<td colspan="4"><div class="messe-lead-box"><p class="messe-lead-note">${note}</p>
        <div class="table-wrap"><table><thead><tr>${LEAD_COLS.map((c) => `<th>${c}</th>`).join("")}</tr></thead>
        <tbody>${rowHtml(l)}${state.openNear.has(l.id) && l.near?.count ? nearDetailHtml(l, LEAD_COLS.length) : ""}</tbody></table></div></div></td>`;
      bindLeadActions(detail, { [l.id]: l }, draw);
    };
    draw();
  } catch {
    detail.innerHTML = `<td colspan="4"><p class="sub">Abgleich fehlgeschlagen – bitte erneut aufklappen.</p></td>`;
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
