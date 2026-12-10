"use strict";
{
/* =========================================================
   Helpers
   ========================================================= */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const usd = n => "$" + n.toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2});
const num = (n, d = 0) => n.toLocaleString("en-US", {minimumFractionDigits: d, maximumFractionDigits: d});
const ICON = {ok: "✓", warn: "!", bad: "✕"};
const RES_LABEL = {ok: "Passed", warn: "Warning", bad: "Failed"};

const today = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); })();
const parseD = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysTo = s => Math.round((parseD(s) - today) / 864e5);
const fmtDate = d => d.toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"});
const fmtTime = iso => { const d = new Date(iso); return d.toLocaleDateString("en-US", {month: "short", day: "numeric"}) + ", " + d.toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"}); };

let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 3200);
}

/* Storage with in-memory fallback (private mode, blocked storage) */
const mem = {};
const store = {
  get(area, k, fb) { try { const v = window[area].getItem(k); return v == null ? fb : JSON.parse(v); } catch (e) { return k in mem ? mem[k] : fb; } },
  set(area, k, v) { try { window[area].setItem(k, JSON.stringify(v)); } catch (e) { mem[k] = v; } },
  del(area, k) { try { window[area].removeItem(k); } catch (e) { delete mem[k]; } }
};

/* =========================================================
   Reference data
   ========================================================= */
const uid = () => Math.random().toString(36).slice(2, 10);
const load = (k, seed) => { const v = store.get("localStorage", k, null); if (Array.isArray(v)) return v; const s = seed(); store.set("localStorage", k, s); return s; };
const K = {rems: "cl_rems_v2"};
const RULES = {
  CA: {name: "California", winery: true, retail: true, cap: null, note: "Permit required"},
  NY: {name: "New York", winery: true, retail: false, cap: null, note: "Permit required"},
  TX: {name: "Texas", winery: true, retail: false, cap: null, note: "Permit required"},
  FL: {name: "Florida", winery: true, retail: false, cap: null, note: "Permit required"},
  AL: {name: "Alabama", winery: true, retail: false, cap: null, note: "Direct Wine Shipper License"},
  IN: {name: "Indiana", winery: true, retail: false, cap: 24, note: "Not if winery uses wholesale"},
  MN: {name: "Minnesota", winery: true, retail: false, cap: 2, note: "Tight annual cap"},
  DE: {name: "Delaware", winery: false, retail: false, cap: null, note: "DTC not permitted"},
  UT: {name: "Utah", winery: false, retail: false, cap: null, note: "DTC prohibited"}
};

/* Federal excise tax: 26 U.S.C. 5041 rates and CBMA credits (per wine gallon) */
const WINE_CREDIT = [1.0, 0.90, 0.535];
const TAX_CLASSES = [
  {k: "s16", l: "Still wine, 16% ABV or less", r: 1.07, c: WINE_CREDIT},
  {k: "s21", l: "Still wine, over 16% to 21% ABV", r: 1.57, c: WINE_CREDIT},
  {k: "s24", l: "Still wine, over 21% to 24% ABV", r: 3.15, c: WINE_CREDIT},
  {k: "spk", l: "Champagne and other sparkling wine", r: 3.40, c: WINE_CREDIT},
  {k: "carb", l: "Artificially carbonated wine", r: 3.30, c: WINE_CREDIT},
  {k: "cider", l: "Hard cider", r: 0.226, c: [0.062, 0.056, 0.033]}
];
const TIERS = [[0, 30000, "First 30,000 gal"], [30000, 130000, "Next 100,000 gal"], [130000, 750000, "Next 620,000 gal"]];
const GAL_PER_CASE = 9 / 3.785411784; // 12 × 750 mL

/* State wine excise, Tax Foundation, January 2026 (11% ABV still wine, 750 mL) */
const STATE_TAX = {
  AL: [1.70, "Other rates may apply"], CA: [0.20, "Other rates may apply"], DE: [1.63, ""],
  FL: [2.25, "Other rates may apply"], IN: [0.47, "Other rates may apply"],
  MN: [1.25, "Includes case or bottle fees and alcohol sales taxes"], NY: [0.30, ""],
  TX: [0.20, "Other rates may apply"], UT: [null, "Control state: no per-gallon rate; state markup of at least 88.5%"]
};

/* =========================================================
   TTB return periods and due dates (14th day after period end)
   ========================================================= */
function dueFrom(end) {
  const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 14);
  if (d.getDay() === 6) d.setDate(d.getDate() - 1);
  if (d.getDay() === 0) d.setDate(d.getDate() - 2);
  return d;
}
function periods(freq, count) {
  const out = []; let y = today.getFullYear() - 1;
  while (out.length < count && y < today.getFullYear() + 3) {
    const list = [];
    if (freq === "annual") list.push([new Date(y, 0, 1), new Date(y, 11, 31)]);
    if (freq === "quarterly") for (let q = 0; q < 4; q++) list.push([new Date(y, q * 3, 1), new Date(y, q * 3 + 3, 0)]);
    if (freq === "semimonthly") for (let m = 0; m < 12; m++) { list.push([new Date(y, m, 1), new Date(y, m, 15)]); list.push([new Date(y, m, 16), new Date(y, m + 1, 0)]); }
    for (const [s, e] of list) { const due = dueFrom(e); if (due >= today && out.length < count) out.push({s, e, due}); }
    y++;
  }
  return out;
}

/* =========================================================
   Audit log
   ========================================================= */
const AUDIT_KEY = "cl_audit_v3";
let audit = store.get("localStorage", AUDIT_KEY, []);
if (!Array.isArray(audit)) audit = [];
const USER_CATS = ["Access", "Users"]; // everything else (Data, Compliance, Taxation, Audit) shows in Activity Logs
function log(c, a, d, r = "ok", user) {
  const s = session();
  const u = user || (s && s.email) || "anonymous", acct = users.find(x => x.email === u);
  audit.unshift({t: new Date().toISOString(), u, ro: acct ? (acct.role === "admin" ? "Administrator" : "Standard") : "Not registered", c, a, d, r});
  if (audit.length > 1000) audit.length = 1000;
  store.set("localStorage", AUDIT_KEY, audit);
}

/* =========================================================
   Users, password hashing, session
   ========================================================= */
const USERS_KEY = "cl_users_v2", SESSION_KEY = "cl_session_v2", LOCK_KEY = "cl_lock_v1";
const ITER = 150000, IDLE_MS = 30 * 60 * 1000, MAX_TRIES = 5, LOCK_MS = 60 * 1000;
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const cryptoOk = !!(window.crypto && crypto.subtle && window.isSecureContext !== false);

async function hashPw(pw, saltB64, iter = ITER) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({name: "PBKDF2", hash: "SHA-256", salt: unb64(saltB64), iterations: iter}, key, 256);
  return b64(bits);
}
const sameStr = (a, b) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };

let users = store.get("localStorage", USERS_KEY, null);
if (!Array.isArray(users) || !users.some(u => u.role === "admin")) {
  users = [{email: "admin", role: "admin", salt: "VSS631sjXUUbgdpFQ3Zjwg==", hash: "23VSAT+FEBQOuMiAKs+viUp+xQOOX36ROYxWp0d3EW4=", iter: ITER, created: new Date().toISOString(), last: null, active: true}];
  store.set("localStorage", USERS_KEY, users);
}
const saveUsers = () => store.set("localStorage", USERS_KEY, users);
const findUser = email => users.find(u => u.email === email.trim().toLowerCase());

function session() {
  const s = store.get("sessionStorage", SESSION_KEY, null);
  if (!s) return null;
  const u = findUser(s.email);
  if (!u || !u.active || Date.now() - s.seen > IDLE_MS) { store.del("sessionStorage", SESSION_KEY); return null; }
  return {email: u.email, role: u.role};
}
function touch() { const s = store.get("sessionStorage", SESSION_KEY, null); if (s) { s.seen = Date.now(); store.set("sessionStorage", SESSION_KEY, s); } }
["click", "keydown"].forEach(ev => document.addEventListener(ev, touch, {passive: true}));

/* =========================================================
   Routing and access control
   ========================================================= */
const VIEWS = ["home", "login", "start", "links", "input", "compliance", "audit", "taxation", "users"];
const PROTECTED = {links: "Important Links", input: "Input Data", compliance: "Compliance", audit: "TTB Audit", taxation: "Taxation", users: "Users"};
let pending = null;

function chrome() {
  const s = session();
  $$("[data-guest]").forEach(e => e.hidden = !!s);
  $$("[data-auth]").forEach(e => e.hidden = !s);
  $$("[data-admin]").forEach(e => e.hidden = !(s && s.role === "admin"));
  $("#whoEmail").textContent = s ? s.email : "";
  $("#brandLink").setAttribute("href", s ? "#start" : "#home");
}
function show(v) {
  VIEWS.forEach(x => $("#v-" + x).classList.toggle("on", x === v));
  $$("#nav a").forEach(a => a.setAttribute("aria-current", a.getAttribute("href") === "#" + v ? "page" : "false"));
  if (v === "audit") renderAuditTTB();
  if (v === "users") { renderUsers(); setAview(aview); }
  if (v === "compliance") renderCompliance();
  if (v === "input") renderInput();
  if (v === "taxation") { const g = Math.round(ytdRemovals().gal * 10) / 10; $("#tytd").value = g || ""; calcTax(); }
  if (v === "login") setTimeout(() => $("#lemail").focus(), 50);
  if (v === "start") { const s = session(); $("#hello").textContent = s ? `Welcome, ${s.email}` : "Welcome"; }
}
function route() {
  chrome();
  const h = location.hash.slice(1);
  let v = VIEWS.includes(h) ? h : "home";
  const s = session();
  if (v === "login" && s) { location.replace("#start"); return; }
  if (v === "start" && !s) { location.replace("#home"); return; }
  if (PROTECTED[v] && !s) {
    pending = v;
    $("#loginNote").textContent = `Log in to open ${PROTECTED[v]}.`;
    v = "login";
  } else if (v === "users" && s.role !== "admin") {
    toast("Only administrators can open Users.");
    location.replace("#start"); return;
  } else if (v === "login") {
    $("#loginNote").textContent = "Log in, or create an account if you're new.";
  }
  show(v);
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

/* =========================================================
   Login / logout
   ========================================================= */
$$("[data-eye]").forEach(b => b.addEventListener("click", () => {
  const i = $("#" + b.dataset.eye), on = i.type === "password";
  i.type = on ? "text" : "password"; b.textContent = on ? "Hide" : "Show";
  b.setAttribute("aria-label", on ? "Hide password" : "Show password");
}));

$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("#lerr"), btn = $("#lbtn");
  const email = $("#lemail").value.trim().toLowerCase(), pw = $("#lpass").value;
  err.textContent = "";
  if (!email || !pw) { err.textContent = "Enter your username or email and password."; return; }
  if (!cryptoOk) { err.textContent = "Sign-in needs a secure (HTTPS) connection."; return; }
  const locks = store.get("sessionStorage", LOCK_KEY, {});
  const lk = locks[email];
  if (lk && lk.until > Date.now()) { err.textContent = `Too many attempts. Try again in ${Math.ceil((lk.until - Date.now()) / 1000)} seconds.`; return; }
  btn.disabled = true; btn.textContent = "Checking…";
  try {
    const u = findUser(email);
    const h = await hashPw(pw, u ? u.salt : "AAAAAAAAAAAAAAAAAAAAAA==", u ? u.iter : ITER);
    if (!u || !sameStr(h, u.hash) || !u.active) {
      const n = ((lk && lk.n) || 0) + 1;
      locks[email] = n >= MAX_TRIES ? {n: 0, until: Date.now() + LOCK_MS} : {n, until: 0};
      store.set("sessionStorage", LOCK_KEY, locks);
      const why = !u ? "Unknown email" : !u.active ? "Account disabled" : "Wrong password";
      log("Access", "Sign-in failed", why + (n >= MAX_TRIES ? " · locked for 60 seconds" : ""), "bad", email);
      err.textContent = u && !u.active && sameStr(h, u.hash) ? "This account is disabled. Contact your administrator." : "Username or password is incorrect.";
      return;
    }
    delete locks[email]; store.set("sessionStorage", LOCK_KEY, locks);
    u.last = new Date().toISOString(); saveUsers();
    store.set("sessionStorage", SESSION_KEY, {email: u.email, seen: Date.now()});
    log("Access", "Signed in", "Password sign-in", "ok", u.email);
    $("#loginForm").reset();
    toast(`Signed in as ${u.email}`);
    const go = pending || "start"; pending = null;
    if (location.hash === "#" + go) route(); else location.hash = go;
  } finally { btn.disabled = false; btn.textContent = "Log in"; }
});

