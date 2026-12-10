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
   Sample business data
   ========================================================= */
const WINES = [
  {id: "w1", name: "Ridgeback Cabernet", abv: 14.5, cola: "24117001000231", colaOk: true},
  {id: "w2", name: "Lowfield Pinot Noir", abv: 13.2, cola: "24131001000418", colaOk: true},
  {id: "w3", name: "Glasshouse Riesling", abv: 11.8, cola: "24160001000552", colaOk: true},
  {id: "w4", name: "Coastline Chardonnay", abv: 13.6, cola: "24102001000127", colaOk: true},
  {id: "w5", name: "Paso Garnacha Rosé", abv: 12.5, cola: "Pending review", colaOk: false},
  {id: "w6", name: "Basalt Brut", abv: 12, cola: "24088001000309", colaOk: true}
];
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
const PERMITS = [
  ["Direct Shipper", "CA", "2027-06-30"], ["Direct Shipper", "NY", "2027-02-28"], ["Direct Shipper", "TX", "2026-12-31"],
  ["Direct Shipper", "FL", "2027-09-30"], ["Direct Wine Shipper License", "AL", "2026-11-30"], ["Direct Shipper", "MN", "2027-04-30"]
];
const permitFor = st => PERMITS.find(p => p[1] === st);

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
const AUDIT_KEY = "cl_audit_v1";
let audit = store.get("localStorage", AUDIT_KEY, null);
if (!Array.isArray(audit)) {
  const ago = (d, h, m) => { const t = new Date(); t.setDate(t.getDate() - d); t.setHours(h, m, 0, 0); return t.toISOString(); };
  audit = [
    [0, 9, 12, "admin@cellarline.app", "Access", "Signed in", "Password sign-in", "ok"],
    [1, 17, 40, "maria@cellarline.app", "Compliance", "Shipment check", "Ridgeback Cabernet · 6 bottles to CA", "ok"],
    [1, 16, 5, "maria@cellarline.app", "Compliance", "Shipment check", "Basalt Brut · 2 bottles to UT: state does not allow winery DTC", "bad"],
    [1, 11, 22, "jon@cellarline.app", "Taxation", "Federal excise calculated", "Still wine, 16% ABV or less · 2,400.0 gal · net $168.00", "ok"],
    [2, 15, 2, "unknown@example.com", "Access", "Sign-in failed", "Unknown email", "bad"],
    [2, 10, 31, "admin@cellarline.app", "Users", "User registered", "jon@cellarline.app · Standard user", "ok"],
    [3, 14, 18, "maria@cellarline.app", "Compliance", "Shipment check", "Glasshouse Riesling · 36 bottles to MN: exceeds 2-case cap", "bad"],
    [3, 9, 50, "admin@cellarline.app", "Compliance", "Permit renewal reminder", "TX Direct Shipper expires 2026-12-31", "warn"],
    [4, 13, 6, "admin@cellarline.app", "Users", "User registered", "maria@cellarline.app · Standard user", "ok"]
  ].map(r => ({t: ago(r[0], r[1], r[2]), u: r[3], c: r[4], a: r[5], d: r[6], r: r[7]}));
  store.set("localStorage", AUDIT_KEY, audit);
}
function log(c, a, d, r = "ok", user) {
  const s = session();
  audit.unshift({t: new Date().toISOString(), u: user || (s && s.email) || "anonymous", c, a, d, r});
  if (audit.length > 1000) audit.length = 1000;
  store.set("localStorage", AUDIT_KEY, audit);
}

/* =========================================================
   Users, password hashing, session
   ========================================================= */
const USERS_KEY = "cl_users_v1", SESSION_KEY = "cl_session_v1", LOCK_KEY = "cl_lock_v1";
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
  users = [{email: "admin@cellarline.app", role: "admin", salt: "N8Ww49XITs3Qv/Sw+SM0XA==", hash: "dItDjaFrsM00W3RAp4BvxikG96bVWItn49jyHWO3lMw=", iter: ITER, created: new Date().toISOString(), last: null, active: true}];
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
const VIEWS = ["home", "login", "compliance", "audit", "taxation", "users"];
const PROTECTED = {compliance: "Compliance", audit: "Audit", taxation: "Taxation", users: "Users"};
let pending = null;

