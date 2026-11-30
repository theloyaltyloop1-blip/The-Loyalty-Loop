#!/usr/bin/env node
// Outreach dashboard + auto-sender. Run: npm run dashboard, then open http://localhost:4747
// Only listens on this computer (127.0.0.1). Auto-send works while this window stays open.

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import {
  CFG, DIR, STEPS, buildBoard, linkedinTexts, loadConfig, loadSettings, loadState, logEvent,
  londonClock, makeTransport, norm, problems, render, resumeLead, saveSettings, saveState, sendStep,
  sentToday, smtpReady, stopLead, writeEnv,
  loadInstagramShops, loadReviewers, upsertReviewers, removeReviewer, instagramTexts, igHandle,
} from "./lib.mjs";
import { buildCallList, setCallOutcome, setCallNotes, callListCsv, callScript, CALL_OUTCOMES, CALL_PITCH } from "./calls.mjs";

const PORT = Number(process.env.PORT || 4747);
const TEMPLATE_FILES = STEPS.map((s) => s.file);

// ---------- auto-send ----------
const auto = { nextSendAt: 0, sending: false, lastError: null, failures: 0, lastTick: null };

function windowOpen(s, d = new Date()) {
  const { hour, weekday } = londonClock(d);
  if (s.weekdaysOnly && (weekday === "Sat" || weekday === "Sun")) return false;
  return hour >= s.startHour && hour < s.endHour;
}

async function sendNext({ force = false } = {}) {
  if (auto.sending) return { skipped: "already sending" };
  const s = loadSettings();
  const state = loadState();
  if (sentToday(state) >= CFG.dailyLimit) return { skipped: `daily limit of ${CFG.dailyLimit} reached` };
  const { queue } = buildBoard(s.leadsFile, state);
  if (!queue.length) return { skipped: "nobody is due an email right now" };
  const { lead, step } = queue[0];
  auto.sending = true;
  try {
    const tx = await makeTransport();
    const r = await sendStep(tx, lead, step);
    auto.failures = 0;
    auto.lastError = null;
    return { ...r, to: lead.shop, step: STEPS[step].label };
  } catch (e) {
    auto.failures++;
    auto.lastError = e.message;
    const st = loadState();
    logEvent(st, "error", `Sending to ${lead.email} failed: ${e.message}`);
    if (auto.failures >= 3 && s.autoSend) {
      saveSettings({ autoSend: false });
      logEvent(st, "paused", "Auto-send switched off after 3 failures in a row. Check Settings → Email account.");
    }
    saveState(st);
    if (force) throw e;
    return { error: e.message };
  } finally {
    auto.sending = false;
  }
}

async function tick() {
  auto.lastTick = new Date().toISOString();
  const s = loadSettings();
  if (!s.autoSend || !smtpReady() || !windowOpen(s) || Date.now() < auto.nextSendAt) return;
  const r = await sendNext();
  const gap = r.error ? 10 * 60 : CFG.minDelay + Math.random() * (CFG.maxDelay - CFG.minDelay);
  if (r.sent || r.error) auto.nextSendAt = Date.now() + gap * 1000;
}
setInterval(() => tick().catch((e) => { auto.lastError = e.message; }), 20_000);

function autoStatus() {
  const s = loadSettings();
  const state = loadState();
  let reason = null;
  if (!s.autoSend) reason = "Auto-send is off";
  else if (!smtpReady()) reason = "Email account not set up";
  else if (sentToday(state) >= CFG.dailyLimit) reason = "Today's limit reached, carries on tomorrow";
  else if (!windowOpen(s)) reason = `Outside sending hours (${s.startHour}:00–${s.endHour}:00${s.weekdaysOnly ? ", Mon–Fri" : ""}, London time)`;
  return {
    on: s.autoSend,
    active: !reason,
    reason,
    nextSendAt: !reason && auto.nextSendAt > Date.now() ? new Date(auto.nextSendAt).toISOString() : null,
    sending: auto.sending,
    lastError: auto.lastError,
  };
}