$("#logout").addEventListener("click", () => {
  const s = session();
  if (s) log("Access", "Signed out", "", "ok", s.email);
  store.del("sessionStorage", SESSION_KEY);
  toast("You're signed out.");
  if (location.hash === "#home") route(); else location.hash = "home";
});

$("#selfReg").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("#serr"), ok = $("#sok"), btn = $("#sbtn");
  err.textContent = ""; ok.textContent = "";
  const email = $("#semail").value.trim().toLowerCase(), pw = $("#spass").value, pw2 = $("#spass2").value;
  if (!EMAIL_RE.test(email)) { err.textContent = "Enter a valid email address."; $("#semail").focus(); return; }
  if (findUser(email)) { err.textContent = "An account with this email already exists. Log in instead."; $("#semail").focus(); return; }
  if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) { err.textContent = "Password needs at least 8 characters, with a letter and a number."; $("#spass").focus(); return; }
  if (pw !== pw2) { err.textContent = "Passwords don't match."; $("#spass2").focus(); return; }
  if (!cryptoOk) { err.textContent = "Creating an account needs a secure (HTTPS) connection."; return; }
  btn.disabled = true; btn.textContent = "Creating…";
  try {
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    users.push({email, role: "user", salt, hash: await hashPw(pw, salt), iter: ITER, created: new Date().toISOString(), last: null, active: true, self: true});
    saveUsers();
    log("Users", "Account created (self-registration)", `${email} · Standard user`, "ok", email);
    $("#selfReg").reset();
    ok.textContent = "Account created. Log in with your email and password.";
    $("#lemail").value = email; $("#lpass").focus();
  } finally { btn.disabled = false; btn.textContent = "Create account"; }
});

/* =========================================================
   Compliance
   ========================================================= */
$$(".tabs").forEach(list => {
  const tabs = [...list.querySelectorAll("[role=tab]")];
  tabs.forEach(t => t.addEventListener("click", () => selectTab(t)));
  list.addEventListener("keydown", e => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const i = tabs.indexOf(document.activeElement); if (i < 0) return;
    const n = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); selectTab(n);
  });
});
function selectTab(t) {
  const tabs = [...t.closest(".tabs").querySelectorAll("[role=tab]")];
  tabs.forEach(x => { const on = x === t; x.setAttribute("aria-selected", on); x.tabIndex = on ? 0 : -1; });
  tabs.forEach(x => { if (x.getAttribute("aria-controls") !== t.getAttribute("aria-controls")) $("#" + x.getAttribute("aria-controls")).hidden = true; });
  $("#" + t.getAttribute("aria-controls")).hidden = false;
}

let seller = "winery";
function check(st, sel, perm, cola, nBottles, ytdCases) {
  const r = RULES[st], out = [];
  if (!r) return [{s: "bad", t: "Unknown state"}];
  const allowed = sel === "winery" ? r.winery : r.retail;
  out.push(cola === "ok" ? {s: "ok", t: "Wine has an approved federal label (COLA)"} : {s: "bad", t: "Wine needs an approved COLA before interstate sale"});
  out.push({s: allowed ? "ok" : "bad", t: allowed ? `${r.name} accepts ${sel} direct shipments` : `${r.name} does not allow ${sel} direct shipments`});
  if (allowed) {
    out.push({ok: {s: "ok", t: `${st} shipping permit is active`}, warn: {s: "warn", t: `${st} shipping permit expires within 45 days`}, bad: {s: "bad", t: `${st} shipping permit has expired`}, none: {s: "bad", t: `No ${st} shipping permit`}}[perm]);
    if (r.cap) { const after = ytdCases + nBottles / 12; out.push(after > r.cap ? {s: "bad", t: `Exceeds ${r.cap}-case annual cap (${after.toFixed(1)} cases after this shipment)`} : {s: "ok", t: `Within ${r.cap}-case annual cap (${after.toFixed(1)} after shipment)`}); }
  }
  if (nBottles < 1) out.push({s: "bad", t: "Enter the number of bottles"});
  out.push({s: "ok", t: "Buyer must be 21+; carrier collects an adult signature"});
  return out;
}
function runCheck() {
  const st = $("#state").value, perm = $("#perm").value, cola = $("#cola").value;
  const nb = Math.max(0, Math.floor(+$("#nb").value || 0)), ytd = Math.max(0, +$("#ytd").value || 0);
  const res = check(st, seller, perm, cola, nb, ytd);
  $("#verdict").innerHTML = res.map(x => `<li class="${x.s}"><b>${ICON[x.s]}</b><span style="color:var(--ink)">${esc(x.t)}</span></li>`).join("");
  const fail = res.find(x => x.s === "bad"), warn = res.find(x => x.s === "warn");
  $("#msg").innerHTML = fail ? `<span class="bad">This shipment would be blocked.</span>` : "";
  return {st, nb, fail, warn};
}
$("#state").innerHTML = Object.entries(RULES).map(([k, r]) => `<option value="${k}">${esc(r.name)} (${k})</option>`).join("");
$("#seller").addEventListener("click", e => {
  const v = e.target.dataset.v; if (!v) return; seller = v;
  $$("#seller button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === v)); runCheck();
});
["#state", "#ytd", "#nb", "#perm", "#cola"].forEach(s => $(s).addEventListener("input", runCheck));
$("#checkout").addEventListener("click", () => {
  const r = runCheck();
  log("Compliance", "Shipment check", `${r.nb} bottles to ${r.st} · ${seller}` + (r.fail ? `: ${r.fail.t}` : r.warn ? `: ${r.warn.t}` : ""), r.fail ? "bad" : r.warn ? "warn" : "ok");
  $("#msg").innerHTML = r.fail ? `<span class="bad">Blocked result logged in Audit.</span>` : `<span class="ok">Result logged in Audit.</span>`;
});

function renderCompliance() {
  const q = periods("quarterly", 1)[0];
  const lastEnd = new Date(today.getFullYear(), today.getMonth(), 0), due5120 = new Date(lastEnd); due5120.setDate(due5120.getDate() + 15);
  const repLast = REPORTS.find(r => r.p === "M" + (lastEnd.getMonth() + 1) && r.y === lastEnd.getFullYear());
  const latest = [...REPORTS].sort((a, b) => b.end.localeCompare(a.end))[0];
  const dueTag = d => { const n = Math.round((d - today) / 864e5); return n < 0 ? ["bad", "Overdue"] : n < 15 ? ["warn", `Due in ${n} day${n === 1 ? "" : "s"}`] : ["ok", `Due in ${n} days`]; };
  const FED = [
    ["Federal Basic Permit (winery)", "TTB", "TTB F 5000.8", null, latest && latest.rReg ? ["ok", `Registry ${latest.rReg}`] : ["", "Not on file"]],
    ["Label approval for each wine (COLA)", "TTB", "TTB F 5100.31", null, ["", "Before bottling"]],
    ["Report of Wine Premises Operations", "TTB", "TTB F 5120.17", due5120, repLast ? ["ok", `${periodLabel(repLast.y, repLast.p)} saved`] : dueTag(due5120)],
    ["Excise Tax Return (quarterly filer)", "TTB", "TTB F 5000.24", q.due, dueTag(q.due)]
  ];
  $("#fedreq").innerHTML = FED.map(f => `<tr><td data-l="Requirement">${esc(f[0])}</td><td data-l="Agency">${f[1]}</td><td data-l="Form">${esc(f[2])}</td><td data-l="Next due" class="n">${f[3] ? fmtDate(f[3]) : "–"}</td><td data-l="Status">${f[4][0] ? `<span class="pill ${f[4][0]}">${esc(f[4][1])}</span>` : `<span class="small">${esc(f[4][1])}</span>`}</td></tr>`).join("");
  $("#fkpi").innerHTML = kpis([[REPORTS.length, "TTB reports saved"], [fmtDate(due5120), "next 5120.17 report due"], [fmtDate(q.due), "next quarterly excise return due"]]);
  $("#rules").innerHTML = Object.values(RULES).map(r => `<tr><td data-l="State">${esc(r.name)}</td><td data-l="Winery DTC" class="${r.winery ? "ok" : "bad"}">${r.winery ? "Allowed" : "Blocked"}</td><td data-l="Retailer DTC" class="${r.retail ? "ok" : "bad"}">${r.retail ? "Allowed" : "Blocked"}</td><td data-l="Annual cap" class="n">${r.cap ? r.cap + " cases" : "None"}</td><td data-l="Note">${esc(r.note)}</td></tr>`).join("");
  const R_ = Object.values(RULES);
  $("#ckpi").innerHTML = kpis([[`${R_.filter(r => r.winery).length} / ${R_.length}`, "states open to winery DTC"], [R_.filter(r => r.cap).length, "states with an annual cap"], [audit.filter(e => e.a === "Shipment check").length, "shipment checks logged"]]);
  runCheck();
}
const kpis = arr => arr.map(k => `<div class="kpi"><b>${esc(k[0])}</b><span class="small">${esc(k[1])}</span></div>`).join("");

/* =========================================================
   Audit view
   ========================================================= */
let shown = 25, aview = "user";
const ACTIONS = {user: ["Signed in", "Signed out", "Sign-in failed", "Account created (self-registration)", "User registered", "User enabled", "User disabled", "User removed"], data: null};
function setAview(v) {
  aview = v;
  $("#adesc").textContent = v === "user" ? "Sign-ins, sign-outs, failed sign-in attempts and account changes, by user." : "TTB form uploads and saved reports, audit preparation, shipment checks, tax calculations and exports.";
  const cats = v === "user" ? ACTIONS.user : [...new Set(audit.filter(e => !USER_CATS.includes(e.c)).map(e => e.a))].sort();
  $("#acat").innerHTML = `<option value="">All actions</option>` + cats.map(a => `<option>${esc(a)}</option>`).join("");
  renderAudit(true);
}
$$("#utabs [role=tab][data-log]").forEach(t => t.addEventListener("click", () => setAview(t.dataset.log)));
const logSet = () => audit.filter(e => aview === "user" ? USER_CATS.includes(e.c) : !USER_CATS.includes(e.c));
function filtered() {
  const q = $("#aq").value.trim().toLowerCase(), a = $("#acat").value, r = $("#ares").value;
  return logSet().filter(e => (!a || e.a === a) && (!r || e.r === r) && (!q || `${e.u} ${e.ro || ""} ${e.a} ${e.d}`.toLowerCase().includes(q)));
}
const dOnly = iso => new Date(iso).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"});
const tOnly = iso => new Date(iso).toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit", second: "2-digit"});
function renderAudit(reset) {
  if (reset) shown = 25;
  const set = logSet(), list = filtered();
  const todayStr = dOnly(new Date().toISOString());
  $("#akpi").innerHTML = aview === "user"
    ? kpis([[set.length, "user actions"], [set.filter(e => e.a === "Signed in").length, "successful sign-ins"], [set.filter(e => e.a === "Sign-in failed").length, "failed sign-ins"], [new Set(set.map(e => e.u)).size, "different users"]])
    : kpis([[set.length, "activities"], [set.filter(e => /5120/.test(e.a)).length, "TTB form uploads and saves"], [set.filter(e => e.c === "Compliance" && e.r === "bad").length, "blocked shipment checks"], [set.filter(e => dOnly(e.t) === todayStr).length, "today"]]);
  $("#acount").textContent = set.length ? `Showing ${Math.min(shown, list.length)} of ${list.length} entries` : "";
  const empty = set.length ? "No entries match these filters." : (aview === "user" ? "No user actions yet. Sign-ins and account changes will appear here." : "No activity yet. Uploads, saved reports, checks and calculations will appear here.");
  $("#alog").innerHTML = list.length ? list.slice(0, shown).map(e => `<tr><td data-l="Date" class="when">${esc(dOnly(e.t))}</td><td data-l="Time" class="when">${esc(tOnly(e.t))}</td><td data-l="User" class="em">${esc(e.u)}</td><td data-l="Role">${esc(e.ro || "–")}</td><td data-l="Action">${esc(e.a)}</td><td data-l="Details">${esc(e.d) || "–"}</td><td data-l="Result"><span class="pill ${e.r}">${RES_LABEL[e.r] || esc(e.r)}</span></td></tr>`).join("") : `<tr><td colspan="7" class="small">${empty}</td></tr>`;
  $("#amore").hidden = list.length <= shown;
}
["#aq", "#acat", "#ares"].forEach(s => $(s).addEventListener("input", () => renderAudit(true)));
$("#amore").addEventListener("click", () => { shown += 25; renderAudit(false); });
$("#aexport").addEventListener("click", async () => {
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = filtered();
  if (!rows.length) { toast("Nothing to export yet."); return; }
  const csv = ["Date,Time,User,Role,Action,Details,Result", ...rows.map(e => [dOnly(e.t), tOnly(e.t), e.u, e.ro || "", e.a, e.d, RES_LABEL[e.r] || e.r].map(q).join(","))].join("\r\n");
  const name = `cellarline-${aview === "user" ? "user-action" : "activity"}-logs-${ymd(today)}.csv`;
  const framed = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
  if (framed) {
    try { await navigator.clipboard.writeText(csv); toast("Downloads are blocked in this preview, so the CSV was copied to your clipboard."); }
    catch (e) { toast("Export isn't available in this preview. Open the deployed site to download."); }
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], {type: "text/csv"}));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  log("Data", "Audit logs exported", `${aview === "user" ? "User Action Logs" : "Activity Logs"} · ${rows.length} entries`, "ok");
});