function chrome() {
  const s = session();
  $$("[data-guest]").forEach(e => e.hidden = !!s);
  $$("[data-auth]").forEach(e => e.hidden = !s);
  $$("[data-admin]").forEach(e => e.hidden = !(s && s.role === "admin"));
  $("#whoEmail").textContent = s ? s.email : "";
}
function show(v) {
  VIEWS.forEach(x => $("#v-" + x).classList.toggle("on", x === v));
  $$("#nav a").forEach(a => a.setAttribute("aria-current", a.getAttribute("href") === "#" + v ? "page" : "false"));
  if (v === "audit") renderAudit(true);
  if (v === "users") renderUsers();
  if (v === "compliance") renderCompliance();
  if (v === "login") setTimeout(() => $("#lemail").focus(), 50);
}
function route() {
  chrome();
  const h = location.hash.slice(1);
  let v = VIEWS.includes(h) ? h : "home";
  const s = session();
  if (v === "login" && s) { location.replace("#home"); return; }
  if (PROTECTED[v] && !s) {
    pending = v;
    $("#loginNote").textContent = `Log in to open ${PROTECTED[v]}.`;
    v = "login";
  } else if (v === "users" && s.role !== "admin") {
    toast("Only administrators can open Users.");
    location.replace("#home"); return;
  } else if (v === "login") {
    $("#loginNote").textContent = "Use the account your administrator created for you.";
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
  if (!email || !pw) { err.textContent = "Enter your email and password."; return; }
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
      err.textContent = u && !u.active && sameStr(h, u.hash) ? "This account is disabled. Contact your administrator." : "Email or password is incorrect.";
      return;
    }
    delete locks[email]; store.set("sessionStorage", LOCK_KEY, locks);
    u.last = new Date().toISOString(); saveUsers();
    store.set("sessionStorage", SESSION_KEY, {email: u.email, seen: Date.now()});
    log("Access", "Signed in", "Password sign-in", "ok", u.email);
    $("#loginForm").reset();
    toast(`Signed in as ${u.email}`);
    const go = pending || "home"; pending = null;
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

/* =========================================================
   Compliance
   ========================================================= */
$$(".tabs [role=tab]").forEach(t => t.addEventListener("click", () => selectTab(t)));
$(".tabs").addEventListener("keydown", e => {
  if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
  const tabs = $$(".tabs [role=tab]"), i = tabs.indexOf(document.activeElement);
  const n = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); selectTab(n);
});
function selectTab(t) {
  $$(".tabs [role=tab]").forEach(x => { const on = x === t; x.setAttribute("aria-selected", on); x.tabIndex = on ? 0 : -1; $("#" + x.getAttribute("aria-controls")).hidden = !on; });
}

