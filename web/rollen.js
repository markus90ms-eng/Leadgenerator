"use strict";
// Rollen: Hinter der Cloudflare-Anmeldung kennt die Seite die E-Mail des Nutzers.
// Inhaber (config.json, erzeugt aus dem GitHub-Secret OWNER_EMAILS) sehen alles; Kollegen sehen
// nur die Firmensuche – ohne Status/Notizen, Salesforce, Sicherung, Abgleich und CSV-Export.
// Ohne Anmeldung (z. B. bisherige Adresse) bleibt alles wie gewohnt.

const ROLE = { kind: "owner", email: "", name: "Markus Schultheiß" };
const isColleague = () => ROLE.kind === "kollege";

// "max.muster@firma.de" -> "Max Muster" (für Pitch und Mail-Signatur der Kollegen)
function nameFromEmail(email) {
  const local = (String(email).split("@")[0] || "").replace(/\d+/g, " ");
  const parts = local.split(/[._\-\s]+/).filter((p) => p.length > 1);
  return parts.length >= 2 ? parts.map((p) => p[0].toUpperCase() + p.slice(1).toLowerCase()).join(" ") : "";
}

async function detectRole() {
  let ident = null, cfg = null;
  try {
    const r = await fetch("/cdn-cgi/access/get-identity", { cache: "no-store", credentials: "include" });
    if (r.ok) ident = await r.json();
  } catch (_) { /* nicht hinter Cloudflare Access */ }
  if (!ident?.email) return;
  try { cfg = await (await fetch("config.json", { cache: "no-store" })).json(); } catch (_) { /* keine Inhaber-Liste */ }
  const owners = String(cfg?.owners || "").toLowerCase().split(/[,;\s]+/).filter(Boolean);
  ROLE.email = ident.email;
  if (!owners.length || owners.includes(ident.email.toLowerCase())) return; // Inhaber: alles
  ROLE.kind = "kollege";
  ROLE.name = ident.name || nameFromEmail(ident.email) || "[dein Name]";
  document.body.classList.add("kollege");
  const mark = document.createElement("div");
  mark.className = "user-mark";
  mark.textContent = `Angemeldet: ${ident.email}`;
  document.body.append(mark);
}