/* =========================================================
   Taxation
   ========================================================= */
$("#tclass").innerHTML = TAX_CLASSES.map(c => `<option value="${c.k}">${esc(c.l)} · $${c.r.toFixed(c.r < 1 ? 3 : 2)}/gal</option>`).join("");
let freq = "quarterly";

function fedTax(cls, gal, ytd, cbma) {
  const gross = gal * cls.r, rows = [];
  let credit = 0;
  if (cbma) TIERS.forEach(([a, b, l], i) => {
    const g = Math.max(0, Math.min(ytd + gal, b) - Math.max(ytd, a));
    if (g > 0) { const amt = g * cls.c[i]; credit += amt; rows.push({l: `${l} credit (${num(g)} gal × $${cls.c[i]})`, amt}); }
  });
  credit = Math.min(credit, gross);
  return {gross, credit, net: gross - credit, rows};
}
function calcTax() {
  const cls = TAX_CLASSES.find(c => c.k === $("#tclass").value);
  const qty = Math.max(0, +$("#tqty").value || 0), gal = $("#tunit").value === "case" ? qty * GAL_PER_CASE : qty;
  const ytd = Math.max(0, +$("#tytd").value || 0), cbma = $("#tcbma").checked;
  const t = fedTax(cls, gal, ytd, cbma);
  $("#tnet").textContent = usd(t.net);
  $("#tbreak").innerHTML = `<div class="line"><span>Gross tax (${num(gal, 1)} gal × $${cls.r})</span><b>${usd(t.gross)}</b></div>` +
    t.rows.map(r => `<div class="line"><span>${esc(r.l)}</span><b class="ok">−${usd(r.amt)}</b></div>`).join("") +
    `<div class="line total"><span><strong>Net tax due</strong></span><b>${usd(t.net)}</b></div>`;
  const ytdTax = fedTax(cls, ytd + gal, 0, cbma).net;
  $("#teff").textContent = gal ? `Effective rate ${usd(t.net / gal)} per gallon. Credits apply to the first 750,000 gallons removed in a calendar year.` : "";
  const sug = ytdTax <= 1000 ? "annual" : ytdTax <= 50000 ? "quarterly" : "semimonthly";
  const y = ytdRemovals();
  $("#tytdsum").innerHTML = `<p class="small" style="margin:0 0 6px">Taxpaid removals from saved TTB reports this year</p><div class="line"><span>${y.n} removal${y.n === 1 ? "" : "s"} · ${num(y.gal, 1)} gal</span><b>${usd(y.net)}</b></div><p class="small" style="margin:6px 0 0">Net federal tax after ${usd(y.credit)} in credits. <a href="#input">Upload a TTB form</a></p>`;
  $("#tfhint").innerHTML = `Tax so far this year, including this period: <strong>${usd(ytdTax)}</strong>. That fits <strong>${sug}</strong> filing, if last year's tax was within the same limit.`;
  return {cls, gal, t};
}
["#tclass", "#tunit", "#tqty", "#tytd", "#tcbma"].forEach(s => $(s).addEventListener("input", calcTax));
$("#tunit").addEventListener("change", () => { const q = $("#tqty"); q.value = $("#tunit").value === "case" ? Math.round((+q.value || 0) / GAL_PER_CASE) : Math.round((+q.value || 0) * GAL_PER_CASE); calcTax(); });
$("#trec").addEventListener("click", () => {
  const {cls, gal, t} = calcTax();
  log("Taxation", "Federal excise calculated", `${cls.l} · ${num(gal, 1)} gal · net ${usd(t.net)}`, "ok");
  $("#tmsg").innerHTML = `<span class="ok">Recorded in Audit.</span>`;
});

$("#sstate").innerHTML = Object.keys(STATE_TAX).map(k => `<option value="${k}">${esc(RULES[k].name)} (${k})</option>`).join("");
$("#srates").innerHTML = Object.entries(STATE_TAX).map(([k, [r, n]]) => `<tr><td data-l="State">${esc(RULES[k].name)}</td><td data-l="Rate per gallon" class="n">${r == null ? "n/a" : "$" + r.toFixed(2)}</td><td data-l="Note">${esc(n) || "–"}</td></tr>`).join("");
function calcState() {
  const k = $("#sstate").value, [r, n] = STATE_TAX[k], g = Math.max(0, +$("#sgal").value || 0);
  $("#stax").innerHTML = r == null ? `${esc(RULES[k].name)} has no per-gallon wine excise rate. ${esc(n)}.` : `Estimated ${esc(RULES[k].name)} wine excise: <b>${usd(g * r)}</b> (${num(g, 1)} gal × $${r.toFixed(2)})`;
}
["#sstate", "#sgal"].forEach(s => $(s).addEventListener("input", calcState));

