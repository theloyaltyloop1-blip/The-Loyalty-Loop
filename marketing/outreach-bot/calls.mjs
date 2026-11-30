// Call list: phone outreach to South West London shops. Nothing here sends anything.
// Built from marketing/london-leads/leads.csv; outcomes are saved in state.json under "calls".

import fs from "node:fs";
import path from "node:path";
import {
  DIR, CFG, blockedSet, excludedSet, leadsPath, loadState, saveState, logEvent, londonDate, readCsv, splitEmails, stopLead, csvCell,
} from "./lib.mjs";

export const CALL_BOROUGHS = ["Merton", "Wandsworth", "Kingston upon Thames", "Richmond upon Thames", "Sutton"];
export const CALL_OUTCOMES = {
  "not-called": "Not called", "no-answer": "No answer", callback: "Call back", interested: "Interested",
  "not-interested": "Not interested", "wrong-number": "Wrong number",
};
export const CALL_PITCH = "A free digital stamp card for your shop. Customers scan with their phone, you see who comes back, and it takes ten minutes to set up with no extra hardware.";
const LEADS_FILE = "../london-leads/leads.csv";

// UK numbers written any way ("+44 20 8809 5155", "020 8809 5155") give the same key.
export function phoneKey(p) {
  let d = String(p || "").replace(/\D/g, "");
  if (d.startsWith("44")) d = "0" + d.slice(2);
  return d.length >= 9 ? d : "";
}

// "36, 38 Fulham Palace Rd, London W6 9PH" -> "Fulham Palace Rd"
export function streetOf(address) {
  const PC = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i;
  const segs = String(address || "").split(",").map((x) => {
    const t = x.trim();
    const bare = t.replace(PC, "").trim();
    // a part that is only a town / "London" / "Greater London" (with or without the postcode) is not the street
    return !bare || /^(london|greater.*)$/i.test(bare) || (PC.test(t) && !/\d/.test(bare)) ? "" : bare;
  }).filter((x) => x && !/^\d+[a-z]?$/i.test(x) && !/^\d+(st|nd|rd|th) floor$/i.test(x));
  // the part that starts with a house number is the street; otherwise the last remaining part
  let st = segs.find((x) => /^\d/.test(x)) ?? segs[segs.length - 1] ?? "";
  let prev;
  do {
    prev = st;
    st = st.replace(/^(unit|flat|suite|shop|ground floor|first floor|basement)\s+\w+\s+/i, "")
      .replace(/^\d+[a-z]?(\s*[-–/&]\s*\d+[a-z]?)?\.?\s+(?=\D)/i, "");
  } while (st !== prev);
  st = st.replace(/\./g, "").replace(/\s+/g, " ").trim();
  // same street written two ways ("GARRATT LANE" / "Garratt Ln") groups together
  st = st.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\bRoad\b/g, "Rd").replace(/\bLane\b/g, "Ln").replace(/\bStreet\b/g, "St").replace(/\bAvenue\b/g, "Ave");
  return st || "Unknown street";
}

// cafes first, then barbers/salons, then bakeries, then the rest
const tierOf = (cat) => (/coffee|caf/i.test(cat) ? 0 : /barber|hair|nail|beauty|brow|lash/i.test(cat) ? 1 : /bakery|dessert|bubble/i.test(cat) ? 2 : 3);

