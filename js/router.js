/* Hash router with view panes. Views load their HTML on first visit. */
(function () {
  const BL = (window.BL = window.BL || {});
  BL.views = BL.views || {};
  const R = {
    "/": { v: "landing", pub: true }, "/auth": { v: "auth", pub: true }, "/about": { v: "about", pub: true }, "/terms": { v: "terms", pub: true }, "/contact": { v: "contact", pub: true }, "/riders": { v: "riders", pub: true }, "/verify": { v: "verify", roles: ["rider"] },
    "/book": { v: "book", roles: ["passenger"] }, "/trip": { v: "trip", roles: ["passenger"] },
    "/alerts": { v: "alerts", roles: ["passenger", "rider", "admin"] }, "/me": { v: "me", roles: ["passenger", "rider", "admin"] },
    "/rider": { v: "rider", roles: ["rider"] }, "/pass": { v: "pass", roles: ["rider"] }, "/join": { v: "join", roles: ["rider"] },
    "/admin": { v: "admin", roles: ["admin"], tab: "overview" }, "/admin/overview": { v: "admin", roles: ["admin"], tab: "overview" }, "/admin/riders": { v: "admin", roles: ["admin"], tab: "riders" },
    "/admin/passengers": { v: "admin", roles: ["admin"], tab: "passengers" }, "/admin/passes": { v: "admin", roles: ["admin"], tab: "passes" }, "/admin/adverts": { v: "admin", roles: ["admin"], tab: "adverts" }, "/admin/settings": { v: "admin", roles: ["admin"], tab: "settings" }, "/photo": { v: "photo", roles: ["passenger", "rider", "admin"] },
  };
  const HOME = { passenger: "#/book", rider: "#/rider", admin: "#/admin/overview" };
  const TABS = {
    passenger: [["#/book", "Home", "home"], ["#/trip", "Trips", "trips"], ["#/alerts", "Alerts", "alerts"], ["#/me", "Account", "me"]],
    rider: [["#/rider", "Jobs", "jobs"], ["#/pass", "Earnings", "pass"], ["#/alerts", "Alerts", "alerts"], ["#/me", "Account", "me"]],
    admin: [["#/admin", "Dashboard", "admin"], ["#/alerts", "Alerts", "alerts"], ["#/me", "Account", "me"]],
  };
  BL.home = () => HOME[BL.api.role] || "#/";

  const parse = () => {
    const h = location.hash.slice(1) || "/";
    const [path, q] = h.split("?");
    return { path: path === "" ? "/" : path, params: Object.fromEntries(new URLSearchParams(q || "")) };
  };

  // Scripts only some people need load on first visit, which keeps the first load small
  const SCRIPTS = { book: ["/js/fareCalculator.js", "/js/ticket.js", "/js/passenger.js"], trip: ["/js/fareCalculator.js", "/js/ticket.js", "/js/passenger.js"],
    me: ["/js/push.js", "/js/me.js"], about: ["/js/info.js"], photo: ["/js/photo.js"], verify: ["/js/verify.js"], terms: ["/js/info.js"], contact: ["/js/info.js"], alerts: ["/js/alerts.js"], rider: ["/js/rider.js"], pass: ["/js/rider.js"], join: ["/js/rider.js"], admin: ["/js/admin.js"] };
  const loaded = {};
  const needScript = (src) => (loaded[src] = loaded[src] || new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src; s.onload = resolve; s.onerror = () => { delete loaded[src]; reject(new Error("Could not load " + src)); };
    document.head.appendChild(s);
  }));
  BL.needScript = needScript;
  let current = null;
  const loading = {};
  const load = (name) => (loading[name] = loading[name] || loadOnce(name));
  async function loadOnce(name) {
    let sec = BL.$("#view-" + name);
    if (sec) return sec;
    sec = document.createElement("section");
    sec.id = "view-" + name;
    sec.className = "view";
    BL.$("#views").appendChild(sec);
    try { for (const f of SCRIPTS[name] || []) await needScript(f); } catch (e) { sec.innerHTML = '<div class="empty">This page needs a connection the first time you open it.</div>'; return sec; }
    try {
      const res = await fetch("/views/" + name + ".html");
      sec.innerHTML = await res.text();
    } catch (_) { sec.innerHTML = '<div class="empty">This page needs a connection the first time you open it.</div>'; }
    const v = BL.views[name];
    if (v && v.mount) v.mount(sec);
    return sec;
  }

  async function go() {
    const { path, params } = parse();
    const r = R[path];
    if (!r) { location.hash = "#/"; return; }
    if (!r.pub && !BL.api.authed) { location.hash = "#/auth?next=" + encodeURIComponent(path); return; }
    if (r.roles && r.roles.indexOf(BL.api.role) < 0) { location.hash = BL.home(); return; }
    // new riders confirm the WhatsApp code first (when the admin switch is on)
    if (BL.api.authed && BL.api.role === "rider" && BL.api.me.status === "pending" && !BL.api.me.phone_verified && BL.cfg.rider_otp === 1 && !r.pub && r.v !== "verify") { location.hash = "#/verify"; return; }
    // everyone adds a profile photo before using the app (admins may skip it)
    if (BL.api.authed && BL.api.role !== "admin" && !BL.api.me.photo && !r.pub && r.v !== "photo") { location.hash = "#/photo"; return; }
    const token = (current = {});
    const sec = await load(r.v);
    if (token !== current) return;
    BL.$$(".view").forEach((s) => {
      const on = s === sec;
      if (s.classList.contains("on") && !on && BL.views[s.id.slice(5)] && BL.views[s.id.slice(5)].hide) BL.views[s.id.slice(5)].hide(s);
      s.classList.toggle("on", on);
    });
    chrome(path, r);
    const v = BL.views[r.v];
    if (v && v.show) v.show(sec, r.tab ? Object.assign({}, params, { tab: r.tab }) : params);
    BL.reveal(sec);
    BL.emit("viewshown", r.v);
    window.scrollTo(0, 0);
    document.title = ({ landing: "BodaLink", about: "About BodaLink | BodaLink", terms: "Policies and terms | BodaLink", contact: "Contact us | BodaLink", riders: "Ride with BodaLink", photo: "Your photo | BodaLink", verify: "Confirm your number | BodaLink" })[r.v] || (r.v[0].toUpperCase() + r.v.slice(1) + " | BodaLink");
  }

  // ---- admin menu: grouped sidebar on desktop, five-item bottom bar with a More list on phones ----
  const ADM = {
    overview: ["#/admin/overview", "Overview", "admin"], riders: ["#/admin/riders", "Riders", "riders"], passengers: ["#/admin/passengers", "Passengers", "people"],
    get passes() { return ["#/admin/passes", BL.cfg && BL.cfg.token_mode === 1 ? "Tokens" : "Passes", "ticket"]; }, adverts: ["#/admin/adverts", "Adverts", "megaphone"], settings: ["#/admin/settings", "Settings", "gear"],
    alerts: ["#/alerts", "Alerts", "alerts"], me: ["#/me", "Account", "me"],
  };
  const MORE = ["passes", "adverts", "settings", "me"];
  function adminNav(path) {
    const desk = window.matchMedia("(min-width:900px)").matches;
    const here = (k) => ADM[k][0] === "#" + path || (k === "overview" && path === "/admin");
    const item = (k) => {
      const [href, label, ico] = ADM[k], n = BL.adminPending || 0;
      const badge = k === "riders" && n > 0 ? BL.raw('<i class="nbadge">' + (n > 99 ? "99+" : n) + "</i>") : k === "alerts" ? BL.raw('<i class="nbadge" data-badge="alerts" hidden></i>') : "";
      return BL.h`<a href="${href}" ${here(k) ? BL.raw('aria-current="page"') : ""}><span class="pill"><svg viewBox="0 0 24 24" aria-hidden="true">${BL.raw(BL.ico(ico))}</svg>${badge}</span><span class="lbl">${label}</span></a>`;
    };
    if (desk) return BL.h`${[["Operations", ["overview"]], ["People", ["riders", "passengers"]], ["Money", ["passes"]], ["Content", ["adverts"]], ["System", ["settings"]], ["You", ["alerts", "me"]]].map(([g, ks]) => BL.h`<p class="navgh">${g}</p>${ks.map(item)}`)}`;
    return BL.h`${["overview", "riders", "passengers", "alerts"].map(item)}<a href="#more" data-more ${MORE.some(here) ? BL.raw('aria-current="page"') : ""}><span class="pill"><svg viewBox="0 0 24 24" aria-hidden="true">${BL.raw(BL.ico("more"))}</svg></span><span class="lbl">More</span></a>`;
  }
  function openMore() {
    BL.sheet(BL.h`<div class="stack"><h3>More</h3>${MORE.map((k) => BL.h`<a class="item" href="${ADM[k][0]}" data-close style="text-decoration:none"><span class="avatar" style="background:var(--surface);color:var(--ink)"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${BL.raw(BL.ico(ADM[k][2]))}</svg></span><div class="grow t">${ADM[k][1]}</div></a>`)}<button class="item" data-out style="width:100%;text-align:left"><div class="grow t" style="color:var(--red)">Sign out</div></button></div>`,
      (s, close) => { BL.$("[data-out]", s).onclick = () => { close(); BL.api.logout(); }; });
  }
  window.matchMedia("(min-width:900px)").addEventListener("change", () => BL.router && BL.router.chrome());

  function chrome(path, r) {
    const authed = BL.api.authed;
    const landing = r.v === "landing" && !authed;
    const info = r.v === "about" || r.v === "terms" || r.v === "contact" || r.v === "riders" || r.v === "photo" || r.v === "verify";
    document.body.dataset.view = r.v;   // open to everyone, with or without an account
    document.body.classList.toggle("public", !authed || r.v === "landing" || r.v === "auth" || info);
    BL.$("#topbar").classList.remove("on-hero");
    BL.$("#navlinks").hidden = authed;
    const tb = BL.$("#tabbar");
    const tabs = authed && r.v !== "landing" && !info ? TABS[BL.api.role] || [] : [];
    tb.hidden = !tabs.length;
    BL.html(tb, tabs.length && BL.api.role === "admin" ? adminNav(path) : BL.h`${tabs.map(([href, label, ico]) => BL.h`<a href="${href}" ${href === "#" + path ? BL.raw('aria-current="page"') : ""}>
      <span class="pill"><svg viewBox="0 0 24 24" aria-hidden="true">${BL.raw(BL.ico(ico))}</svg>${ico === "alerts" ? BL.raw('<i class="nbadge" data-badge="alerts" hidden></i>') : ""}</span><span class="lbl">${label}</span></a>`)}`);
    BL.html(BL.$("#topright"), BL.h`${BL.canInstall && BL.canInstall() ? BL.h`<button class="btn btn--soft btn--sm" data-install>Install app</button>` : ""}${authed || r.v === "landing" ? "" : BL.h`<a class="btn btn--dark btn--sm" href="#/auth?mode=login">Sign in</a>`}`);
    if (BL.notifications) BL.notifications.paint();
  }

  BL.router = { start() { window.addEventListener("hashchange", go); BL.$("#tabbar").addEventListener("click", (e) => { if (e.target.closest("[data-more]")) { e.preventDefault(); openMore(); } }); go(); }, go, parse, chrome: () => { const { path } = parse(); chrome(path, R[path] || R["/"]); } };
})();