function renderDue() {
  const n = freq === "semimonthly" ? 5 : freq === "quarterly" ? 4 : 2;
  $("#tdue").innerHTML = periods(freq, n).map(p => { const d = Math.round((p.due - today) / 864e5);
    return `<li><span>${fmtDate(p.s)} – ${fmtDate(p.e)}</span><b>Due ${fmtDate(p.due)}</b><span class="small ${d < 15 ? "warn" : ""}">${d === 0 ? "Due today" : `In ${d} day${d === 1 ? "" : "s"}`}</span></li>`; }).join("");
}
$("#tfreq").addEventListener("click", e => {
  const v = e.target.dataset.v; if (!v) return; freq = v;
  $$("#tfreq button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === v)); renderDue();
});

/* =========================================================
   Users (admin)
   ========================================================= */
let armed = null;
function renderUsers() {
  const s = session(); if (!s) return;
  const admins = users.filter(u => u.role === "admin" && u.active).length;
  $("#ulist").innerHTML = users.map((u, i) => {
    const me = u.email === s.email, lastAdmin = u.role === "admin" && u.active && admins === 1;
    const acts = me ? `<span class="small">Signed in</span>` :
      `<div class="acts"><button class="mini" data-act="toggle" data-i="${i}" ${lastAdmin ? "disabled" : ""}>${u.active ? "Disable" : "Enable"}</button>` +
      `<button class="mini danger ${armed === u.email ? "arm" : ""}" data-act="del" data-i="${i}" ${lastAdmin ? "disabled" : ""}>${armed === u.email ? "Confirm remove" : "Remove"}</button></div>`;
    return `<tr><td data-l="Email" class="em">${esc(u.email)}${me ? `<span class="you">(you)</span>` : ""}</td><td data-l="Role">${u.role === "admin" ? "Administrator" : "Standard"}</td><td data-l="Last login" class="n">${u.last ? esc(fmtTime(u.last)) : "Never"}</td><td data-l="Status"><span class="pill ${u.active ? "ok" : "bad"}">${u.active ? "Active" : "Disabled"}</span></td><td data-l="Actions">${acts}</td></tr>`;
  }).join("");
}
$("#ulist").addEventListener("click", e => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const s = session(); if (!s || s.role !== "admin") return;
  const u = users[+b.dataset.i]; if (!u || u.email === s.email) return;
  if (b.dataset.act === "toggle") {
    u.active = !u.active; saveUsers(); armed = null;
    log("Users", u.active ? "User enabled" : "User disabled", u.email, u.active ? "ok" : "warn");
    toast(`${u.email} ${u.active ? "enabled" : "disabled"}.`);
  } else if (armed !== u.email) {
    armed = u.email; setTimeout(() => { if (armed === u.email) { armed = null; renderUsers(); } }, 5000);
  } else {
    users = users.filter(x => x !== u); saveUsers(); armed = null;
    log("Users", "User removed", u.email, "warn");
    toast(`${u.email} removed.`);
  }
  renderUsers();
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
$("#regForm").addEventListener("submit", async e => {
  e.preventDefault();
  const s = session(), err = $("#rerr"), ok = $("#rok"), btn = $("#rbtn");
  err.textContent = ""; ok.textContent = "";
  if (!s || s.role !== "admin") { err.textContent = "Only administrators can register users."; return; }
  const email = $("#remail").value.trim().toLowerCase(), pw = $("#rpass").value, pw2 = $("#rpass2").value, role = $("#rrole").value;
  if (!EMAIL_RE.test(email)) { err.textContent = "Enter a valid email address."; $("#remail").focus(); return; }
  if (findUser(email)) { err.textContent = "A user with this email already exists."; $("#remail").focus(); return; }
  if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) { err.textContent = "Password needs at least 8 characters, with a letter and a number."; $("#rpass").focus(); return; }
  if (pw !== pw2) { err.textContent = "Passwords don't match."; $("#rpass2").focus(); return; }
  if (!cryptoOk) { err.textContent = "Registering users needs a secure (HTTPS) connection."; return; }
  btn.disabled = true; btn.textContent = "Registering…";
  try {
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await hashPw(pw, salt);
    users.push({email, role, salt, hash, iter: ITER, created: new Date().toISOString(), last: null, active: true});
    saveUsers();
    log("Users", "User registered", `${email} · ${role === "admin" ? "Administrator" : "Standard user"}`, "ok");
    $("#regForm").reset();
    ok.textContent = `${email} can now log in.`;
    renderUsers();
  } finally { btn.disabled = false; btn.textContent = "Register user"; }
});

/* =========================================================
   Input Data: shipments, removals, forms
   ========================================================= */
const yr = today.getFullYear();
let REMS = load(K.rems, () => []);
const save = k => store.set("localStorage", K[k], {rems: REMS}[k]);
const isAdmin = () => { const s = session(); return !!(s && s.role === "admin"); };

function ytdRemovals() {
  const list = REMS.filter(r => r.date.startsWith(String(yr))).sort((a, b) => a.date.localeCompare(b.date));
  const cbma = $("#tcbma") ? $("#tcbma").checked : true;
  let run = 0, gross = 0, credit = 0; const per = {};
  for (const r of list) { const cls = TAX_CLASSES.find(c => c.k === r.cls) || TAX_CLASSES[0]; const t = fedTax(cls, r.gal, run, cbma); per[r.id] = t.net; run += r.gal; gross += t.gross; credit += t.credit; }
  return {n: list.length, gal: run, gross, credit, net: gross - credit, per};
}


function renderInput() { renderReports(); }

document.addEventListener("click", e => {
  const g = e.target.closest("[data-goto]"); if (!g) return;
  setTimeout(() => { const t = $("#" + g.dataset.goto); if (t) selectTab(t); }, 0);
});

/* =========================================================
   TTB F 5120.17, Report of Wine Premises Operations (Part I)
   ========================================================= */
const COLS = [["a", "Not over 16%", "s16"], ["b", "Over 16 to 21%", "s21"], ["c", "Over 21 to 24%", "s24"], ["d", "Artificially carbonated", "carb"], ["e", "Sparkling", "spk"], ["f", "Hard cider", "cider"]];
const SEC_A = {
  inLines: [[1, "On hand beginning of period"], [2, "Produced by fermentation", "c"], [3, "Produced by sweetening", "de"], [4, "Produced by addition of wine spirits", "de"], [5, "Produced by blending", "de"], [6, "Produced by amelioration", "de"], [7, "Received in bond"], [8, "Bottled wine dumped to bulk"], [9, "Inventory gains"], [10, null], [11, null]],
  outLines: [[13, "Bottled"], [14, "Removed taxpaid"], [15, "Transfers in bond"], [16, "Removed for distilling material", "de"], [17, "Removed to vinegar plant", "de"], [18, "Used for sweetening", "de"], [19, "Used for addition of wine spirits", "de"], [20, "Used for blending", "de"], [21, "Used for amelioration", "de"], [22, "Used for effervescent wine", "de"], [23, "Used for testing"], [24, null], [25, null], [26, null], [27, null], [28, null], [29, "Losses (other than inventory)"], [30, "Inventory losses"]],
  end: 31, inTotal: 12, outTotal: 32
};
const SEC_B = {
  inLines: [[1, "On hand beginning of period"], [2, "Bottled"], [3, "Received in bond"], [4, "Taxpaid wine returned to bond"], [5, null], [6, null]],
  outLines: [[8, "Removed taxpaid"], [9, "Transferred in bond"], [10, "Dumped to bulk"], [11, "Used for tasting"], [12, "Removed for export"], [13, "Removed for family use"], [14, "Used for testing"], [15, null], [16, null], [17, null], [18, "Breakage"], [19, "Inventory shortage"]],
  end: 20, inTotal: 7, outTotal: 21
};
const RK = "cl_5120_v1";
let REPORTS = load(RK, () => []);
const PERIODS = [...Array.from({length: 12}, (_, i) => ["M" + (i + 1), new Date(2000, i, 1).toLocaleString("en-US", {month: "long"})]), ["Q1", "Quarter: January to March"], ["Q2", "Quarter: April to June"], ["Q3", "Quarter: July to September"], ["Q4", "Quarter: October to December"], ["Y", "Calendar year"]];
const periodEnd = (y, p) => p === "Y" ? new Date(y, 11, 31) : p[0] === "Q" ? new Date(y, +p[1] * 3, 0) : new Date(y, +p.slice(1), 0);
const periodLabel = (y, p) => `${(PERIODS.find(x => x[0] === p) || ["", p])[1].replace("Quarter: ", "")} ${y}`;
const r2 = n => Math.round(n * 100) / 100;

function gridHTML(sec, key, title) {
  const cell = (line, c, dis) => dis ? `<td class="gx" aria-hidden="true"></td>` : `<td><input type="number" min="0" step="0.01" inputmode="decimal" data-k="${key}${line}${c}" aria-label="${title} line ${line} column ${c}"></td>`;
  const row = ([n, l, grey = ""]) => `<tr><th scope="row"><span class="ln">${n}.</span> ${l ? esc(l) : `<input type="text" class="wl" data-lab="${key}${n}" maxlength="60" placeholder="Other (describe)" aria-label="${title} line ${n} description">`}</th>${COLS.map(([c]) => cell(n, c, grey.includes(c))).join("")}</tr>`;
  const calc = (n, l, cls) => `<tr class="${cls}"><th scope="row"><span class="ln">${n}.</span> ${l}</th>${COLS.map(([c]) => `<td class="calc" data-c="${key}${n}${c}">0.00</td>`).join("")}</tr>`;
  return `<table class="grid"><thead><tr><th>${title}</th>${COLS.map(([c, l]) => `<th>${l}<span>(${c})</span></th>`).join("")}</tr></thead><tbody>` +
    sec.inLines.map(row).join("") + calc(sec.inTotal, "Total", "tot") + sec.outLines.map(row).join("") +
    calc(sec.end, "On hand end of period", "end") + calc(sec.outTotal, "Total", "tot") + `</tbody></table>`;
}
$("#gridA").innerHTML = gridHTML(SEC_A, "A", "Section A: bulk wines");
$("#gridB").innerHTML = gridHTML(SEC_B, "B", "Section B: bottled wines");
const val = k => { const el = $(`[data-k="${k}"]`); return el ? Math.max(0, +el.value || 0) : 0; };

function compute5120() {
  const issues = [];
  for (const [sec, key, name] of [[SEC_A, "A", "Section A"], [SEC_B, "B", "Section B"]]) {
    for (const [c, cl] of COLS) {
      const tin = sec.inLines.reduce((s, [n]) => s + val(key + n + c), 0);
      const tout = sec.outLines.reduce((s, [n]) => s + val(key + n + c), 0);
      const end = r2(tin - tout);
      $(`[data-c="${key}${sec.inTotal}${c}"]`).textContent = num(tin, 2);
      const e = $(`[data-c="${key}${sec.end}${c}"]`); e.textContent = num(end, 2); e.classList.toggle("neg", end < 0);
      $(`[data-c="${key}${sec.outTotal}${c}"]`).textContent = num(tin, 2);
      if (end < 0) issues.push(["bad", `${name}, ${cl}: removals exceed what was on hand by ${num(-end, 2)} gal.`]);
    }
  }
  for (const [c, cl] of COLS) { const a = val("A13" + c), b = val("B2" + c); if (r2(a) !== r2(b)) issues.push(["warn", `${cl}: Section A line 13 (${num(a, 2)}) should equal Section B line 2 (${num(b, 2)}).`]); }
  const y = +$("#rYear").value, p = $("#rPeriod").value;
  if (!$("#rName").value.trim()) issues.push(["warn", "Add the proprietor name and address (Operated by)."]);
  if (!/^\d{2}-?\d{7}$/.test($("#rEin").value.trim())) issues.push(["warn", "EIN should be 9 digits, like 12-3456789."]);
  if (!$("#rReg").value.trim()) issues.push(["warn", "Add the TTB registry number."]);
  const taxpaid = COLS.map(([c, , k]) => [k, val("A14" + c) + val("B8" + c)]).filter(x => x[1] > 0);
  const gross = taxpaid.reduce((s, [k, g]) => s + g * TAX_CLASSES.find(t => t.k === k).r, 0);
  const due = new Date(periodEnd(y, p)); due.setDate(due.getDate() + 15);
  $("#rSum").innerHTML = `<div class="line"><span>Report due (15th day after period end)</span><b>${y ? fmtDate(due) : "–"}</b></div>` +
    `<div class="line"><span>Taxpaid removals (A14 + B8)</span><b>${num(taxpaid.reduce((s, x) => s + x[1], 0), 2)} gal</b></div>` +
    `<div class="line"><span>Federal excise before credits</span><b>${usd(gross)}</b></div>`;
  $("#rIssues").innerHTML = issues.length ? issues.map(([s, t]) => `<li class="${s}"><b>${ICON[s]}</b><span style="color:var(--ink)">${esc(t)}</span></li>`).join("") : `<li class="ok"><b>✓</b><span style="color:var(--ink)">Report balances. Section A line 13 matches Section B line 2.</span></li>`;
  return {issues, taxpaid, y, p};
}

function fillPeriodSelects() {
  if ($("#rYear").options.length) return;
  $("#rYear").innerHTML = [yr - 1, yr, yr + 1].map(y => `<option${y === yr ? " selected" : ""}>${y}</option>`).join("");
  $("#rPeriod").innerHTML = PERIODS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("");
  $("#rPeriod").value = "M" + (today.getMonth() + 1);
}
function prevReport(y, p) { return REPORTS.filter(r => r.end < ymd(periodEnd(y, p))).sort((a, b) => b.end.localeCompare(a.end))[0]; }
let extraVals = [], importedFrom = "";
function newReport() {
  $$("#gridA input, #gridB input").forEach(i => i.value = "");
  extraVals = []; importedFrom = ""; renderExtra();
  const y = +$("#rYear").value, p = $("#rPeriod").value, prev = prevReport(y, p);
  if (prev) {
    for (const [c] of COLS) {
      const sum = (sec, key) => r2(sec.inLines.reduce((s, [n]) => s + (prev.v[key + n + c] || 0), 0) - sec.outLines.reduce((s, [n]) => s + (prev.v[key + n + c] || 0), 0));
      const a = sum(SEC_A, "A"), b = sum(SEC_B, "B");
      if (a) $(`[data-k="A1${c}"]`).value = a; if (b) $(`[data-k="B1${c}"]`).value = b;
    }
    ["rName", "rEin", "rReg"].forEach(id => { if (!$("#" + id).value) $("#" + id).value = prev[id] || ""; });
    $("#rPrev").textContent = `"On hand beginning" filled from your ${periodLabel(prev.y, prev.p)} report.`;
  } else $("#rPrev").textContent = "";
  ["rRemarks", "rProp", "rBy", "rDate"].forEach(id => $("#" + id).value = ""); editing = null; $("#rSave").textContent = "Save report";
  compute5120();
}
let editing = null;
function loadReport(r) {
  $("#rYear").value = r.y; $("#rPeriod").value = r.p; $("#rVer").value = r.ver;
  ["rName", "rEin", "rReg"].forEach(id => $("#" + id).value = r[id] || "");
  $("#rRemarks").value = r.remarks || "";
  ["rProp", "rBy", "rDate"].forEach(id => $("#" + id).value = r[id] || "");
  $$("#gridA input[data-k], #gridB input[data-k]").forEach(i => i.value = r.v[i.dataset.k] || "");
  $$("#f5120 [data-lab]").forEach(i => i.value = (r.lab || {})[i.dataset.lab] || "");
  extraVals = r.extra || []; importedFrom = r.src || ""; renderExtra(); $("#rImp").innerHTML = "";
  editing = r.id; $("#rSave").textContent = "Update report"; $("#rPrev").textContent = `Editing ${periodLabel(r.y, r.p)}.`;
  compute5120(); $("#f5120").scrollIntoView({behavior: "smooth", block: "start"});
}
function renderReports() {
  fillPeriodSelects();
  $("#rList").innerHTML = [...REPORTS].sort((a, b) => b.end.localeCompare(a.end)).map(r => `<tr><td data-l="Period">${esc(periodLabel(r.y, r.p))}</td><td data-l="Version">${esc(r.ver)}</td><td data-l="Taxpaid" class="n">${num(r.taxpaid, 2)} gal</td><td data-l="Status"><span class="pill ${r.ok ? "ok" : "warn"}">${r.ok ? "Balanced" : "Check issues"}</span></td><td data-l=""><div class="acts"><button class="mini" data-open="${esc(r.id)}">Open</button></div></td></tr>`).join("") || `<tr><td colspan="5" class="small">No reports saved yet.</td></tr>`;
}
$("#rList").addEventListener("click", e => { const b = e.target.closest("[data-open]"); if (!b) return; const r = REPORTS.find(x => x.id === b.dataset.open); if (r) loadReport(r); });
$("#f5120").addEventListener("input", e => { if (e.target.matches("#rYear,#rPeriod") && !editing && !importedFrom) newReport(); else if (!e.target.matches("[data-lab]")) compute5120(); });
$("#rNew").addEventListener("click", () => { editing = null; $("#rImp").innerHTML = ""; newReport(); toast("Started a new report."); });
$("#f5120").addEventListener("submit", e => {
  e.preventDefault();
  const {issues, taxpaid, y, p} = compute5120();
  const bad = issues.filter(i => i[0] === "bad");
  if (bad.length) { $("#rErr").textContent = "Fix the items marked ✕ before saving."; return; }
  $("#rErr").textContent = "";
  const v = {}; $$("#gridA input[data-k], #gridB input[data-k]").forEach(i => { const n = +i.value; if (n > 0) v[i.dataset.k] = r2(n); });
  const lab = {}; $$("#f5120 [data-lab]").forEach(i => { if (i.value.trim()) lab[i.dataset.lab] = i.value.trim(); });
  const rec = {id: editing || uid(), y, p, end: ymd(periodEnd(y, p)), ver: $("#rVer").value, rName: $("#rName").value.trim(), rEin: $("#rEin").value.trim(), rReg: $("#rReg").value.trim(), remarks: $("#rRemarks").value.trim(), rProp: $("#rProp").value.trim(), rBy: $("#rBy").value.trim(), rDate: $("#rDate").value.trim(), lab, extra: extraVals, src: importedFrom, v, taxpaid: taxpaid.reduce((s, x) => s + x[1], 0), ok: !issues.length, saved: new Date().toISOString()};
  const dup = REPORTS.find(r => r.y === y && r.p === p && r.id !== rec.id && r.ver === rec.ver);
  if (dup) { $("#rErr").textContent = `A ${rec.ver.toLowerCase()} report for ${periodLabel(y, p)} already exists. Open it to edit, or choose Amended.`; return; }
  REPORTS = REPORTS.filter(r => r.id !== rec.id).concat(rec); store.set("localStorage", RK, REPORTS);
  log("Data", editing ? "TTB F 5120.17 updated" : "TTB F 5120.17 saved", `${periodLabel(y, p)} · ${rec.ver} · ${num(rec.taxpaid, 2)} gal taxpaid${rec.src ? " · from " + rec.src : ""}`, rec.ok ? "ok" : "warn");
  if ($("#rPush").checked && taxpaid.length) {
    REMS = REMS.filter(r => r.rep !== rec.id);
    taxpaid.forEach(([k, g]) => REMS.push({id: uid(), date: rec.end, cls: k, gal: r2(g), src: "5120", rep: rec.id}));
    save("rems");
    log("Taxation", "Removals added from TTB F 5120.17", `${periodLabel(y, p)} · ${num(rec.taxpaid, 2)} gal`, "ok");
  }
  editing = rec.id; $("#rSave").textContent = "Update report";
  toast(`Report for ${periodLabel(y, p)} saved.`); renderInput();
});


/* ---------- PDF import for TTB F 5120.17 ---------- */
const PART_NAMES = {3: "Part III: distilled spirits (proof gallons)", 4: "Part IV: materials received and used", 6: "Part VI: distilling material and vinegar stock", 7: "Part VII: in fermenters, end of period", 8: "Part VIII: nonbeverage wines", 9: "Part IX: special natural and 27 CFR 24.218 wines"};
const PART_ROWS = {
  3: ["On hand beginning of period", "Received", "Inventory gain", "Total", "Used", "Transferred to col. (e)", "Other", "Losses", "On hand end of period", "Total"],
  4: ["On hand beginning of period", "Received", "Juice or concentrate produced", "Total", "Used in wine production", "Used in juice or concentrate production", "Used in allied products", "Removed", "On hand end of period", "Total"],
  6: ["On hand beginning of period (storage tanks)", "Produced", "Received from other bonded wine premises", "Other", "Total", "Removed to distilled spirits plants", "Removed to other bonded wine premises", "Removed to vinegar plants", "Other", "On hand end of period (storage tanks)", "Total"],
  7: ["In fermenters (estimated quantity of liquid)"], 8: ["Produced", "Withdrawn"], 9: ["Produced", "Taxable removals", "On hand end of period"]
};
const TEXT_LABELS = {Text98: "Part III, line 7 description", Text29: "Part III, column (b) name", Text40: "Part III, column (c) name", Text44: "Part III, column (d) name", Text52: "Part III, column (f) name", Text53: "Part III, column (g) name", Text78: "Part III, column (h) name", Text54: "Part IV, column (e) material", Text55: "Part IV, column (f) material", Text56: "Part IV, column (g) material", Text57: "Part VI, column (a) description", Text58: "Part VI, column (b) description", Text59: "Part VI, column (c) description", Text60: "Part VI, column (d) description", Text107: "Part VI, line 4 description", Text108: "Part VI, line 9 description", "Text30.7": "Part VI, line 9, column (a)", "Text31.7": "Part VI, line 9, column (b)", "Text32.5": "Part VI, line 7, column (c)", "Text33.5": "Part VI, line 7, column (d)", Text73: "Part VII, column (a) description", Text74: "Part VII, column (b) description", Text75: "Part VII, column (c) description", Text76: "Part VII, column (d) description", Text77: "Part VII, column (e) description", "t7.1": "Part VII, line 1, total"};
const LAB_FIELDS = {"cb1.0": "A10", "cb1.1": "A11", "cb2.0": "A24", "cb2.1": "A25", "cb2.2": "A26", "cb2.3": "A27", "cb2.4": "A28", "cb3.0": "B5", "cb3.1": "B6", Text89: "B15", Text90: "B16", Text91: "B17"};
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const parseNum = s => { let t = String(s).trim().replace(/[$,\s]/g, ""); const neg = /^\(.*\)$/.test(t); t = t.replace(/[()]/g, ""); if (!/^-?\d*\.?\d+$/.test(t)) return NaN; const n = +t; return neg ? -n : n; };
const extraLabel = n => {
  if (TEXT_LABELS[n]) return TEXT_LABELS[n];
  let m = n.match(/^([a-i])([3-9])\.(\d+)$/);
  if (m) return `${PART_NAMES[m[2]].split(":")[0]}, line ${m[3]} (${(PART_ROWS[m[2]] || [])[m[3] - 1] || "item"}), column (${m[1]})`;
  return n;
};
function renderExtra() {
  const el = $("#rExtra");
  if (!extraVals.length) { el.innerHTML = ""; return; }
  el.innerHTML = `<h4 class="xh">Parts III to IX from the uploaded PDF</h4><p class="small" style="margin:0 0 8px">These values are kept with the report. This POC doesn't edit them.</p><div class="scroll"><table class="stack"><thead><tr><th>Field</th><th class="n">Value</th></tr></thead><tbody>${extraVals.map(([n, l, v]) => `<tr><td data-l="Field">${esc(l)}</td><td data-l="Value" class="n">${esc(v)}</td></tr>`).join("")}</tbody></table></div>`;
}

let pdfLib = null;
function loadPdfJs() {
  if (pdfLib) return Promise.resolve(pdfLib);
  return new Promise((ok, fail) => {
    const s = document.createElement("script"); s.src = "assets/vendor/pdf.min.js";
    s.onload = () => { const L = window.pdfjsLib; if (!L) return fail(new Error("PDF reader failed to load")); L.GlobalWorkerOptions.workerSrc = "assets/vendor/pdf.worker.min.js"; pdfLib = L; ok(L); };
    s.onerror = () => fail(new Error("PDF reader failed to load")); document.head.appendChild(s);
  });
}
function loadRects() {
  if (window.TTB5120_RECTS) return Promise.resolve(window.TTB5120_RECTS);
  return new Promise((ok, fail) => { const s = document.createElement("script"); s.src = "assets/ttb5120-map.js"; s.onload = () => ok(window.TTB5120_RECTS || {}); s.onerror = () => fail(new Error("Field map failed to load")); document.head.appendChild(s); });
}

async function readPdf(buf) {
  const L = await loadPdfJs();
  const doc = await L.getDocument({data: buf, isEvalSupported: false, disableFontFace: true}).promise;
  const p1 = await doc.getPage(1), tc1 = await p1.getTextContent();
  const text1 = tc1.items.map(i => i.str).join(" ").toUpperCase();
  const isForm = /WINE\s+PREMISES\s+OPERATIONS/.test(text1) || /5120\.17/.test(text1);
  const vals = {}; let mode = "form";
  const fo = await doc.getFieldObjects().catch(() => null);
  if (fo) for (const [name, arr] of Object.entries(fo)) {
    const w = arr.find(o => o.value != null && o.value !== "" && o.value !== "Off") || arr[0];
    const s = w && w.value != null ? String(w.value).replace(/_{2,}/g, " ").trim() : "";
    if (s && s !== "Off") vals[name] = s;
  }
  const hasData = Object.keys(vals).some(k => !/^(Text7|Text28|Text79)$/.test(k) && !(/Total$/.test(k)) && parseNum(vals[k]) !== 0);
  if (!hasData) {
    mode = "text"; const rects = await loadRects();
    for (let pn = 1; pn <= Math.min(2, doc.numPages); pn++) {
      const page = pn === 1 ? p1 : await doc.getPage(pn), tc = pn === 1 ? tc1 : await page.getTextContent();
      const byField = {};
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const x = it.transform[4] + (it.width || 0) / 2, y = it.transform[5] + (it.height || 6) / 3;
        for (const [name, r] of Object.entries(rects)) {
          if (r[0] !== pn) continue;
          const [x1, x2] = [Math.min(r[1], r[3]), Math.max(r[1], r[3])], [y1, y2] = [Math.min(r[2], r[4]), Math.max(r[2], r[4])];
          if (x >= x1 && x <= x2 && y >= y1 - 1 && y <= y2 + 1) { (byField[name] = byField[name] || []).push(it.str.trim()); break; }
        }
      }
      for (const [n, parts] of Object.entries(byField)) {
        const s = parts.join(" ").replace(/_{2,}/g, " ").replace(/\s+/g, " ").trim();
        if (!s || /^\d{1,2}\.$/.test(s) || /^(BF|BP)$/i.test(s)) continue;
        if (/^[a-i]\d\.|^t7|^i4/.test(n)) { if (!/^(BF|BP)$/i.test(s) && !isNaN(parseNum(s))) vals[n] = s; }
        else vals[n] = s;
      }
    }
  }
  return {vals, mode, isForm, pages: doc.numPages};
}

