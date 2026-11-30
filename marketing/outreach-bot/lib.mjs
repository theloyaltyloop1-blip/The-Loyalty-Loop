// Shared engine for the outreach bot: leads, sequence state, templates, sending.
// Used by bot.mjs (command line) and server.mjs (dashboard + auto-send).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DIR = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(DIR, "..", "..");
const ENV_FILE = path.join(DIR, ".env");
const STATE_FILE = path.join(DIR, "state.json");
const SETTINGS_FILE = path.join(DIR, "settings.json");
export const DAY = 86_400_000;

export const STEPS = [
  { key: "pain", label: "Email 1 · pain points", file: "email-1-pain.txt" },
  { key: "features", label: "Email 2 · features", file: "email-2-features.txt" },
  { key: "story", label: "Email 3 · your story", file: "email-3-story.txt" },
];

// ---------- config (.env) ----------
export let CFG;
export function loadConfig() {
  const fileEnv = {};
  if (fs.existsSync(ENV_FILE)) {
    for (const line of fs.readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/);
      if (m) fileEnv[m[1]] = m[2].trim();
    }
  }
  const env = (k, d = "") => String(fileEnv[k] ?? process.env[k] ?? d).trim();
  CFG = {
    smtpHost: env("SMTP_HOST"),
    smtpPort: Number(env("SMTP_PORT", "465")),
    smtpUser: env("SMTP_USER"),
    smtpPass: env("SMTP_PASS"),
    senderName: env("SENDER_NAME", "Zahi Hussain"),
    fromEmail: env("FROM_EMAIL"),
    bookingLink: env("BOOKING_LINK", "https://calendly.com/the-loyalty-loop1/15min"),
    signupLink: env("SIGNUP_LINK", "https://www.the-loyalty-loop.com/signup/owner"),
    website: env("WEBSITE", "https://www.the-loyalty-loop.com"),
    dailyLimit: Number(env("DAILY_LIMIT", "25")),
    minDelay: Number(env("MIN_DELAY_SECONDS", "90")),
    maxDelay: Number(env("MAX_DELAY_SECONDS", "240")),
    gaps: env("FOLLOWUP_GAP_DAYS", "3,4").split(",").map(Number),
    dnc: path.resolve(ROOT, env("DO_NOT_CONTACT", "marketing/london-leads/outreach/do-not-contact.csv")),
    exclude: env("EXCLUDE_FILES").split(",").map((s) => s.trim()).filter(Boolean).map((f) => path.resolve(ROOT, f)),
  };
  return CFG;
}
loadConfig();

export const smtpReady = () =>
  Boolean(CFG.smtpHost && CFG.smtpUser && CFG.smtpPass && CFG.fromEmail && !/^you@/.test(CFG.fromEmail));

// Update keys in .env, keeping comments and other lines.
export function writeEnv(updates) {
  let text = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, "utf8")
    : fs.readFileSync(path.join(DIR, ".env.example"), "utf8");
  for (const [k, v] of Object.entries(updates)) {
    const clean = String(v).replace(/[\r\n]/g, "").trim();
    const re = new RegExp(`^${k}=.*$`, "m");
    text = re.test(text) ? text.replace(re, () => `${k}=${clean}`) : `${text.trimEnd()}\n${k}=${clean}\n`;
  }
  fs.writeFileSync(ENV_FILE, text);
  loadConfig();
}

// ---------- settings (dashboard choices) ----------
const DEFAULT_SETTINGS = {
  autoSend: false,
  leadsFile: "../london-leads/email-ok.csv",
  startHour: 9,
  endHour: 16,
  weekdaysOnly: true,
  linkedinAngle: "pain",
  linkedinDailyLimit: 20,
  instagramLeadsFile: "../london-leads/leads.csv",
  instagramDailyLimit: 20,
};
export function loadSettings() {
  const s = fs.existsSync(SETTINGS_FILE) ? JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8")) : {};
  return { ...DEFAULT_SETTINGS, ...s };
}
export function saveSettings(s) {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ ...loadSettings(), ...s }, null, 2));
  return loadSettings();
}