let seller = "winery";
function check(st, sel, w, nBottles, ytdCases) {
  const r = RULES[st], out = [], allowed = sel === "winery" ? r.winery : r.retail;
  out.push({s: "ok", t: "Buyer age verified (21+) by ID service"});
  out.push(w.colaOk ? {s: "ok", t: `${w.name} has an approved federal label (COLA)`} : {s: "bad", t: `${w.name} has no approved COLA yet`});
  out.push({s: allowed ? "ok" : "bad", t: allowed ? `${r.name} accepts ${sel} direct shipments` : `${r.name} does not allow ${sel} direct shipments`});
  if (allowed) {
    const p = permitFor(st), dl = p ? daysTo(p[2]) : -1;
    out.push(!p ? {s: "bad", t: `No shipping permit on file for ${st}`} : dl < 0 ? {s: "bad", t: `${st} permit expired ${-dl} days ago`} : dl < 45 ? {s: "warn", t: `${st} permit valid, renews in ${dl} days`} : {s: "ok", t: `${st} permit valid until ${p[2]}`});
    if (r.cap) { const after = ytdCases + nBottles / 12; out.push(after > r.cap ? {s: "bad", t: `Exceeds ${r.cap}-case annual cap (${after.toFixed(1)} cases after this shipment)`} : {s: "ok", t: `Within ${r.cap}-case annual cap (${after.toFixed(1)} after shipment)`}); }
  }
  if (nBottles < 1) out.push({s: "bad", t: "Shipment has no bottles"});
  out.push({s: "ok", t: "Carrier will require an adult signature"});
  return out;
}
function runCheck() {
  const st = $("#state").value, w = WINES.find(x => x.id === $("#wine").value);
  const nb = Math.max(0, Math.floor(+$("#nb").value || 0)), ytd = Math.max(0, +$("#ytd").value || 0);
  const res = check(st, seller, w, nb, ytd);
  $("#verdict").innerHTML = res.map(x => `<li class="${x.s}"><b>${ICON[x.s]}</b><span style="color:var(--ink)">${esc(x.t)}</span></li>`).join("");
  const fail = res.find(x => x.s === "bad"), warn = res.find(x => x.s === "warn");
  $("#msg").innerHTML = fail ? `<span class="bad">This shipment would be blocked.</span>` : "";
  return {st, w, nb, fail, warn};
}
$("#state").innerHTML = Object.entries(RULES).map(([k, r]) => `<option value="${k}">${esc(r.name)} (${k})</option>`).join("");
$("#wine").innerHTML = WINES.map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join("");
$("#seller").addEventListener("click", e => {
  const v = e.target.dataset.v; if (!v) return; seller = v;
  $$("#seller button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === v)); runCheck();
});
["#state", "#ytd", "#nb", "#wine"].forEach(s => $(s).addEventListener("input", runCheck));
$("#checkout").addEventListener("click", () => {
  const r = runCheck();
  const detail = `${r.w.name} · ${r.nb} bottles to ${r.st}` + (r.fail ? `: ${r.fail.t}` : "");
  log("Compliance", "Shipment check", detail, r.fail ? "bad" : r.warn ? "warn" : "ok");
  $("#msg").innerHTML = r.fail ? `<span class="bad">Blocked shipment logged in Audit.</span>` : `<span class="ok">Passed shipment logged in Audit.</span>`;
});

function renderCompliance() {
  const q = periods("quarterly", 1)[0];
  const fdaDue = `${today.getFullYear() % 2 ? today.getFullYear() + 1 : today.getFullYear()}-12-31`;
  const pending = WINES.filter(w => !w.colaOk).length;
  const FED = [
    ["Federal Basic Permit (winery)", "TTB", "BWN-CA-21045", null, "ok", "Active"],
    ["Bonded winery registration and bond", "TTB", "BW-CA-21045", null, "ok", "Active"],
    ["Excise Tax Return (TTB F 5000.24)", "TTB", "Quarterly filer", ymd(q.due), null],
    ["Food facility registration renewal", "FDA", "Every even-numbered year, Oct–Dec", fdaDue, null],
    ["Label approvals (COLA)", "TTB", `${WINES.length - pending} of ${WINES.length} approved`, null, pending ? "warn" : "ok", pending ? `${pending} pending` : "All approved"]
  ];
  $("#fedreq").innerHTML = FED.map(f => {
    let cls = f[4], lab = f[5];
    if (!cls) { const d = daysTo(f[3]); cls = d < 0 ? "bad" : d < 45 ? "warn" : "ok"; lab = d < 0 ? "Overdue" : d < 45 ? `Due in ${d} days` : "On track"; }
    return `<tr><td data-l="Requirement">${esc(f[0])}</td><td data-l="Agency">${f[1]}</td><td data-l="Reference">${esc(f[2])}</td><td data-l="Renew / due" class="n">${f[3] ? fmtDate(parseD(f[3])) : "–"}</td><td data-l="Status"><span class="pill ${cls}">${esc(lab)}</span></td></tr>`;
  }).join("");
  $("#colas").innerHTML = WINES.map(w => `<tr><td data-l="Wine">${esc(w.name)}</td><td data-l="COLA ID" style="font-variant-numeric:tabular-nums">${esc(w.cola)}</td><td data-l="Status"><span class="pill ${w.colaOk ? "ok" : "warn"}">${w.colaOk ? "Approved" : "Pending"}</span></td></tr>`).join("");
  $("#fkpi").innerHTML = kpis([[`${WINES.length - pending} / ${WINES.length}`, "labels with an approved COLA"], [fmtDate(q.due), "next federal excise return due"], ["2", "TTB permits active"]]);

  $("#rules").innerHTML = Object.values(RULES).map(r => `<tr><td data-l="State">${esc(r.name)}</td><td data-l="Winery DTC" class="${r.winery ? "ok" : "bad"}">${r.winery ? "Allowed" : "Blocked"}</td><td data-l="Retailer DTC" class="${r.retail ? "ok" : "bad"}">${r.retail ? "Allowed" : "Blocked"}</td><td data-l="Annual cap" class="n">${r.cap ? r.cap + " cases" : "None"}</td><td data-l="Note">${esc(r.note)}</td></tr>`).join("");
  $("#permits").innerHTML = PERMITS.map(p => { const d = daysTo(p[2]), c = d < 0 ? ["bad", "Expired"] : d < 45 ? ["warn", "Renew soon"] : ["ok", "Active"]; return `<tr><td data-l="Permit">${esc(p[0])}</td><td data-l="State">${p[1]}</td><td data-l="Expires" class="n">${fmtDate(parseD(p[2]))}</td><td data-l="Status"><span class="pill ${c[0]}">${c[1]}</span></td></tr>`; }).join("");
  const exp = PERMITS.filter(p => daysTo(p[2]) < 45).length;
  $("#ckpi").innerHTML = kpis([[`${Object.values(RULES).filter(r => r.winery).length} / ${Object.keys(RULES).length}`, "states open to winery DTC"], [PERMITS.length, "state permits on file"], [exp, "permits expired or due in 45 days"]]);
  runCheck();
}
const kpis = arr => arr.map(k => `<div class="kpi"><b>${esc(k[0])}</b><span class="small">${esc(k[1])}</span></div>`).join("");

/* =========================================================
   Audit view
   ========================================================= */
let shown = 25;
function filtered() {
  const q = $("#aq").value.trim().toLowerCase(), c = $("#acat").value, r = $("#ares").value;
  return audit.filter(e => (!c || e.c === c) && (!r || e.r === r) && (!q || `${e.u} ${e.a} ${e.d}`.toLowerCase().includes(q)));
}
function renderAudit(reset) {
  if (reset) shown = 25;
  const list = filtered();
  const fails = audit.filter(e => e.c === "Access" && e.r === "bad").length;
  const blocked = audit.filter(e => e.c === "Compliance" && e.r === "bad").length;
  $("#akpi").innerHTML = kpis([[audit.length, "events recorded"], [fails, "failed sign-ins"], [blocked, "blocked shipments"], [audit.filter(e => e.c === "Users").length, "user changes"]]);
  $("#acount").textContent = `Showing ${Math.min(shown, list.length)} of ${list.length} events`;
  $("#alog").innerHTML = list.length ? list.slice(0, shown).map(e => `<tr><td data-l="Time" class="when">${esc(fmtTime(e.t))}</td><td data-l="User" class="em">${esc(e.u)}</td><td data-l="Category">${esc(e.c)}</td><td data-l="Action">${esc(e.a)}</td><td data-l="Detail">${esc(e.d) || "–"}</td><td data-l="Result"><span class="pill ${e.r}">${RES_LABEL[e.r] || esc(e.r)}</span></td></tr>`).join("") : `<tr><td colspan="6" class="small">No events match these filters.</td></tr>`;
  $("#amore").hidden = list.length <= shown;
}
["#aq", "#acat", "#ares"].forEach(s => $(s).addEventListener("input", () => renderAudit(true)));
$("#amore").addEventListener("click", () => { shown += 25; renderAudit(false); });
$("#aexport").addEventListener("click", async () => {
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = ["Time,User,Category,Action,Detail,Result", ...filtered().map(e => [e.t, e.u, e.c, e.a, e.d, RES_LABEL[e.r] || e.r].map(q).join(","))].join("\r\n");
  const framed = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
  if (framed) {
    try { await navigator.clipboard.writeText(csv); toast("Downloads are blocked in this preview, so the CSV was copied to your clipboard."); }
    catch (e) { toast("Export isn't available in this preview. Open the deployed site to download."); }
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], {type: "text/csv"}));
  a.download = `cellarline-audit-${ymd(today)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  log("Access", "Audit log exported", `${filtered().length} events`, "ok");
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
   Start
   ========================================================= */
calcTax(); calcState(); renderDue();
route();
}