// ---------- api ----------
function overview() {
  const s = loadSettings();
  const state = loadState();
  let board = { rows: [], queue: [] }, leadsError = null;
  try { board = buildBoard(s.leadsFile, state); } catch (e) { leadsError = e.message; }
  const byStatus = {};
  for (const r of board.rows) byStatus[r.status] = (byStatus[r.status] || 0) + 1;
  const allSteps = Object.values(state.leads).flatMap((l) => l.steps);
  const stopped = Object.values(state.leads).filter((l) => l.stopped);
  const booked = stopped.filter((l) => /book|call|meet/i.test(l.stopped.reason)).length;
  const replied = stopped.length;
  const firstSent = allSteps.filter((x) => x.step === "pain").length;
  const li = Object.values(state.linkedin);
  const templateIssues = [];
  const sample = board.rows[0] || { shop: "Sample Shop", shopType: "café", area: "London", firstName: "", email: "x@y" };
  STEPS.forEach((st, i) => { const p = problems(render(i, sample)); if (p.length) templateIssues.push(`${st.label}: ${p.join("; ")}`); });
  return {
    settings: s,
    leadsError,
    smtp: { ready: smtpReady(), fromEmail: CFG.fromEmail, senderName: CFG.senderName, host: CFG.smtpHost, port: CFG.smtpPort, user: CFG.smtpUser, hasPass: Boolean(CFG.smtpPass) },
    limits: { daily: CFG.dailyLimit, sentToday: sentToday(state), minDelay: CFG.minDelay, maxDelay: CFG.maxDelay, gaps: CFG.gaps },
    auto: autoStatus(),
    stats: {
      leads: board.rows.length,
      due: board.queue.length,
      byStatus,
      emailsSent: allSteps.length,
      started: firstSent,
      replied,
      booked,
      replyRate: firstSent ? Math.round((replied / firstSent) * 100) : 0,
      bySteps: STEPS.map((st) => ({ label: st.label, count: allSteps.filter((x) => x.step === st.key).length })),
      instagram: {
        sent: Object.values(state.instagram).filter((x) => x.sent).length,
        replied: Object.values(state.instagram).filter((x) => x.replied).length,
      },
      linkedin: {
        requested: li.filter((x) => x.requested).length,
        accepted: li.filter((x) => x.accepted).length,
        messaged: li.filter((x) => x.messaged).length,
        today: li.filter((x) => x.requested && new Date(x.requested).toDateString() === new Date().toDateString()).length,
      },
    },
    nextUp: board.queue.slice(0, 5).map(({ lead, step }) => ({ shop: lead.shop, email: lead.email, step: STEPS[step].label })),
    templateIssues,
    log: state.log.slice(-60).reverse(),
    links: { booking: CFG.bookingLink, signup: CFG.signupLink },
  };
}

function leadFiles() {
  const base = path.resolve(DIR, "..");
  const out = [];
  const walk = (d, depth) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory() && depth < 2 && !/node_modules|by-borough|_pipeline/.test(f.name)) walk(p, depth + 1);
      else if (f.name.endsWith(".csv") && !/do-not-contact/.test(f.name)) {
        const head = fs.readFileSync(p, "utf8").split(/\r?\n/)[0].toLowerCase();
        if (/(^|,)email(,|$)/.test(head)) out.push(path.relative(DIR, p).replace(/\\/g, "/"));
      }
    }
  };
  walk(base, 0);
  return out;
}

function findLead(email) {
  const { rows } = buildBoard(loadSettings().leadsFile);
  const r = rows.find((x) => x.email === norm(email));
  if (!r) throw new Error("Lead not found in the current leads file");
  return r;
}