// ---------- csv ----------
export function parseCsv(text) {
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
export const readCsv = (f) => (fs.existsSync(f) ? parseCsv(fs.readFileSync(f, "utf8")) : []);
export const csvCell = (v) => (/[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export const norm = (e) => String(e || "").trim().toLowerCase();
const pick = (r, ...keys) => { for (const k of keys) if (r[k]) return r[k]; return ""; };
export const splitEmails =(s) => String(s || "").split(/[;,\s]+/).map(norm).filter((x) => x.includes("@"));

// ---------- state ----------
export function loadState() {
  const s = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : {};
  return { leads: {}, linkedin: {}, instagram: {}, calls: {}, log: [], ...s };
}
export function saveState(s) {
  s.log = (s.log || []).slice(-300);
  fs.writeFileSync(STATE_FILE, JSON.stringify(s, null, 2));
}
export function logEvent(state, type, text) {
  state.log.push({ at: new Date().toISOString(), type, text });
}

// ---------- time (London) ----------
export const londonDate = (d = new Date()) => d.toLocaleDateString("en-GB", { timeZone: "Europe/London" });
export function londonClock(d = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", hour: "numeric", hour12: false, weekday: "short",
  }).formatToParts(d).map((p) => [p.type, p.value]));
  return { hour: Number(parts.hour) % 24, weekday: parts.weekday };
}
export const sentToday = (state) => Object.values(state.leads).flatMap((l) => l.steps)
  .filter((s) => londonDate(new Date(s.sentAt)) === londonDate()).length;

// ---------- leads ----------
function toLead(r) {
  const raw = pick(r, "Email", "email");
  const all = splitEmails(raw);
  const owner = pick(r, "FirstName", "decision_maker");
  return {
    email: all[0] || "",
    allEmails: all,
    shop: pick(r, "ShopName", "name", "Name"),
    firstName: owner.split(/\s+/)[0] || "",
    shopType: (pick(r, "ShopType", "sub_type", "category") || "shop").toLowerCase(),
    area: pick(r, "Area", "borough", "Borough") || "London",
    linkedin: pick(r, "LinkedIn", "linkedin"),
    emailOk: r.email_ok === undefined ? true : r.email_ok.toLowerCase() === "yes",
  };
}
export function leadsPath(file) { return path.resolve(DIR, file); }
export function loadLeads(file) {
  const f = leadsPath(file);
  if (!fs.existsSync(f)) throw new Error(`Leads file not found: ${f}`);
  const seen = new Set();
  return readCsv(f).map(toLead).filter((l) => l.email && !seen.has(l.email) && seen.add(l.email));
}
function emailSet(files) {
  const s = new Set();
  for (const f of files) for (const r of readCsv(f)) for (const x of splitEmails(pick(r, "Email", "email"))) s.add(x);
  return s;
}
export const blockedSet = () => emailSet([CFG.dnc]);
export const excludedSet = () => emailSet(CFG.exclude);

// Which step is due for this lead now (0-2), or null.
export function dueStep(entry, now = Date.now()) {
  const n = entry?.steps.length ?? 0;
  if (n >= STEPS.length) return null;
  if (n === 0) return 0;
  return now - new Date(entry.steps[n - 1].sentAt).getTime() >= CFG.gaps[n - 1] * DAY ? n : null;
}
export function nextDueAt(entry) {
  const n = entry?.steps.length ?? 0;
  if (!n || n >= STEPS.length) return null;
  return new Date(new Date(entry.steps[n - 1].sentAt).getTime() + CFG.gaps[n - 1] * DAY).toISOString();
}

// Every lead with its status, plus the ordered send queue.
export function buildBoard(leadsFile, state = loadState(), now = Date.now()) {
  const leads = loadLeads(leadsFile);
  const blocked = blockedSet();
  const excluded = excludedSet();
  const rows = [];
  const queue = [];
  for (const l of leads) {
    const e = state.leads[l.email];
    let status, step = null;
    if (l.allEmails.some((x) => blocked.has(x))) status = "do-not-contact";
    else if (!l.emailOk) status = "no-consent";
    else if (e?.stopped) status = "stopped";
    else if (!e && l.allEmails.some((x) => excluded.has(x))) status = "emailed-before";
    else {
      step = dueStep(e, now);
      if (step !== null) { status = "due"; queue.push({ lead: l, step }); }
      else status = e && e.steps.length >= STEPS.length ? "finished" : "waiting";
    }
    rows.push({
      ...l,
      status,
      dueStep: step,
      stepsSent: e?.steps.map((s) => ({ step: s.step, sentAt: s.sentAt })) ?? [],
      stopped: e?.stopped ?? null,
      nextDueAt: status === "waiting" ? nextDueAt(e) : null,
      linkedin: { ...(state.linkedin[l.email] || {}), url: l.linkedin },
    });
  }
  queue.sort((a, b) => b.step - a.step); // follow-ups before new leads
  return { rows, queue };
}