export function buildCallList(state = loadState()) {
  const all = readCsv(leadsPath(LEADS_FILE));
  const blocked = blockedSet();
  const emailed = excludedSet();
  const emailedNames = new Set();
  for (const f of CFG.exclude) for (const r of readCsv(f)) {
    if (r.ShopName) emailedNames.add(`${r.ShopName.toLowerCase()}|${(r.Borough || "").toLowerCase()}`);
  }
  // Each row is counted under the first rule that removes it, in this order.
  const counts = { total: all.length, notSouthWest: 0, noPhone: 0, chain: 0, rivalApp: 0, doNotContact: 0, alreadyEmailed: 0, duplicatePhone: 0, kept: 0 };
  const seen = new Set();
  const out = [];
  for (const r of all) {
    if (!CALL_BOROUGHS.includes(r.borough)) { counts.notSouthWest++; continue; }
    const key = phoneKey(r.phone);
    if (!key) { counts.noPhone++; continue; }
    if (r.size && r.size !== "independent") { counts.chain++; continue; }
    if (r.rival_app) { counts.rivalApp++; continue; }
    const emails = splitEmails(r.email);
    const call = state.calls[key];
    // a shop marked "Not interested" on this list stays visible, so the outcome can be seen or changed
    if (call?.outcome !== "not-interested" && emails.some((x) => blocked.has(x) || state.leads[x]?.stopped)) { counts.doNotContact++; continue; }
    if (emails.some((x) => emailed.has(x) || state.leads[x]?.steps?.length) || emailedNames.has(`${r.name.toLowerCase()}|${r.borough.toLowerCase()}`)) { counts.alreadyEmailed++; continue; }
    if (seen.has(key)) { counts.duplicatePhone++; continue; }
    seen.add(key);
    out.push({
      id: key, name: r.name, category: r.category, tier: tierOf(r.category), address: r.address, street: streetOf(r.address),
      phone: r.phone, tel: r.phone.replace(/[^\d+]/g, ""), borough: r.borough, rating: r.google_rating, reviews: Number(r.review_count) || 0,
      website: r.website, existingLoyalty: r.existing_loyalty || "unknown", email: emails[0] || "",
      outcome: call?.outcome || "not-called", callbackDate: call?.callbackDate || "", notes: call?.notes || "", calledAt: call?.calledAt || "",
    });
  }
  counts.kept = out.length;
  // tier first; inside a tier the streets holding the most-reviewed shop first; inside a street, most reviews first
  const top = {};
  for (const x of out) { const k = `${x.tier}|${x.borough}|${x.street}`; top[k] = Math.max(top[k] || 0, x.reviews); }
  out.sort((a, b) => a.tier - b.tier
    || top[`${b.tier}|${b.borough}|${b.street}`] - top[`${a.tier}|${a.borough}|${a.street}`]
    || a.borough.localeCompare(b.borough) || a.street.localeCompare(b.street) || b.reviews - a.reviews);
  const today = londonDate();
  const callsToday = Object.values(state.calls).filter((c) => c.calledAt && londonDate(new Date(c.calledAt)) === today).length;
  return { rows: out, counts, callsToday };
}

export function callScript() {
  return fs.readFileSync(path.join(DIR, "templates", "call-script.txt"), "utf8").replace("{{pitch}}", CALL_PITCH);
}

export function setCallOutcome({ id, outcome, callbackDate, notes }) {
  if (!(outcome in CALL_OUTCOMES)) throw new Error("Unknown outcome");
  const row = buildCallList().rows.find((r) => r.id === id);
  if (!row) throw new Error("That shop is not on the call list");
  if (outcome === "callback" && !/^\d{4}-\d{2}-\d{2}$/.test(callbackDate || "")) throw new Error("Pick a date to call back");
  let dnc = false;
  if (outcome === "not-interested" && row.email) {
    const st = loadState();
    if (!st.leads[row.email]) { st.leads[row.email] = { shop: row.name, steps: [], stopped: null }; saveState(st); }
    dnc = stopLead(row.email, "Not interested (phone call)").dnc;
  }
  const state = loadState();
  const prev = state.calls[id] || {};
  const c = { ...prev, outcome, callbackDate: outcome === "callback" ? callbackDate : "", notes: String(notes ?? prev.notes ?? "").slice(0, 2000), name: row.name };
  if (outcome === "not-called") c.calledAt = "";
  else if (outcome !== prev.outcome) c.calledAt = new Date().toISOString();
  state.calls[id] = c;
  if (outcome !== prev.outcome) logEvent(state, "call", `Call: ${row.name} → ${CALL_OUTCOMES[outcome]}${dnc ? " (added to do-not-contact)" : ""}`);
  saveState(state);
  return { ...c, dnc, noEmailOnFile: outcome === "not-interested" && !row.email };
}

export function setCallNotes(id, notes) {
  if (!buildCallList().rows.some((r) => r.id === id)) throw new Error("That shop is not on the call list");
  const state = loadState();
  state.calls[id] = { outcome: "not-called", callbackDate: "", calledAt: "", ...state.calls[id], notes: String(notes ?? "").slice(0, 2000) };
  saveState(state);
  return { ok: true };
}

export function callListCsv() {
  const { rows } = buildCallList();
  const cols = ["name", "category", "address", "street", "phone", "borough", "rating", "reviews", "website", "existingLoyalty", "outcome", "callbackDate", "notes"];
  const head = ["Name", "Category", "Address", "Street", "Phone", "Borough", "Google rating", "Review count", "Website", "Existing loyalty", "Outcome", "Call back on", "Notes"];
  const cell = (v) => csvCell(String(v ?? "").replace(/[\r\n]+/g, " "));
  return [head.join(","), ...rows.map((r) => cols.map((c) => cell(c === "outcome" ? CALL_OUTCOMES[r[c]] : r[c])).join(","))].join("\r\n") + "\r\n";
}