const routes = {
  "GET /api/overview": () => overview(),
  "GET /api/leads": () => {
    const { rows } = buildBoard(loadSettings().leadsFile);
    return { rows, steps: STEPS.map((s) => s.label) };
  },
  "GET /api/preview": (q) => {
    const lead = findLead(q.get("email"));
    const step = q.has("step") ? Number(q.get("step")) : (lead.dueStep ?? Math.min(lead.stepsSent.length, 2));
    const msg = render(step, lead);
    return { to: lead.email, step: STEPS[step].label, stepIndex: step, ...msg, problems: problems(msg) };
  },
  "GET /api/linkedin": () => {
    const s = loadSettings();
    const { rows } = buildBoard(s.leadsFile);
    return {
      angle: s.linkedinAngle,
      dailyLimit: s.linkedinDailyLimit,
      rows: rows.filter((r) => r.status !== "do-not-contact").map((r) => ({
        email: r.email, shop: r.shop, area: r.area, shopType: r.shopType, status: r.status, linkedin: r.linkedin,
        search: r.linkedin.url || `https://www.linkedin.com/search/results/all/?keywords=${encodeURIComponent(`${r.shop} ${r.area}`)}`,
        ...linkedinTexts(r, s.linkedinAngle),
      })),
    };
  },
  "GET /api/templates": () => ({
    files: Object.fromEntries(TEMPLATE_FILES.map((f) => [f, fs.readFileSync(path.join(DIR, "templates", f), "utf8")])),
    linkedin: fs.readFileSync(path.join(DIR, "templates", "linkedin.json"), "utf8"),
    instagram: fs.readFileSync(path.join(DIR, "templates", "instagram.json"), "utf8"),
  }),
  "GET /api/instagram": (q) => {
    const s = loadSettings();
    const st = loadState();
    const kind = q.get("kind") === "reviewers" ? "reviewers" : "shops";
    const items = kind === "shops" ? loadInstagramShops(s.instagramLeadsFile) : loadReviewers();
    const today = new Date().toDateString();
    return {
      kind,
      dailyLimit: s.instagramDailyLimit,
      sentToday: Object.values(st.instagram).filter((x) => x.sent && new Date(x.sent).toDateString() === today).length,
      rows: items.map((it) => ({ ...it, status: st.instagram[it.handle] || {}, ...instagramTexts(kind, it) })),
    };
  },
  "GET /api/calls": () => ({ ...buildCallList(), outcomes: CALL_OUTCOMES, pitch: CALL_PITCH, script: callScript() }),
  "GET /api/lead-files": () => ({ files: leadFiles() }),

  "POST /api/stop": (q, b) => stopLead(b.email, b.reason || "Replied"),
  "POST /api/resume": (q, b) => (resumeLead(b.email), { ok: true }),
  "POST /api/send-next": async () => sendNext({ force: true }),
  "POST /api/settings": (q, b) => {
    const allowed = {};
    if ("autoSend" in b) allowed.autoSend = Boolean(b.autoSend);
    if ("weekdaysOnly" in b) allowed.weekdaysOnly = Boolean(b.weekdaysOnly);
    for (const k of ["startHour", "endHour", "linkedinDailyLimit", "instagramDailyLimit"]) if (k in b) allowed[k] = Math.max(0, Math.min(/DailyLimit/.test(k) ? 100 : 24, Number(b[k]) || 0));
    if ("instagramLeadsFile" in b) {
      if (!leadFiles().includes(b.instagramLeadsFile)) throw new Error("Pick a leads file from the list");
      allowed.instagramLeadsFile = b.instagramLeadsFile;
    }
    if ("linkedinAngle" in b && ["pain", "features", "story"].includes(b.linkedinAngle)) allowed.linkedinAngle = b.linkedinAngle;
    if ("leadsFile" in b) {
      if (!leadFiles().includes(b.leadsFile)) throw new Error("Pick a leads file from the list");
      allowed.leadsFile = b.leadsFile;
    }
    if (allowed.autoSend && !smtpReady()) throw new Error("Set up the email account first (below).");
    const s = saveSettings(allowed);
    if ("autoSend" in allowed) {
      const st = loadState();
      logEvent(st, allowed.autoSend ? "auto-on" : "auto-off", allowed.autoSend ? "Auto-send switched on" : "Auto-send switched off");
      saveState(st);
      auto.failures = 0;
    }
    if ("dailyLimit" in b || "minDelay" in b || "maxDelay" in b) {
      writeEnv({
        DAILY_LIMIT: Math.max(1, Math.min(60, Number(b.dailyLimit) || CFG.dailyLimit)),
        MIN_DELAY_SECONDS: Math.max(30, Number(b.minDelay) || CFG.minDelay),
        MAX_DELAY_SECONDS: Math.max(Math.max(30, Number(b.minDelay) || CFG.minDelay), Number(b.maxDelay) || CFG.maxDelay),
      });
    }
    return s;
  },
  "POST /api/smtp": (q, b) => {
    const u = {
      SMTP_HOST: b.host, SMTP_PORT: b.port, SMTP_USER: b.user, FROM_EMAIL: b.fromEmail, SENDER_NAME: b.senderName,
    };
    if (b.pass) u.SMTP_PASS = String(b.pass).replace(/\s+/g, ""); // Google shows app passwords with spaces
    for (const [k, v] of Object.entries(u)) if (v === undefined || v === "") delete u[k];
    writeEnv(u);
    return { ready: smtpReady() };
  },
  "POST /api/shutdown": () => {
    const st = loadState();
    logEvent(st, "auto-off", "Bot stopped from the dashboard");
    saveState(st);
    setTimeout(() => process.exit(0), 300);
    return { ok: true };
  },
  "POST /api/test-smtp": async () => {
    const tx = await makeTransport();
    await tx.verify();
    return { ok: true, message: `Connected to ${CFG.smtpHost} as ${CFG.smtpUser}` };
  },
  "POST /api/test-email": async () => {
    const tx = await makeTransport();
    const sample = { shop: "Sample Café", shopType: "café", area: "Wimbledon", firstName: "", email: CFG.fromEmail };
    const msg = render(0, sample);
    await tx.sendMail({ from: `"${CFG.senderName}" <${CFG.fromEmail}>`, to: CFG.fromEmail, subject: `[TEST] ${msg.subject}`, text: msg.text });
    return { ok: true, message: `Test email sent to yourself (${CFG.fromEmail})` };
  },
  "POST /api/templates": (q, b) => {
    if (b.file === "instagram.json") {
      const parsed = JSON.parse(b.content);
      for (const a of ["shops", "reviewers"]) if (!parsed[a]?.opener || !parsed[a]?.followup || !parsed[a]?.interested) throw new Error(`instagram.json needs "${a}" with "opener", "followup" and "interested"`);
    } else if (b.file === "linkedin.json") {
      const parsed = JSON.parse(b.content);
      for (const a of ["pain", "features", "story"]) if (!parsed[a]?.connect || !parsed[a]?.message) throw new Error(`linkedin.json needs "${a}" with "connect" and "message"`);
    } else if (!TEMPLATE_FILES.includes(b.file)) throw new Error("Unknown template");
    else if (!/^Subject:/i.test(b.content)) throw new Error('The first line must start with "Subject:"');
    fs.writeFileSync(path.join(DIR, "templates", b.file), b.content.replace(/\r\n/g, "\n"));
    return { ok: true };
  },
  "POST /api/instagram/mark": (q, b) => {
    if (!["sent", "followedUp", "replied", "no"].includes(b.field)) throw new Error("bad field");
    const handle = igHandle(b.handle);
    if (!handle) throw new Error("bad handle");
    const st = loadState();
    const e = st.instagram[handle] ?? (st.instagram[handle] = {});
    e[b.field] = b.value ? new Date().toISOString() : null;
    if (b.value) logEvent(st, "instagram", `Instagram ${{ sent: "DM sent", followedUp: "follow-up sent", replied: "replied", no: "said no" }[b.field]}: @${handle}`);
    saveState(st);
    return e;
  },
  "POST /api/reviewers": (q, b) => {
    const items = Array.isArray(b.items) ? b.items.slice(0, 500) : [b];
    return { added: upsertReviewers(items), total: loadReviewers().length };
  },
  "POST /api/reviewers/remove": (q, b) => (removeReviewer(b.handle), { ok: true }),
  "POST /api/calls/outcome": (q, b) => setCallOutcome(b),
  "POST /api/calls/notes": (q, b) => setCallNotes(b.id, b.notes),
  "POST /api/linkedin/mark": (q, b) => {
    if (!["requested", "accepted", "messaged"].includes(b.field)) throw new Error("bad field");
    const st = loadState();
    const e = st.linkedin[norm(b.email)] ?? (st.linkedin[norm(b.email)] = {});
    e[b.field] = b.value ? new Date().toISOString() : null;
    if (b.value) logEvent(st, "linkedin", `LinkedIn ${b.field}: ${b.shop || b.email}`);
    saveState(st);
    return e;
  },
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const send = (code, body, type = "application/json") => {
    res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    res.end(type === "application/json" ? JSON.stringify(body) : body);
  };
  // Only answer requests addressed to this computer (blocks DNS-rebinding tricks).
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || "")) return send(403, { error: "forbidden" });
  try {
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      return send(200, fs.readFileSync(path.join(DIR, "dashboard.html"), "utf8"), "text/html; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/api/calls.csv") {
      res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="call-list.csv"', "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      return res.end("﻿" + callListCsv());
    }
    const handler = routes[`${req.method} ${url.pathname}`];
    if (!handler) return send(404, { error: "Not found" });
    let body = {};
    if (req.method === "POST") {
      // Custom header = the request came from the dashboard page, not another website.
      if (req.headers["x-outreach-dashboard"] !== "1") return send(403, { error: "forbidden" });
      const chunks = [];
      for await (const c of req) chunks.push(c);
      body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
    }
    send(200, await handler(url.searchParams, body));
  } catch (e) {
    send(400, { error: e.message });
  }
});

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") console.log(`The bot is already running in another window. Open http://localhost:${PORT}`);
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, "127.0.0.1", () => {
  loadConfig();
  console.log(`${new Date().toISOString()} Outreach dashboard: http://localhost:${PORT} (auto-send ${loadSettings().autoSend ? "ON" : "off"})`);
  tick();
});
