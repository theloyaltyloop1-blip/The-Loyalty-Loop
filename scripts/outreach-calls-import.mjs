#!/usr/bin/env node
// Imports the phone Call list shops into the online table `outreach_calls`
// (migration 20261201120000_outreach_calls.sql). Lead data goes into the
// database only: nothing is written to the repo, and only counts are printed.
//
// Run from the main project folder (where marketing/london-leads lives, untracked):
//
//   node scripts/outreach-calls-import.mjs            dry run: prints counts, writes nothing
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/outreach-calls-import.mjs --apply
//
// Options: --root <project folder> (default: current folder).
// Keeps independent shops with a phone number in Merton, Wandsworth, Kingston upon
// Thames, Richmond upon Thames and Sutton, and drops any shop with a rival loyalty
// app set. Safe to run twice: only the shop details are updated, so call outcomes
// and notes already saved are never touched. The rules that change over time
// (do-not-contact, stopped, already emailed) are applied live by the admin page.

import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const ROOT = path.resolve(args.includes("--root") ? args[args.indexOf("--root") + 1] : process.cwd());
const FILE = path.join(ROOT, "marketing", "london-leads", "leads.csv");
const BOROUGHS = ["Merton", "Wandsworth", "Kingston upon Thames", "Richmond upon Thames", "Sutton"];

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((v) => v !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v !== "")) rows.push(row);
  if (!rows.length) return [];
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim().replace(/^﻿/, ""), (r[i] ?? "").trim()])));
}
const splitEmails = (s) => String(s || "").split(/[;,\s]+/).map((x) => x.trim().toLowerCase()).filter((x) => x.includes("@"));
function phoneKey(p) {
  let d = String(p || "").replace(/\D/g, "");
  if (d.startsWith("44")) d = "0" + d.slice(2);
  return d.length >= 9 && d.length <= 15 ? d : "";
}

if (!fs.existsSync(FILE)) throw new Error(`Not found: ${FILE}. Run from the main project folder or pass --root.`);
const all = parseCsv(fs.readFileSync(FILE, "utf8"));
const counts = { total: all.length, notSouthWest: 0, noPhone: 0, chain: 0, rivalApp: 0, duplicatePhone: 0 };
const seen = new Set();
const rows = [];
for (const r of all) {
  if (!BOROUGHS.includes(r.borough)) { counts.notSouthWest++; continue; }
  const id = phoneKey(r.phone);
  if (!id) { counts.noPhone++; continue; }
  if (r.size && r.size !== "independent") { counts.chain++; continue; }
  if (r.rival_app) { counts.rivalApp++; continue; }
  if (seen.has(id)) { counts.duplicatePhone++; continue; }
  seen.add(id);
  const emails = splitEmails(r.email);
  rows.push({
    id, name: r.name, category: r.category, address: r.address, phone: r.phone, borough: r.borough,
    rating: r.google_rating || "", reviews: Number(r.review_count) || 0, website: r.website || "",
    existing_loyalty: r.existing_loyalty || "unknown", email: emails[0] || "", all_emails: emails,
  });
}
console.log(`${APPLY ? "APPLY" : "DRY RUN (nothing written)"} from ${ROOT}`);
console.log(`  leads.csv rows ${counts.total}; left out: ${counts.notSouthWest} outside the five boroughs, ${counts.noPhone} no phone, ${counts.chain} chains, ${counts.rivalApp} rival app, ${counts.duplicatePhone} duplicate phone`);
console.log(`  to import: ${rows.length}`);
if (!APPLY) process.exit(0);

const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for --apply.");
for (let i = 0; i < rows.length; i += 200) {
  const res = await fetch(`${URL_}/rest/v1/outreach_calls?on_conflict=id`, {
    method: "POST",
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows.slice(i, i + 200)),
  });
  if (!res.ok) throw new Error(`outreach_calls: ${res.status} ${(await res.text()).slice(0, 300)}`);
}
console.log(`Done. ${rows.length} shops are on the call list.`);