// ---------- templates ----------
export function vars(l) {
  return {
    ShopName: l.shop,
    ShopType: l.shopType,
    Area: l.area,
    FirstName: l.firstName,
    FirstNameOrThere: l.firstName || "there",
    Greeting: l.firstName ? `Hi ${l.firstName},` : `Hi ${l.shop} team,`,
    BookingLink: CFG.bookingLink,
    SignupLink: CFG.signupLink,
    Website: CFG.website,
    SenderName: CFG.senderName,
  };
}
export const fill = (t, v) => t.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in v ? v[k] : m));

export function render(stepIdx, lead) {
  const raw = fs.readFileSync(path.join(DIR, "templates", STEPS[stepIdx].file), "utf8");
  const [first, ...rest] = raw.split(/\r?\n/);
  return {
    subject: fill(first.replace(/^Subject:\s*/i, ""), vars(lead)),
    text: fill(rest.join("\n").trim(), vars(lead)) + "\n",
  };
}
export function problems(msg) {
  const p = [];
  if (/\[EDIT/i.test(msg.text)) p.push("template still has an [EDIT ...] placeholder");
  const left = (msg.subject + msg.text).match(/\{\{\w+\}\}/g);
  if (left) p.push(`unfilled ${[...new Set(left)].join(" ")}`);
  return p;
}
export function linkedinTexts(lead, angle) {
  const all = JSON.parse(fs.readFileSync(path.join(DIR, "templates", "linkedin.json"), "utf8"));
  const tpl = all[angle] || all.pain;
  return { connect: fill(tpl.connect, vars(lead)), message: fill(tpl.message, vars(lead)) };
}

// ---------- sending ----------
export async function makeTransport() {
  if (!smtpReady()) throw new Error("Email account not set up yet (Settings → Email account).");
  const nodemailer = (await import("nodemailer")).default;
  return nodemailer.createTransport({
    host: CFG.smtpHost,
    port: CFG.smtpPort,
    secure: CFG.smtpPort === 465,
    auth: { user: CFG.smtpUser, pass: CFG.smtpPass },
  });
}

// Sends one sequence step and records it. Re-checks blocks right before sending.
export async function sendStep(tx, lead, step) {
  const state = loadState();
  if (blockedSet().has(lead.email) || state.leads[lead.email]?.stopped) return { skipped: "stopped" };
  if (dueStep(state.leads[lead.email]) !== step) return { skipped: "no longer due" };
  const msg = render(step, lead);
  const bad = problems(msg);
  if (bad.length) throw new Error(`${STEPS[step].file}: ${bad.join("; ")}`);
  const entry = state.leads[lead.email] ?? (state.leads[lead.email] = { shop: lead.shop, steps: [], stopped: null });
  const first = entry.steps[0]?.messageId;
  const info = await tx.sendMail({
    from: `"${CFG.senderName}" <${CFG.fromEmail}>`,
    to: lead.email,
    subject: msg.subject,
    text: msg.text,
    ...(first ? { inReplyTo: first, references: [first] } : {}),
    headers: { "List-Unsubscribe": `<mailto:${CFG.fromEmail}?subject=unsubscribe>` },
  });
  entry.steps.push({ step: STEPS[step].key, sentAt: new Date().toISOString(), messageId: info.messageId });
  logEvent(state, "sent", `${STEPS[step].label} → ${lead.shop} (${lead.email})`);
  saveState(state);
  return { sent: true };
}

export function stopLead(email, reason = "Replied") {
  email = norm(email);
  const state = loadState();
  const e = state.leads[email] ?? (state.leads[email] = { shop: "", steps: [], stopped: null });
  e.stopped = { reason, at: new Date().toISOString() };
  let dnc = false;
  if (/\bno\b|unsub|declin|not interested/i.test(reason) && !blockedSet().has(email)) {
    const exists = fs.existsSync(CFG.dnc);
    fs.appendFileSync(CFG.dnc, (exists ? "" : "Email,ShopName,Reason,Date\n") +
      [email, e.shop, reason, new Date().toISOString().slice(0, 10)].map(csvCell).join(",") + "\n");
    dnc = true;
  }
  logEvent(state, "stopped", `${email}: ${reason}${dnc ? " (added to do-not-contact)" : ""}`);
  saveState(state);
  return { dnc };
}
export function resumeLead(email) {
  email = norm(email);
  const state = loadState();
  if (state.leads[email]) state.leads[email].stopped = null;
  logEvent(state, "resumed", email);
  saveState(state);
}

// ---------- instagram ----------
const REVIEWERS_FILE = path.join(DIR, "reviewers.csv");

export function igHandle(v) {
  const m = String(v || "").trim().match(/(?:instagram\.com\/)?@?([A-Za-z0-9._]{1,30})\/?(?:\?.*)?$/);
  return m && !/^(p|reel|explore|stories)$/i.test(m[1]) ? m[1].toLowerCase() : "";
}

// Shops with an Instagram account. Ltd companies can be DMed cold; others need checking first (PECR).
export function loadInstagramShops(file) {
  const blocked = blockedSet();
  const seen = new Set();
  const out = [];
  for (const r of readCsv(leadsPath(file))) {
    const handle = igHandle(r.instagram || r.Instagram);
    if (!handle || seen.has(handle)) continue;
    seen.add(handle);
    const emails = splitEmails(pick(r, "Email", "email"));
    if (emails.some((x) => blocked.has(x))) continue;
    const entity = (r.legal_entity || "").toLowerCase();
    out.push({
      handle,
      shop: pick(r, "ShopName", "name", "Name"),
      shopType: (pick(r, "ShopType", "sub_type", "category") || "shop").toLowerCase(),
      area: pick(r, "Area", "borough", "Borough") || "London",
      email: emails[0] || "",
      company: entity === "ltd" || entity === "plc" || entity === "llp",
      entity: entity || "not checked",
      companyNumber: r.company_number || "",
    });
  }
  return out;
}

export function loadReviewers() {
  return readCsv(REVIEWERS_FILE).map((r) => ({
    handle: igHandle(r.Handle), name: r.Name || "", area: r.Area || "", liked: r.Liked || "", added: r.Added || "",
  })).filter((r) => r.handle);
}
function saveReviewers(list) {
  fs.writeFileSync(REVIEWERS_FILE, "Handle,Name,Area,Liked,Added\n" +
    list.map((r) => [r.handle, r.name, r.area, r.liked, r.added].map((v) => csvCell(v ?? "")).join(",")).join("\n") + (list.length ? "\n" : ""));
}
// Adds new handles or updates existing ones. Returns how many were new.
export function upsertReviewers(items) {
  const list = loadReviewers();
  let added = 0;
  for (const it of items) {
    const handle = igHandle(it.handle);
    if (!handle) continue;
    const clean = (s) => String(s ?? "").replace(/[\r\n]/g, " ").trim().slice(0, 200);
    const cur = list.find((r) => r.handle === handle);
    if (cur) { for (const k of ["name", "area", "liked"]) if (it[k] !== undefined) cur[k] = clean(it[k]); }
    else { list.push({ handle, name: clean(it.name), area: clean(it.area), liked: clean(it.liked), added: new Date().toISOString().slice(0, 10) }); added++; }
  }
  saveReviewers(list);
  return added;
}
export function removeReviewer(handle) {
  saveReviewers(loadReviewers().filter((r) => r.handle !== igHandle(handle)));
}

const hashPick = (key, arr) => arr[[...key].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % arr.length];
export function instagramTexts(kind, item) {
  const all = JSON.parse(fs.readFileSync(path.join(DIR, "templates", "instagram.json"), "utf8"));
  const t = all[kind];
  const v = {
    ...vars({ shop: item.shop || item.name || item.handle, shopType: item.shopType || "", area: item.area || "London", firstName: "" }),
    Name: item.name ? item.name.split(/\s+/)[0] : "there",
    Liked: item.liked || "your posts on London's independent spots",
  };
  const opener = Array.isArray(t.opener) ? hashPick(item.handle, t.opener) : t.opener;
  return { opener: fill(opener, v), followup: fill(t.followup, v), interested: fill(t.interested, v) };
}