function applyPdf(vals, mode, fileName) {
  $$("#gridA input, #gridB input").forEach(i => i.value = "");
  ["rName", "rEin", "rReg", "rRemarks", "rProp", "rBy", "rDate"].forEach(id => $("#" + id).value = "");
  editing = null; $("#rSave").textContent = "Save report";
  const c = {header: 0, a: 0, b: 0, labels: 0, extra: 0}, warn = [], pdfTotals = {}; extraVals = [];
  const set = (sel, v) => { $(sel).value = v; c.header++; };
  if (vals.YEAR && /^\d{4}$/.test(vals.YEAR.trim())) {
    const y = vals.YEAR.trim(); if (![...$("#rYear").options].some(o => o.value === y)) $("#rYear").insertAdjacentHTML("beforeend", `<option>${esc(y)}</option>`);
    set("#rYear", y);
  } else if (vals.YEAR) warn.push(`Year "${vals.YEAR}" isn't a 4-digit year, so it wasn't used.`);
  const qmap = {1: "Q1", 3: "Q2", 2: "Q3", 4: "Q4"};
  if (vals.MONTH) {
    const t = vals.MONTH.trim().toLowerCase(), n = /^\d{1,2}$/.test(t) ? +t : MONTHS.indexOf(t.slice(0, 3)) + 1;
    if (n >= 1 && n <= 12) set("#rPeriod", "M" + n); else warn.push(`Month "${vals.MONTH}" wasn't recognised.`);
  } else if (vals.Chk1 && qmap[vals.Chk1]) set("#rPeriod", qmap[vals.Chk1]);
  else if (vals.YEAR) set("#rPeriod", "Y");
  if (/^(yes|on)$/i.test(vals["Check Box136"] || "")) set("#rVer", "Final report");
  else if (vals.Chk2 === "0") set("#rVer", "Amended"); else if (vals.Chk2 === "1") set("#rVer", "Original");
  for (const [f, id] of [["OPERATED_BY", "#rName"], ["EIN", "#rEin"], ["REGISTRY_NUMBER", "#rReg"], ["REMARKS", "#rRemarks"], ["PROPRIETOR", "#rProp"], ["TITLE", "#rBy"], ["DATE", "#rDate"]]) if (vals[f]) set(id, vals[f]);
  for (const [n, raw] of Object.entries(vals)) {
    const m = n.match(/^([a-f])([12])\.(\d+)(?:\.(\d))?$/);
    if (m) {
      const key = (m[2] === "1" ? "A" : "B") + m[3] + m[1], num_ = parseNum(raw);
      if (isNaN(num_)) { warn.push(`Section ${m[2] === "1" ? "A" : "B"} line ${m[3]} (${m[1]}): "${raw}" isn't a number.`); continue; }
      const sec = m[2] === "1" ? SEC_A : SEC_B, line = +m[3];
      if ([sec.inTotal, sec.outTotal, sec.end].includes(line)) { if (line === sec.end) pdfTotals[key] = num_; continue; }
      const el = $(`[data-k="${key}"]`);
      if (!el) { if (num_) warn.push(`Section ${m[2] === "1" ? "A" : "B"} line ${m[3]} (${m[1]}) is shaded on the form; ${raw} was skipped.`); continue; }
      if (num_ < 0) { warn.push(`Section ${m[2] === "1" ? "A" : "B"} line ${m[3]} (${m[1]}): negative value ${raw} was skipped.`); continue; }
      if (!num_) continue;
      el.value = r2((+el.value || 0) + num_); m[2] === "1" ? c.a++ : c.b++;
      continue;
    }
    if (LAB_FIELDS[n]) { const el = $(`[data-lab="${LAB_FIELDS[n]}"]`); if (el) { el.value = raw; c.labels++; } continue; }
    if (/^([a-i])([3-9])\.\d+$/.test(n) || TEXT_LABELS[n] || /^i4\.\d+$/.test(n)) {
      const lab = /^i4\.(\d+)$/.test(n) ? `Part IV, line ${n.split(".")[1]} (${PART_ROWS[4][n.split(".")[1] - 1]}), column (i)` : extraLabel(n);
      if (parseNum(raw) === 0) continue;
      extraVals.push([n, lab, raw]); c.extra++;
    }
  }
  importedFrom = fileName; renderExtra();
  compute5120();
  for (const [k, v] of Object.entries(pdfTotals)) {
    const shown = parseNum($(`[data-c="${k}"]`).textContent);
    if (r2(shown) !== r2(v)) warn.push(`The PDF shows ${num(v, 2)} for ${k[0] === "A" ? "Section A line 31" : "Section B line 20"} (${COLS.find(x => x[0] === k.slice(-1))[1]}), but the entries add up to ${num(shown, 2)}.`);
  }
  if (mode === "text") warn.push("This PDF has no form fields, so values were read from their position on the page. Checkboxes (quarter and version) can't be read this way, so check them.");
  const total = c.header + c.a + c.b + c.labels + c.extra;
  $("#rImp").innerHTML = `<div class="impok"><p><strong>${total} values mapped from ${esc(fileName)}.</strong> Review them below, then save the report.</p>
    <ul class="impl"><li><b>${c.header}</b> header and signature fields</li><li><b>${c.a}</b> Section A cells</li><li><b>${c.b}</b> Section B cells</li><li><b>${c.labels}</b> write-in line descriptions</li><li><b>${c.extra}</b> Parts III to IX values</li></ul>
    ${warn.length ? `<ul class="verdict">${warn.map(w => `<li class="warn"><b>!</b><span style="color:var(--ink)">${esc(w)}</span></li>`).join("")}</ul>` : ""}</div>`;
  $("#rPrev").textContent = "";
  log("Data", "TTB F 5120.17 PDF imported", `${fileName} · ${total} values mapped${warn.length ? ` · ${warn.length} to check` : ""}`, warn.length ? "warn" : "ok");
  return total;
}

