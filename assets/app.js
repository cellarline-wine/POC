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
const uid = () => Math.random().toString(36).slice(2, 10);
const load = (k, seed) => { const v = store.get("localStorage", k, null); if (Array.isArray(v)) return v; const s = seed(); store.set("localStorage", k, s); return s; };
const K = {wines: "cl_wines_v1", permits: "cl_permits_v1", ships: "cl_ships_v1", rems: "cl_rems_v1"};
let WINES = load(K.wines, () => [
  {id: "w1", name: "Ridgeback Cabernet", abv: 14.5, cola: "24117001000231", colaOk: true},
  {id: "w2", name: "Lowfield Pinot Noir", abv: 13.2, cola: "24131001000418", colaOk: true},
  {id: "w3", name: "Glasshouse Riesling", abv: 11.8, cola: "24160001000552", colaOk: true},
  {id: "w4", name: "Coastline Chardonnay", abv: 13.6, cola: "24102001000127", colaOk: true},
  {id: "w5", name: "Paso Garnacha Rosé", abv: 12.5, cola: "", colaOk: false},
  {id: "w6", name: "Basalt Brut", abv: 12, cola: "24088001000309", colaOk: true}
]);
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
let PERMITS = load(K.permits, () => [
  {id: uid(), level: "federal", name: "Federal Basic Permit (winery)", where: "TTB", ref: "BWN-CA-21045", exp: ""},
  {id: uid(), level: "federal", name: "Bonded winery registration and bond", where: "TTB", ref: "BW-CA-21045", exp: ""},
  {id: uid(), level: "federal", name: "Food facility registration renewal", where: "FDA", ref: "18204466123", exp: `${today.getFullYear() % 2 ? today.getFullYear() + 1 : today.getFullYear()}-12-31`},
  {id: uid(), level: "state", name: "Direct Shipper", where: "CA", ref: "DS-CA-0412", exp: "2027-06-30"},
  {id: uid(), level: "state", name: "Direct Shipper", where: "NY", ref: "DS-NY-1187", exp: "2027-02-28"},
  {id: uid(), level: "state", name: "Direct Shipper", where: "TX", ref: "DS-TX-5521", exp: "2026-12-31"},
  {id: uid(), level: "state", name: "Direct Shipper", where: "FL", ref: "DS-FL-0098", exp: "2027-09-30"},
  {id: uid(), level: "state", name: "Direct Wine Shipper License", where: "AL", ref: "DWS-AL-332", exp: "2026-11-30"},
  {id: uid(), level: "state", name: "Direct Shipper", where: "MN", ref: "DS-MN-7740", exp: "2027-04-30"}
]);
const permitFor = st => PERMITS.filter(p => p.level === "state" && p.where === st).sort((a, b) => (b.exp || "9999").localeCompare(a.exp || "9999"))[0];
const statusOf = exp => { if (!exp) return ["ok", "No expiry"]; const d = daysTo(exp); return d < 0 ? ["bad", "Expired"] : d < 45 ? ["warn", `Due in ${d} days`] : ["ok", "Active"]; };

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
const AUDIT_KEY = "cl_audit_v2";
let audit = store.get("localStorage", AUDIT_KEY, null);
if (!Array.isArray(audit)) {
  const ago = (d, h, m) => { const t = new Date(); t.setDate(t.getDate() - d); t.setHours(h, m, 0, 0); return t.toISOString(); };
  audit = [
    [0, 9, 12, "admin", "Access", "Signed in", "Password sign-in", "ok"],
    [1, 17, 40, "maria@cellarline.app", "Compliance", "Shipment check", "Ridgeback Cabernet · 6 bottles to CA", "ok"],
    [1, 16, 5, "maria@cellarline.app", "Compliance", "Shipment check", "Basalt Brut · 2 bottles to UT: state does not allow winery DTC", "bad"],
    [1, 11, 22, "jon@cellarline.app", "Taxation", "Federal excise calculated", "Still wine, 16% ABV or less · 2,400.0 gal · net $168.00", "ok"],
    [2, 15, 2, "unknown@example.com", "Access", "Sign-in failed", "Unknown email", "bad"],
    [2, 10, 31, "admin", "Users", "User registered", "jon@cellarline.app · Standard user", "ok"],
    [3, 14, 18, "maria@cellarline.app", "Compliance", "Shipment check", "Glasshouse Riesling · 36 bottles to MN: exceeds 2-case cap", "bad"],
    [3, 9, 50, "admin", "Compliance", "Permit renewal reminder", "TX Direct Shipper expires 2026-12-31", "warn"],
    [4, 13, 6, "admin", "Users", "User registered", "maria@cellarline.app · Standard user", "ok"]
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
const VIEWS = ["home", "login", "input", "compliance", "audit", "taxation", "users"];
const PROTECTED = {input: "Input Data", compliance: "Compliance", audit: "Audit", taxation: "Taxation", users: "Users"};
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
  if (v === "input") renderInput();
  if (v === "taxation") { $("#tytd").value = Math.round(ytdRemovals().gal * 10) / 10; calcTax(); }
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
  [...t.closest(".tabs").querySelectorAll("[role=tab]")].forEach(x => { const on = x === t; x.setAttribute("aria-selected", on); x.tabIndex = on ? 0 : -1; $("#" + x.getAttribute("aria-controls")).hidden = !on; });
}

let seller = "winery";
function check(st, sel, w, nBottles, ytdCases) {
  const r = RULES[st], out = [];
  if (!r) return [{s: "bad", t: "Unknown state"}];
  const allowed = sel === "winery" ? r.winery : r.retail;
  out.push({s: "ok", t: "Buyer age verified (21+) by ID service"});
  out.push(!w ? {s: "bad", t: "Wine not found"} : w.colaOk ? {s: "ok", t: `${w.name} has an approved federal label (COLA)`} : {s: "bad", t: `${w.name} has no approved COLA yet`});
  out.push({s: allowed ? "ok" : "bad", t: allowed ? `${r.name} accepts ${sel} direct shipments` : `${r.name} does not allow ${sel} direct shipments`});
  if (allowed) {
    const p = permitFor(st), dl = p && p.exp ? daysTo(p.exp) : null;
    out.push(!p ? {s: "bad", t: `No shipping permit on file for ${st}`} : dl === null ? {s: "ok", t: `${st} permit on file (no expiry)`} : dl < 0 ? {s: "bad", t: `${st} permit expired ${-dl} days ago`} : dl < 45 ? {s: "warn", t: `${st} permit valid, renews in ${dl} days`} : {s: "ok", t: `${st} permit valid until ${fmtDate(parseD(p.exp))}`});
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
function fillWineSelect(sel) { const el = $(sel), cur = el.value; el.innerHTML = WINES.map(w => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join(""); if (WINES.some(w => w.id === cur)) el.value = cur; }
fillWineSelect("#wine");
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
  const pending = WINES.filter(w => !w.colaOk).length;
  const FED = PERMITS.filter(p => p.level === "federal").map(p => { const s = statusOf(p.exp); return [p.name, p.where, p.ref || "–", p.exp || null, s[0], s[1]]; });
  FED.push(["Excise Tax Return (TTB F 5000.24)", "TTB", "Quarterly filer", ymd(q.due), null]);
  FED.push(["Label approvals (COLA)", "TTB", `${WINES.length - pending} of ${WINES.length} approved`, null, pending ? "warn" : "ok", pending ? `${pending} pending` : "All approved"]);
  $("#fedreq").innerHTML = FED.map(f => {
    let cls = f[4], lab = f[5];
    if (!cls) { const d = daysTo(f[3]); cls = d < 0 ? "bad" : d < 45 ? "warn" : "ok"; lab = d < 0 ? "Overdue" : d < 45 ? `Due in ${d} days` : "On track"; }
    return `<tr><td data-l="Requirement">${esc(f[0])}</td><td data-l="Agency">${f[1]}</td><td data-l="Reference">${esc(f[2])}</td><td data-l="Renew / due" class="n">${f[3] ? fmtDate(parseD(f[3])) : "–"}</td><td data-l="Status"><span class="pill ${cls}">${esc(lab)}</span></td></tr>`;
  }).join("");
  $("#colas").innerHTML = WINES.map(w => `<tr><td data-l="Wine">${esc(w.name)}</td><td data-l="COLA ID" style="font-variant-numeric:tabular-nums">${esc(w.cola || "Not yet issued")}</td><td data-l="Status"><span class="pill ${w.colaOk ? "ok" : "warn"}">${w.colaOk ? "Approved" : "Pending"}</span></td></tr>`).join("");
  $("#fkpi").innerHTML = kpis([[`${WINES.length - pending} / ${WINES.length}`, "labels with an approved COLA"], [fmtDate(q.due), "next federal excise return due"], [PERMITS.filter(p => p.level === "federal" && statusOf(p.exp)[0] !== "bad").length, "federal permits in good standing"]]);

  $("#rules").innerHTML = Object.values(RULES).map(r => `<tr><td data-l="State">${esc(r.name)}</td><td data-l="Winery DTC" class="${r.winery ? "ok" : "bad"}">${r.winery ? "Allowed" : "Blocked"}</td><td data-l="Retailer DTC" class="${r.retail ? "ok" : "bad"}">${r.retail ? "Allowed" : "Blocked"}</td><td data-l="Annual cap" class="n">${r.cap ? r.cap + " cases" : "None"}</td><td data-l="Note">${esc(r.note)}</td></tr>`).join("");
  const sp = PERMITS.filter(p => p.level === "state");
  $("#permits").innerHTML = sp.map(p => { const c = statusOf(p.exp); return `<tr><td data-l="Permit">${esc(p.name)}</td><td data-l="State">${esc(p.where)}</td><td data-l="Expires" class="n">${p.exp ? fmtDate(parseD(p.exp)) : "–"}</td><td data-l="Status"><span class="pill ${c[0]}">${esc(c[1])}</span></td></tr>`; }).join("") || `<tr><td colspan="4" class="small">No state permits yet. Add them in Input Data.</td></tr>`;
  const exp = sp.filter(p => p.exp && daysTo(p.exp) < 45).length;
  $("#ckpi").innerHTML = kpis([[`${Object.values(RULES).filter(r => r.winery).length} / ${Object.keys(RULES).length}`, "states open to winery DTC"], [sp.length, "state permits on file"], [exp, "permits expired or due in 45 days"], [SHIPS.filter(s => s.res === "bad").length, "recorded shipments blocked"]]);
  fillWineSelect("#wine");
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
  const y = ytdRemovals();
  $("#tytdsum").innerHTML = `<p class="small" style="margin:0 0 6px">Recorded removals this year</p><div class="line"><span>${y.n} removal${y.n === 1 ? "" : "s"} · ${num(y.gal, 1)} gal</span><b>${usd(y.net)}</b></div><p class="small" style="margin:6px 0 0">Net federal tax after ${usd(y.credit)} in credits. <a href="#input" data-goto="t-ir">Add removals</a></p>`;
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
let SHIPS = load(K.ships, () => [
  [`${yr}-11-28`, "w1", "CA", 6, "winery", 1], [`${yr}-12-02`, "w6", "UT", 2, "winery", 0],
  [`${yr}-12-04`, "w3", "MN", 36, "winery", 0], [`${yr}-12-08`, "w2", "NY", 3, "winery", 0]
].map(([date, wineId, st, nb, seller, ytd]) => {
  const w = WINES.find(x => x.id === wineId), res = check(st, seller, w, nb, ytd), fail = res.find(x => x.s === "bad"), warn = res.find(x => x.s === "warn");
  return {id: uid(), date, wineId, wine: w ? w.name : "", st, nb, seller, ytd, res: fail ? "bad" : warn ? "warn" : "ok", reason: fail ? fail.t : warn ? warn.t : ""};
}));
let REMS = load(K.rems, () => [
  [`${yr}-01-15`, "s16", 1800], [`${yr}-03-20`, "s16", 2600], [`${yr}-06-10`, "spk", 900], [`${yr}-09-05`, "s16", 3100], [`${yr}-11-18`, "s16", 2200]
].map(([date, cls, gal]) => ({id: uid(), date, cls, gal, src: "manual"})));
const save = k => store.set("localStorage", K[k], {wines: WINES, permits: PERMITS, ships: SHIPS, rems: REMS}[k]);
const isAdmin = () => { const s = session(); return !!(s && s.role === "admin"); };

function ytdRemovals() {
  const list = REMS.filter(r => r.date.startsWith(String(yr))).sort((a, b) => a.date.localeCompare(b.date));
  const cbma = $("#tcbma") ? $("#tcbma").checked : true;
  let run = 0, gross = 0, credit = 0; const per = {};
  for (const r of list) { const cls = TAX_CLASSES.find(c => c.k === r.cls) || TAX_CLASSES[0]; const t = fedTax(cls, r.gal, run, cbma); per[r.id] = t.net; run += r.gal; gross += t.gross; credit += t.credit; }
  return {n: list.length, gal: run, gross, credit, net: gross - credit, per};
}

let armedRow = null;
const delBtn = (type, id) => isAdmin() ? `<button class="mini danger ${armedRow === type + id ? "arm" : ""}" data-del="${type}" data-id="${esc(id)}">${armedRow === type + id ? "Confirm" : "Remove"}</button>` : "";

function renderInput() {
  fillWineSelect("#isWine");
  if (!$("#ipState").options.length) {
    const opts = Object.entries(RULES).map(([k, r]) => `<option value="${k}">${esc(r.name)} (${k})</option>`).join("");
    $("#ipState").innerHTML = opts; $("#isState").innerHTML = opts;
    $("#irClass").innerHTML = TAX_CLASSES.map(c => `<option value="${c.k}">${esc(c.l)}</option>`).join("");
    $("#isDate").value = ymd(today); $("#irDate").value = ymd(today);
  }
  $("#iwCnt").textContent = `(${WINES.length})`;
  $("#iwList").innerHTML = WINES.map(w => `<tr><td data-l="Wine">${esc(w.name)}</td><td data-l="ABV" class="n">${num(+w.abv, 1)}%</td><td data-l="COLA ID" style="font-variant-numeric:tabular-nums">${esc(w.cola || "–")}</td><td data-l="Status"><span class="pill ${w.colaOk ? "ok" : "warn"}">${w.colaOk ? "Approved" : "Pending"}</span></td><td data-l="">${delBtn("wine", w.id)}</td></tr>`).join("") || `<tr><td colspan="5" class="small">No wines yet.</td></tr>`;
  $("#ipCnt").textContent = `(${PERMITS.length})`;
  $("#ipList").innerHTML = [...PERMITS].sort((a, b) => a.level.localeCompare(b.level) || (a.exp || "9999").localeCompare(b.exp || "9999")).map(p => { const s = statusOf(p.exp); return `<tr><td data-l="Permit">${esc(p.name)}${p.ref ? `<div class="small">${esc(p.ref)}</div>` : ""}</td><td data-l="Level">${p.level === "federal" ? "Federal" : "State"}</td><td data-l="State / agency">${esc(p.where)}</td><td data-l="Expires" class="n">${p.exp ? fmtDate(parseD(p.exp)) : "–"}</td><td data-l="Status"><span class="pill ${s[0]}">${esc(s[1])}</span></td><td data-l="">${delBtn("permit", p.id)}</td></tr>`; }).join("") || `<tr><td colspan="6" class="small">No permits yet.</td></tr>`;
  $("#isCnt").textContent = `(${SHIPS.length})`;
  $("#isList").innerHTML = [...SHIPS].sort((a, b) => b.date.localeCompare(a.date)).map(s => `<tr><td data-l="Date" class="n">${fmtDate(parseD(s.date))}</td><td data-l="Wine">${esc(s.wine)}</td><td data-l="State">${esc(s.st)}</td><td data-l="Bottles" class="n">${s.nb}</td><td data-l="Result"><span class="pill ${s.res}" title="${esc(s.reason)}">${{ok: "Passed", warn: "Warning", bad: "Blocked"}[s.res]}</span>${s.reason && s.res !== "ok" ? `<div class="small">${esc(s.reason)}</div>` : ""}</td><td data-l="">${delBtn("ship", s.id)}</td></tr>`).join("") || `<tr><td colspan="6" class="small">No shipments yet.</td></tr>`;
  const y = ytdRemovals();
  $("#irCnt").textContent = `(${REMS.length})`;
  $("#irList").innerHTML = [...REMS].sort((a, b) => b.date.localeCompare(a.date)).map(r => { const c = TAX_CLASSES.find(x => x.k === r.cls); return `<tr><td data-l="Date" class="n">${fmtDate(parseD(r.date))}</td><td data-l="Tax class">${esc(c ? c.l : r.cls)}${r.src === "5120" ? `<div class="small">From TTB F 5120.17</div>` : ""}</td><td data-l="Gallons" class="n">${num(r.gal, 1)}</td><td data-l="Net tax" class="n">${r.id in y.per ? usd(y.per[r.id]) : "–"}</td><td data-l="">${delBtn("rem", r.id)}</td></tr>`; }).join("") || `<tr><td colspan="5" class="small">No removals yet.</td></tr>`;
  $("#irTot").textContent = `This year: ${num(y.gal, 1)} gal removed, ${usd(y.net)} net federal excise after ${usd(y.credit)} in small-producer credits.`;
  renderReports();
}

document.addEventListener("click", e => {
  const g = e.target.closest("[data-goto]"); if (!g) return;
  setTimeout(() => { const t = $("#" + g.dataset.goto); if (t) selectTab(t); }, 0);
});

$("#v-input").addEventListener("click", e => {
  const b = e.target.closest("button[data-del]"); if (!b || !isAdmin()) return;
  const type = b.dataset.del, id = b.dataset.id, key = type + id;
  if (armedRow !== key) { armedRow = key; renderInput(); setTimeout(() => { if (armedRow === key) { armedRow = null; renderInput(); } }, 5000); return; }
  armedRow = null;
  const map = {wine: ["wines", "Wine removed", x => x.name], permit: ["permits", "Permit removed", x => `${x.name} · ${x.where}`], ship: ["ships", "Shipment removed", x => `${x.wine} · ${x.nb} bottles to ${x.st}`], rem: ["rems", "Tax removal removed", x => `${num(x.gal, 1)} gal on ${x.date}`]}[type];
  const arr = {wines: WINES, permits: PERMITS, ships: SHIPS, rems: REMS}[map[0]], item = arr.find(x => x.id === id); if (!item) return;
  if (map[0] === "wines") WINES = WINES.filter(x => x !== item);
  if (map[0] === "permits") PERMITS = PERMITS.filter(x => x !== item);
  if (map[0] === "ships") SHIPS = SHIPS.filter(x => x !== item);
  if (map[0] === "rems") REMS = REMS.filter(x => x !== item);
  save(map[0]); log("Data", map[1], map[2](item), "warn"); toast(map[1] + "."); renderInput();
});

function segBind(id, cb) { $(id).addEventListener("click", e => { const v = e.target.dataset.v; if (!v) return; $$(id + " button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === v)); cb && cb(v); }); }
const segVal = id => $(id + " button[aria-pressed=true]").dataset.v;
segBind("#ipLevel", v => { $("#ipStateWrap").hidden = v !== "state"; $("#ipAgencyWrap").hidden = v === "state"; });
segBind("#isSeller");
$("#iwStatus").addEventListener("change", () => { $("#iwCola").placeholder = $("#iwStatus").value === "ok" ? "14 digits" : "Optional while pending"; });

$("#fWine").addEventListener("submit", e => {
  e.preventDefault(); const err = $("#iwErr"); err.textContent = "";
  const name = $("#iwName").value.trim(), abv = +$("#iwAbv").value, ok = $("#iwStatus").value === "ok", cola = $("#iwCola").value.replace(/\s/g, "");
  if (!name) { err.textContent = "Enter the wine name."; $("#iwName").focus(); return; }
  if (WINES.some(w => w.name.toLowerCase() === name.toLowerCase())) { err.textContent = "A wine with this name already exists."; $("#iwName").focus(); return; }
  if (!(abv >= 0.5 && abv <= 24)) { err.textContent = "Alcohol must be between 0.5% and 24% ABV."; $("#iwAbv").focus(); return; }
  if (ok && !/^\d{14}$/.test(cola)) { err.textContent = "An approved COLA needs its 14-digit TTB ID."; $("#iwCola").focus(); return; }
  if (cola && !/^\d{14}$/.test(cola)) { err.textContent = "A COLA ID is 14 digits."; $("#iwCola").focus(); return; }
  WINES.push({id: uid(), name, abv, cola, colaOk: ok}); save("wines");
  log("Data", "Wine added", `${name} · ${abv}% ABV · COLA ${ok ? "approved" : "pending"}`, ok ? "ok" : "warn");
  e.target.reset(); toast(`${name} saved.`); renderInput();
});

$("#fPermit").addEventListener("submit", e => {
  e.preventDefault(); const err = $("#ipErr"); err.textContent = "";
  const level = segVal("#ipLevel"), name = $("#ipName").value.trim(), where = level === "state" ? $("#ipState").value : $("#ipAgency").value, ref = $("#ipRef").value.trim(), exp = $("#ipExp").value;
  if (!name) { err.textContent = "Enter the permit or registration name."; $("#ipName").focus(); return; }
  if (exp && !/^\d{4}-\d{2}-\d{2}$/.test(exp)) { err.textContent = "Enter a valid expiry date."; $("#ipExp").focus(); return; }
  PERMITS.push({id: uid(), level, name, where, ref, exp}); save("permits");
  const s = statusOf(exp);
  log("Data", "Permit added", `${name} · ${where}${exp ? " · expires " + exp : ""}`, s[0]);
  e.target.reset(); $$("#ipLevel button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === level));
  toast(`${name} saved.`); renderInput();
});

$("#fShip").addEventListener("submit", e => {
  e.preventDefault(); const err = $("#isErr"); err.textContent = "";
  const date = $("#isDate").value, st = $("#isState").value, w = WINES.find(x => x.id === $("#isWine").value), nb = Math.floor(+$("#isBottles").value), ytd = Math.max(0, +$("#isYtd").value || 0), seller = segVal("#isSeller");
  if (!date) { err.textContent = "Enter the ship date."; $("#isDate").focus(); return; }
  if (!w) { err.textContent = "Add a wine first, in Wines & COLA."; return; }
  if (!(nb >= 1)) { err.textContent = "Enter at least 1 bottle."; $("#isBottles").focus(); return; }
  const res = check(st, seller, w, nb, ytd), fail = res.find(x => x.s === "bad"), warn = res.find(x => x.s === "warn");
  const rec = {id: uid(), date, wineId: w.id, wine: w.name, st, nb, seller, ytd, res: fail ? "bad" : warn ? "warn" : "ok", reason: fail ? fail.t : warn ? warn.t : ""};
  SHIPS.push(rec); save("ships");
  log("Compliance", "Shipment recorded", `${w.name} · ${nb} bottles to ${st}` + (rec.reason ? `: ${rec.reason}` : ""), rec.res);
  $("#isMsg").innerHTML = fail ? `<span class="bad">Saved as blocked: ${esc(fail.t)}.</span>` : warn ? `<span class="warn">Saved with a warning: ${esc(warn.t)}.</span>` : `<span class="ok">Passed all checks and saved.</span>`;
  renderInput();
});

$("#irUnit").addEventListener("change", () => { const q = $("#irQty"); if (!q.value) return; q.value = $("#irUnit").value === "case" ? Math.round(+q.value / GAL_PER_CASE) : Math.round(+q.value * GAL_PER_CASE * 10) / 10; });
$("#fRem").addEventListener("submit", e => {
  e.preventDefault(); const err = $("#irErr"); err.textContent = "";
  const date = $("#irDate").value, cls = $("#irClass").value, q = +$("#irQty").value, gal = $("#irUnit").value === "case" ? q * GAL_PER_CASE : q;
  if (!date) { err.textContent = "Enter the removal date."; $("#irDate").focus(); return; }
  if (!(q > 0)) { err.textContent = "Enter a quantity above zero."; $("#irQty").focus(); return; }
  REMS.push({id: uid(), date, cls, gal: Math.round(gal * 10) / 10, src: "manual"}); save("rems");
  const c = TAX_CLASSES.find(x => x.k === cls);
  log("Data", "Tax removal added", `${c.l} · ${num(gal, 1)} gal on ${date}`, "ok");
  $("#irQty").value = ""; toast("Removal saved."); renderInput();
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
   Start
   ========================================================= */
calcTax(); calcState(); renderDue();
route();
}