async function importFile(file) {
  const box = $("#rImp");
  if (!file) return;
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") { box.innerHTML = `<p class="err">That file isn't a PDF.</p>`; return; }
  if (file.size > 15 * 1024 * 1024) { box.innerHTML = `<p class="err">That PDF is over 15 MB. Upload a smaller file.</p>`; return; }
  box.innerHTML = `<p class="small">Reading ${esc(file.name)}…</p>`;
  try {
    const {vals, mode, isForm} = await readPdf(new Uint8Array(await file.arrayBuffer()));
    if (!isForm) { box.innerHTML = `<p class="err">This doesn't look like TTB F 5120.17 (Report of Wine Premises Operations). Upload that form.</p>`; log("Data", "PDF import rejected", `${file.name} · not TTB F 5120.17`, "bad"); return; }
    const meaningful = Object.entries(vals).some(([n, v]) => (/^[a-i]\d\.|^i4\.|^t7\./.test(n) && parseNum(v) > 0) || (["OPERATED_BY", "EIN", "REGISTRY_NUMBER", "REMARKS", "PROPRIETOR"].includes(n) && v));
    if (!meaningful) { box.innerHTML = `<p class="err">This PDF has no values filled in. Upload a completed TTB F 5120.17.</p>`; return; }
    if (!Object.keys(vals).length) { box.innerHTML = `<p class="err">No values found. If this is a scanned image, it needs text recognition (OCR), which this POC doesn't do yet.</p>`; return; }
    const n = applyPdf(vals, mode, file.name);
    toast(`${n} values mapped from the PDF.`);
    $("#f5120").scrollIntoView({behavior: "smooth", block: "start"});
  } catch (e) {
    box.innerHTML = `<p class="err">${/password/i.test(e && e.message) ? "This PDF is password-protected. Remove the password and try again." : "Couldn't read this PDF. It may be damaged."}</p>`;
  }
}
$("#rFile").addEventListener("change", e => { importFile(e.target.files[0]); e.target.value = ""; });
const dz = $("#rDrop");
["dragenter", "dragover"].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add("over"); }));
["dragleave", "drop"].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove("over"); }));
dz.addEventListener("drop", e => importFile(e.dataTransfer.files[0]));

/* =========================================================
   TTB audit readiness (Tax Audit Division)
   ========================================================= */
const EK = "cl_engage_v1", TK = "cl_returns_v1", MK = "cl_auditman_v1";
let ENG = store.get("localStorage", EK, null) || {type: "", letter: "", from: "", to: "", aud: "", phase: 0, notes: "", tir: {}};
let RETURNS = load(TK, () => []);
let MAN = store.get("localStorage", MK, null) || {year: yr, freq: "quarterly", inv: "", cbma: true, ans: {}};
const saveMan = () => store.set("localStorage", MK, MAN);
const PHASES = [["Planning", "Engagement letter and Taxpayer Information Request"], ["Opening conference", "Scope, timeline and winery tour"], ["Fieldwork", "Auditors trace records on site"], ["Closing conference", "Findings and corrective actions discussed"], ["Management letter", "Tax adjustments, violations, control weaknesses"]];
const TIR = [["ret", "Support for excise tax returns (TTB F 5000.24), including tax adjustments"], ["rep", "Support for reports of wine operations (TTB F 5120.17)"], ["dl", "Electronic data of removals and sales (Excel or similar)"], ["rem", "Removal records: sales invoices and bills of lading"], ["inv", "Inventory records: count sheets, variances, reconciliation worksheets"], ["cbma", "CBMA credit calculations and supporting documents"], ["clm", "Claims: losses, credits, exports, abatements, refunds"]];
const MONTH_N = m => new Date(2000, m - 1, 1).toLocaleString("en-US", {month: "short"});

const periodStart = (y, p) => p === "Y" ? new Date(y, 0, 1) : p[0] === "Q" ? new Date(y, (+p[1] - 1) * 3, 1) : new Date(y, +p.slice(1) - 1, 1);
const endVal = (r, sec, key, c) => r2(sec.inLines.reduce((s, [n]) => s + (r.v[key + n + c] || 0), 0) - sec.outLines.reduce((s, [n]) => s + (r.v[key + n + c] || 0), 0));
const sumLines = (reps, keys) => reps.reduce((s, r) => s + keys.reduce((t, k) => t + COLS.reduce((u, [c]) => u + (r.v[k + c] || 0), 0), 0), 0);
function reportTax(year, cbma) {
  const reps = REPORTS.filter(r => r.y === year).sort((a, b) => a.end.localeCompare(b.end)); let run = 0, credit = 0; const out = {};
  for (const r of reps) {
    let t = 0;
    for (const [c, , k] of COLS) { const g = (r.v["A14" + c] || 0) + (r.v["B8" + c] || 0); if (g > 0) { const ft = fedTax(TAX_CLASSES.find(x => x.k === k), g, run, cbma); t += ft.net; credit += ft.credit; run += g; } }
    out[r.id] = r2(t);
  }
  return {out, credit, gal: run};
}
function yearPeriods(y, freq) {
  const L = [];
  if (freq === "annual") L.push([new Date(y, 0, 1), new Date(y, 11, 31)]);
  if (freq === "quarterly") for (let q = 0; q < 4; q++) L.push([new Date(y, q * 3, 1), new Date(y, q * 3 + 3, 0)]);
  if (freq === "semimonthly") for (let m = 0; m < 12; m++) { L.push([new Date(y, m, 1), new Date(y, m, 15)]); L.push([new Date(y, m, 16), new Date(y, m + 1, 0)]); }
  return L.map(([s, e]) => ({key: `${freq}:${ymd(s)}`, s, e, due: dueFrom(e), label: freq === "annual" ? `Calendar year ${y}` : freq === "quarterly" ? `Q${Math.floor(s.getMonth() / 3) + 1} ${y}` : `${fmtDate(s)} – ${fmtDate(e)}`}));
}
const taxInPeriod = (p, taxMap) => r2(REPORTS.filter(r => r.end >= ymd(p.s) && r.end <= ymd(p.e)).reduce((s, r) => s + (taxMap[r.id] || 0), 0));

function auditChecks() {
  const y = MAN.year, reps = REPORTS.filter(r => r.y === y), {out: taxMap, credit} = reportTax(y, MAN.cbma);
  const M = (id, title, detail) => { const a = (MAN.ans || {})[id]; return {id, title, detail, manual: true, s: a === "yes" ? "ok" : a === "no" ? "bad" : a === "na" ? "na" : "todo"}; };
  const NA = (id, title, detail) => ({id, title, detail, s: "na"});
  const G1 = [], G2 = [], G3 = [], G4 = [];
  // Reports filed
  const dueMonths = []; for (let m = 1; m <= 12; m++) { const d = new Date(y, m, 0); d.setDate(d.getDate() + 15); if (d <= today) dueMonths.push(m); }
  const covered = m => reps.some(r => r.p === "M" + m || r.p === "Y" || (r.p[0] === "Q" && Math.ceil(m / 3) === +r.p[1]));
  const missing = dueMonths.filter(m => !covered(m));
  G1.push(!dueMonths.length ? NA("rep", "TTB F 5120.17 reports filed on time", `No reports were due yet for ${y}.`)
    : missing.length ? {id: "rep", title: "TTB F 5120.17 reports filed on time", s: "bad", detail: `No report recorded for ${missing.map(MONTH_N).join(", ")} ${y}. Reports are due by the 15th day after each period; late filing is a common TTB finding. Upload them in Input Data.`}
    : {id: "rep", title: "TTB F 5120.17 reports filed on time", s: "ok", detail: `Every report due for ${y} so far is recorded (${dueMonths.length} month${dueMonths.length === 1 ? "" : "s"}).`});
  const unbal = reps.filter(r => !r.ok);
  G1.push(!reps.length ? NA("bal", "Reports are complete and accurate", "No reports recorded for this period.") : unbal.length ? {id: "bal", title: "Reports are complete and accurate", s: "warn", detail: `${unbal.map(r => periodLabel(r.y, r.p)).join(", ")} saved with open issues. Open the report in Input Data to fix them.`} : {id: "bal", title: "Reports are complete and accurate", s: "ok", detail: `All ${reps.length} report${reps.length === 1 ? "" : "s"} balance.`});
  // Returns filed / timely / match
  const pers = yearPeriods(y, MAN.freq).filter(p => p.due <= today), retOf = p => RETURNS.find(r => r.key === p.key);
  const taxable = pers.filter(p => taxInPeriod(p, taxMap) > 0);
  const notFiled = taxable.filter(p => !retOf(p) || !retOf(p).filed), late = pers.filter(p => { const r = retOf(p); return r && r.filed && parseD(r.filed) > p.due; }), latePay = pers.filter(p => { const r = retOf(p); return r && r.paid && parseD(r.paid) > p.due; });
  G1.push(!reps.length ? NA("retf", "Excise tax returns (5000.24) filed and paid on time", "No 5120.17 reports yet, so no taxable removals to check.")
    : !taxable.length ? NA("retf", "Excise tax returns (5000.24) filed and paid on time", (() => { const nx = yearPeriods(y, MAN.freq).find(p => p.due > today && taxInPeriod(p, taxMap) > 0); return nx ? `No returns with tax due yet. Next: ${nx.label}, due ${fmtDate(nx.due)}.` : "No taxpaid removals in a period that has ended, so no returns were due."; })())
    : (notFiled.length || late.length || latePay.length) ? {id: "retf", title: "Excise tax returns (5000.24) filed and paid on time", s: "bad", detail: [notFiled.length ? `Not recorded: ${notFiled.map(p => p.label).join(", ")}.` : "", late.length ? `Filed late: ${late.map(p => p.label).join(", ")}.` : "", latePay.length ? `Paid late: ${latePay.map(p => p.label).join(", ")}.` : ""].filter(Boolean).join(" ")}
    : {id: "retf", title: "Excise tax returns (5000.24) filed and paid on time", s: "ok", detail: `${taxable.length} return${taxable.length === 1 ? "" : "s"} due, all filed and paid on time.`});
  const allPers = yearPeriods(y, MAN.freq).filter(p => p.due <= today || retOf(p));
  const mism = allPers.map(p => [p, retOf(p)]).filter(([p, r]) => r && r.amount != null && Math.abs(r.amount - taxInPeriod(p, taxMap)) > 1);
  const withRet = allPers.filter(p => retOf(p) && retOf(p).amount != null);
  G1.push(!withRet.length ? NA("retm", "Tax paid matches taxpaid removals", "Record your excise returns to reconcile them.") : mism.length ? {id: "retm", title: "Tax paid matches taxpaid removals", s: "bad", detail: mism.map(([p, r]) => `${p.label}: paid ${usd(r.amount)}, removals show ${usd(taxInPeriod(p, taxMap))}`).join("; ") + ". Auditors trace 5120.17 removals to 5000.24 returns."} : {id: "retm", title: "Tax paid matches taxpaid removals", s: "ok", detail: `${withRet.length} return${withRet.length === 1 ? "" : "s"} reconciled to the 5120.17 reports.`});
  G1.push(M("remdocs", "Removal documents are complete", "Taxable and nontaxable removals each have an invoice or bill of lading with all required information."));
  // Inventory
  const invAge = MAN.inv ? Math.round((today - parseD(MAN.inv)) / 864e5) : null;
  G2.push(invAge == null ? {id: "inv", title: "Annual physical inventory taken", s: "bad", detail: "Enter the date of your last physical inventory above. Skipping the annual inventory is a common finding."} : invAge > 365 ? {id: "inv", title: "Annual physical inventory taken", s: "bad", detail: `Last inventory was ${invAge} days ago (${fmtDate(parseD(MAN.inv))}). Take one at least once a year.`} : {id: "inv", title: "Annual physical inventory taken", s: "ok", detail: `Last inventory ${fmtDate(parseD(MAN.inv))}.`});
  const all = [...REPORTS].sort((a, b) => a.end.localeCompare(b.end)), breaks = [];
  for (let i = 1; i < all.length; i++) {
    const a = all[i - 1], b = all[i], next = parseD(a.end); next.setDate(next.getDate() + 1);
    if (b.y !== y || ymd(next) !== ymd(periodStart(b.y, b.p))) continue;
    for (const [sec, key, nm] of [[SEC_A, "A", "bulk"], [SEC_B, "B", "bottled"]]) for (const [c, cl] of COLS) { const e = endVal(a, sec, key, c), s = b.v[key + "1" + c] || 0; if (r2(e) !== r2(s)) breaks.push(`${periodLabel(b.y, b.p)} ${nm} ${cl.toLowerCase()}: begins ${num(s, 2)}, previous end ${num(e, 2)}`); }
  }
  G2.push(all.filter(r => r.y === y).length < 2 && !breaks.length ? NA("cont", "Inventory carries forward between reports", "Needs two consecutive reports to check.") : breaks.length ? {id: "cont", title: "Inventory carries forward between reports", s: "bad", detail: breaks.slice(0, 4).join("; ") + (breaks.length > 4 ? `; and ${breaks.length - 4} more` : "") + ". The audit trail breaks when on hand beginning doesn't equal the previous on hand end."} : {id: "cont", title: "Inventory carries forward between reports", s: "ok", detail: "On hand beginning matches the previous report's on hand end."});
  const sh = sumLines(reps, ["B19"]), loss = sumLines(reps, ["A29", "A30"]), brk = sumLines(reps, ["B18"]);
  G2.push(sh > 0 ? M("short", "Tax paid on inventory shortages", `${num(sh, 2)} gal of bottled wine shortages reported in ${y}. Pay tax on them or explain them in Part X.`) : NA("short", "Tax paid on inventory shortages", "No bottled wine shortages reported."));
  G2.push(loss > 0 ? M("loss", "Bulk wine loss claims filed (TTB F 5620.8)", `${num(loss, 2)} gal of bulk losses reported in ${y}.`) : NA("loss", "Bulk wine loss claims filed (TTB F 5620.8)", "No bulk wine losses reported."));
  G2.push(brk > 0 ? M("brk", "Breakage is supported by records", `${num(brk, 2)} gal of breakage reported in ${y}.`) : NA("brk", "Breakage is supported by records", "No breakage reported."));
  G2.push(M("dest", "Notices of destruction filed", "File a notice before destroying wine. Choose N/A if you destroyed none."));
  // Bonded operations and permits
  const tib = sumLines(reps, ["A7", "A15", "B3", "B9"]);
  G3.push(tib > 0 ? M("tib", "Transfers in bond gauged and documented", `${num(tib, 2)} gal received or transferred in bond in ${y}.`) : NA("tib", "Transfers in bond gauged and documented", "No transfers in bond reported."));
  G3.push(M("prod", "Production records kept for every operation", "A dedicated record for each operation, with all mandatory information."));
  G3.push(M("perm", "Permits and registrations up to date", "Updated after any change in ownership, address, officers or operations."));
  G3.push(M("bond", "Bond coverage is adequate", "Bond amount covers your tax liability, unless you're exempt as a quarterly or annual filer."));
  G3.push(M("keep", "Records kept at least 3 years and traceable", "From daily records to summaries, to 5120.17 reports, to 5000.24 returns."));
  // Exports and CBMA
  const exp = sumLines(reps, ["B12"]);
  G4.push(exp > 0 ? M("exp", "Proof of export kept for every export", `${num(exp, 2)} gal removed for export in ${y}.`) : NA("exp", "Proof of export kept for every export", "No exports reported."));
  G4.push(MAN.cbma && credit > 0 ? M("cbma", "CBMA credits calculated and documented", `Removals in ${y} earn about ${usd(credit)} in small-producer credits. Keep the calculation and support.`) : NA("cbma", "CBMA credits calculated and documented", MAN.cbma ? "No taxpaid removals reported yet." : "You don't claim the CBMA credit."));
  return [["Returns, reports and removals", G1], ["Inventory", G2], ["Bonded operations and permits", G3], ["Exports and CBMA", G4]];
}

const XS = {ok: ["ok", "✓", "Pass"], bad: ["bad", "✕", "Issue"], warn: ["warn", "!", "Review"], todo: ["todo", "?", "Confirm"], na: ["na", "–", "N/A"]};
function renderAuditTTB() {
  if (!$("#xYear").options.length) $("#xYear").innerHTML = [yr, yr - 1, yr - 2].map(y => `<option value="${y}">Calendar year ${y}</option>`).join("");
  $("#xYear").value = MAN.year; $("#xFreq").value = MAN.freq; $("#xInv").value = MAN.inv || ""; $("#xCbma").checked = !!MAN.cbma;
  const groups = auditChecks(), items = groups.flatMap(g => g[1]), appl = items.filter(i => i.s !== "na"), pass = appl.filter(i => i.s === "ok").length;
  const pct = appl.length ? Math.round(pass / appl.length * 100) : 0, issues = appl.filter(i => i.s === "bad").length, todo = appl.filter(i => i.s === "todo").length;
  const tone = pct >= 85 ? "ok" : pct >= 60 ? "warn" : "bad";
  $("#xScore").innerHTML = `<div class="ring ${tone}" style="--p:${pct}"><b>${pct}%</b></div><div><p class="big2">Audit readiness for ${MAN.year}</p><p class="small" style="margin:2px 0 0">${pass} of ${appl.length} checks pass · ${issues} issue${issues === 1 ? "" : "s"} · ${todo} to confirm</p></div>`;
  $("#xGroups").innerHTML = groups.map(([name, list]) => `<div class="panel xg"><h3 class="ph3">${esc(name)}</h3><ul class="xl">${list.map(i => { const [cls, ic, lab] = XS[i.s]; const a = (MAN.ans || {})[i.id];
    return `<li class="xi ${cls}"><span class="xic" aria-hidden="true">${ic}</span><div><div class="xt"><b>${esc(i.title)}</b><span class="pill ${cls === "todo" ? "warn" : cls === "na" ? "" : cls}">${lab}</span></div><p>${esc(i.detail)}</p>${i.manual ? `<div class="seg ans" data-q="${i.id}" role="group" aria-label="${esc(i.title)}">${[["yes", "Yes"], ["no", "No"], ["na", "N/A"]].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${a === v}">${l}</button>`).join("")}</div>` : ""}</div></li>`; }).join("")}</ul></div>`).join("");
  renderEngagement(); renderReturns();
}
$("#xGroups").addEventListener("click", e => {
  const b = e.target.closest(".ans button"); if (!b) return;
  const q = b.closest(".ans").dataset.q; MAN.ans = MAN.ans || {}; MAN.ans[q] = b.dataset.v; saveMan();
  log("Audit", "Audit check answered", `${q}: ${b.textContent}`, b.dataset.v === "no" ? "warn" : "ok"); renderAuditTTB();
});
$("#xYear").addEventListener("change", () => { MAN.year = +$("#xYear").value; saveMan(); renderAuditTTB(); });
$("#xFreq").addEventListener("change", () => { MAN.freq = $("#xFreq").value; saveMan(); renderAuditTTB(); });
$("#xInv").addEventListener("change", () => { MAN.inv = $("#xInv").value; saveMan(); log("Audit", "Physical inventory date set", MAN.inv || "cleared", "ok"); renderAuditTTB(); });
$("#xCbma").addEventListener("change", () => { MAN.cbma = $("#xCbma").checked; saveMan(); renderAuditTTB(); });

function renderEngagement() {
  [["eType", "type"], ["eLetter", "letter"], ["eFrom", "from"], ["eTo", "to"], ["eAud", "aud"], ["eNotes", "notes"]].forEach(([id, k]) => { if (document.activeElement !== $("#" + id)) $("#" + id).value = ENG[k] || ""; });
  $("#ePhases").innerHTML = PHASES.map(([t, d], i) => `<li class="${i < ENG.phase ? "done" : i === ENG.phase && ENG.type ? "cur" : ""}"><button type="button" data-ph="${i}" ${ENG.type ? "" : "disabled"}><b>${esc(t)}</b><span>${esc(d)}</span></button></li>`).join("");
  $("#eTir").innerHTML = TIR.map(([k, t]) => { const v = (ENG.tir || {})[k] || ""; return `<li><span>${esc(t)}</span><select data-tir="${k}" aria-label="${esc(t)} status">${[["", "Not started"], ["wip", "Gathering"], ["ok", "Ready"]].map(([o, l]) => `<option value="${o}"${o === v ? " selected" : ""}>${l}</option>`).join("")}</select></li>`; }).join("");
}
const saveEng = () => store.set("localStorage", EK, ENG);
$("#ePhases").addEventListener("click", e => { const b = e.target.closest("[data-ph]"); if (!b) return; ENG.phase = +b.dataset.ph; saveEng(); log("Audit", "Audit phase updated", PHASES[ENG.phase][0], "ok"); renderEngagement(); });
$("#eTir").addEventListener("change", e => { const s = e.target.closest("[data-tir]"); if (!s) return; ENG.tir = ENG.tir || {}; ENG.tir[s.dataset.tir] = s.value; saveEng(); log("Audit", "Information request item updated", `${TIR.find(t => t[0] === s.dataset.tir)[1]}: ${s.options[s.selectedIndex].text}`, "ok"); });
$("#eType").addEventListener("change", () => { ENG.type = $("#eType").value; renderEngagement(); });
$("#eSave").addEventListener("click", () => {
  const f = $("#eFrom").value, t = $("#eTo").value;
  if (f && t && t < f) { $("#eMsg").innerHTML = `<span class="bad">The audit period end is before its start.</span>`; return; }
  Object.assign(ENG, {type: $("#eType").value, letter: $("#eLetter").value, from: f, to: t, aud: $("#eAud").value.trim(), notes: $("#eNotes").value.trim()});
  saveEng(); log("Audit", "Audit engagement saved", ENG.type ? `${ENG.type} · ${PHASES[ENG.phase][0]}` : "No audit open", "ok");
  $("#eMsg").innerHTML = `<span class="ok">Saved.</span>`; renderEngagement();
});

function renderReturns() {
  const y = MAN.year, pers = yearPeriods(y, MAN.freq), {out: taxMap} = reportTax(y, MAN.cbma);
  const cur = $("#tPer").value; $("#tPer").innerHTML = pers.map(p => `<option value="${p.key}">${esc(p.label)} · due ${fmtDate(p.due)}</option>`).join("");
  if (pers.some(p => p.key === cur)) $("#tPer").value = cur; else { const d = pers.filter(p => p.due <= today).pop(); if (d) $("#tPer").value = d.key; }
  const rows = pers.filter(p => p.due <= today || RETURNS.some(r => r.key === p.key));
  $("#tRec").innerHTML = rows.map(p => {
    const r = RETURNS.find(x => x.key === p.key), calc = taxInPeriod(p, taxMap); let res;
    if (!r) res = calc > 0 ? ["bad", "Not recorded"] : ["", "No tax due"];
    else if (parseD(r.filed) > p.due) res = ["bad", "Filed late"];
    else if (r.paid && parseD(r.paid) > p.due) res = ["bad", "Paid late"];
    else if (Math.abs(r.amount - calc) > 1) res = ["bad", `Off by ${usd(Math.abs(r.amount - calc))}`];
    else res = ["ok", "Matches"];
    return `<tr><td data-l="Period">${esc(p.label)}</td><td data-l="Due" class="n">${fmtDate(p.due)}</td><td data-l="Filed" class="n">${r && r.filed ? fmtDate(parseD(r.filed)) : "–"}</td><td data-l="Per 5120.17" class="n">${usd(calc)}</td><td data-l="Paid" class="n">${r ? usd(r.amount) : "–"}</td><td data-l="Result">${res[0] ? `<span class="pill ${res[0]}">${res[1]}</span>` : `<span class="small">${res[1]}</span>`}</td><td data-l="">${r && isAdmin() ? `<button class="mini danger" data-rdel="${esc(r.id)}">Remove</button>` : ""}</td></tr>`;
  }).join("") || `<tr><td colspan="7" class="small">No return periods have ended yet in ${y}.</td></tr>`;
}
$("#fRet").addEventListener("submit", e => {
  e.preventDefault(); const err = $("#tErr"); err.textContent = "";
  const key = $("#tPer").value, filed = $("#tFiled").value, paid = $("#tPaid").value, amt = $("#tAmt").value;
  if (!key) { err.textContent = "Choose a return period."; return; }
  if (!filed) { err.textContent = "Enter the date the return was filed."; $("#tFiled").focus(); return; }
  if (amt === "" || +amt < 0) { err.textContent = "Enter the tax paid (0 or more)."; $("#tAmt").focus(); return; }
  if (parseD(filed) > today || (paid && parseD(paid) > today)) { err.textContent = "Filed and paid dates can't be in the future."; return; }
  const p = yearPeriods(MAN.year, MAN.freq).find(x => x.key === key);
  RETURNS = RETURNS.filter(r => r.key !== key).concat({id: uid(), key, filed, paid, amount: r2(+amt)}); store.set("localStorage", TK, RETURNS);
  const late = parseD(filed) > p.due;
  log("Audit", "Excise return recorded", `${p.label} · ${usd(+amt)} · filed ${filed}${late ? " (late)" : ""}`, late ? "warn" : "ok");
  e.target.reset(); toast("Return saved."); renderAuditTTB();
});
$("#tRec").addEventListener("click", e => { const b = e.target.closest("[data-rdel]"); if (!b || !isAdmin()) return; const r = RETURNS.find(x => x.id === b.dataset.rdel); RETURNS = RETURNS.filter(x => x !== r); store.set("localStorage", TK, RETURNS); log("Audit", "Excise return removed", r.key, "warn"); renderAuditTTB(); });

/* =========================================================
   Start
   ========================================================= */
calcTax(); calcState(); renderDue();
route();
}
