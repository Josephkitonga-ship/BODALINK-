/* Small UI helpers: safe templates, toasts, sheets, formatting. */
(function () {
  const BL = (window.BL = window.BL || {});
  BL.$ = (s, r) => (r || document).querySelector(s);
  BL.$$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  BL.esc = esc;
  BL.raw = (html) => ({ __raw: true, html });
  const part = (v) => (v && v.__raw ? v.html : Array.isArray(v) ? v.map(part).join("") : esc(v));
  // h`<b>${userText}</b>` escapes every value unless it was wrapped in BL.raw()
  BL.h = (strings, ...vals) => BL.raw(strings.reduce((out, s, i) => out + s + (i < vals.length ? part(vals[i]) : ""), ""));
  BL.html = (el, tpl) => { el.innerHTML = tpl && tpl.__raw ? tpl.html : esc(tpl); return el; };

  BL.money = (n) => {
    n = Number(n) || 0;
    return "KSh " + n.toLocaleString("en-KE", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  };
  BL.initials = (name) => String(name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  BL.date = (s) => (s ? new Date(String(s).replace(" ", "T")) : null);
  BL.ago = (s) => {
    const d = BL.date(s); if (!d) return "";
    const m = Math.round((Date.now() - d) / 60000);
    if (m < 1) return "just now"; if (m < 60) return m + " min ago";
    if (m < 1440) return Math.round(m / 60) + " h ago";
    return d.toLocaleDateString("en-KE", { day: "numeric", month: "short" });
  };
  BL.clock = (s) => { const d = BL.date(s); return d ? d.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit" }) : ""; };
  BL.stars = (r) => (r ? "★ " + Number(r).toFixed(1) : "New rider");
  BL.tel = (phone) => "tel:+" + String(phone).replace(/\D/g, "");
  // WhatsApp link builder. Confirmations go to WhatsApp, dispatch stays in the app.
  BL.waLink = (phone, text) => "https://wa.me/" + (phone ? String(phone).replace(/\D/g, "") : "") + "?text=" + encodeURIComponent(text);

  BL.toast = (msg, kind) => {
    const t = document.createElement("div");
    t.className = "toast" + (kind ? " toast--" + kind : "");
    t.setAttribute("role", kind === "err" ? "alert" : "status");
    t.textContent = msg;
    BL.$("#toasts").appendChild(t);
    setTimeout(() => t.remove(), kind === "err" ? 5200 : 3400);
  };

  BL.sheet = (tpl, onMount) => {
    const root = BL.$("#sheet-root");
    const scrim = document.createElement("div");
    scrim.className = "scrim";
    const sheet = document.createElement("div");
    sheet.className = "sheet";
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    BL.html(sheet, tpl);
    const prev = document.activeElement;
    const close = () => { scrim.remove(); sheet.remove(); document.removeEventListener("keydown", key); if (prev && prev.focus) prev.focus(); };
    const key = (e) => e.key === "Escape" && close();
    scrim.onclick = close;
    document.addEventListener("keydown", key);
    root.append(scrim, sheet);
    BL.$$("[data-close]", sheet).forEach((b) => (b.onclick = close));
    const first = BL.$("button,input,select", sheet); if (first) first.focus();
    if (onMount) onMount(sheet, close);
    return close;
  };

  BL.confirm = (title, body, okText) => new Promise((resolve) => {
    let done = false;
    const close = BL.sheet(BL.h`<h3>${title}</h3><p class="muted" style="margin:6px 0 18px">${body}</p>
      <div class="stack"><button class="btn btn--dark btn--block" data-ok>${okText || "Yes"}</button>
      <button class="btn btn--soft btn--block" data-close>Not now</button></div>`,
      (s, c) => { BL.$("[data-ok]", s).onclick = () => { done = true; c(); resolve(true); }; });
    const scrim = BL.$$(".scrim").pop();
    new MutationObserver(() => { if (!document.body.contains(scrim) && !done) { done = true; resolve(false); } }).observe(BL.$("#sheet-root"), { childList: true });
  });

  // Disable a button and show a spinner while a promise runs. Shows the error as a toast.
  BL.busy = async (btn, work) => {
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span>';
    try { return await work(); }
    catch (e) { BL.toast(e.message, "err"); }
    finally { btn.disabled = false; btn.innerHTML = old; }
  };

  let audio;
  BL.beep = () => {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), g = audio.createGain();
      o.connect(g); g.connect(audio.destination);
      o.frequency.value = 880; g.gain.setValueAtTime(0.15, audio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.35);
      o.start(); o.stop(audio.currentTime + 0.35);
    } catch (_) {}
    if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate([120, 60, 120]);
  };

  // Place suggestions for the From and To boxes. Anyone can type any place, these only save typing.
  BL.places = []; BL.zones = [];
  BL.loadPlaces = async () => {
    try {
      const list = await BL.api.q(BL.db("zones").select("name,base_fare").eq("active", true).order("name"));
      BL.places = list.map((s) => s.name);
      BL.zones = list.map((s) => ({ name: s.name, addon: s.base_fare || 0 }));   // add-on in KSh when a trip ends in this zone
    } catch (_) {}
    const d = BL.$("#places");
    if (d) d.innerHTML = BL.places.map((p) => '<option value="' + esc(p) + '">').join("");
  };

  BL.SIZES = [["small", "Small", "up to 3 kg"], ["medium", "Medium", "up to 8 kg"], ["large", "Large", "over 8 kg"]];
  BL.sizeChips = (box, selected) => {
    BL.html(box, BL.h`${BL.SIZES.map(([k, n, d]) => BL.h`<button type="button" class="chip" data-w="${k}" aria-pressed="${k === selected}">${n}, ${d}</button>`)}`);
  };
  BL.QUICK_BIDS = [100, 150, 200, 300];

  // Location and Google Maps. No API key needed: we hand the places to the Google Maps app.
  BL.locate = () => new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This phone cannot share its location."));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }),
      () => reject(new Error("Location is off. Allow location for this site in your browser settings.")),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
  BL.km = (a, b) => {
    if (!a || !b || !a.lat || !b.lat) return null;
    const r = (d) => (d * Math.PI) / 180, dl = r(b.lat - a.lat), dg = r(b.lng - a.lng);
    const x = Math.sin(dl / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dg / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  };
  BL.kmText = (k) => (k === null ? "" : k < 1 ? Math.max(50, Math.round((k * 1000) / 50) * 50) + " m away" : k.toFixed(1) + " km away");
  const spot = (text, lat, lng) => (lat && lng ? lat + "," + lng : encodeURIComponent(text + ", Kenya"));
  BL.mapsRoute = (from, to) => "https://www.google.com/maps/dir/?api=1&travelmode=driving" + (from ? "&origin=" + spot(from.text, from.lat, from.lng) : "") + "&destination=" + spot(to.text, to.lat, to.lng);
  BL.mapsPlace = (text, lat, lng) => "https://www.google.com/maps/search/?api=1&query=" + spot(text, lat, lng);

  // Shrink a photo before upload to save the rider's and admin's data
  BL.shrink = (file, max) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, (max || 1600) / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read that photo."))), "image/jpeg", 0.82);
    };
    img.onerror = () => reject(new Error("Could not read that photo."));
    img.src = URL.createObjectURL(file);
  });

  // Fits any picture to the banner shape (16:9). The whole picture stays visible; spare space gets a soft blur of it.
  BL.fitBanner = (file) => new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file), fail = () => reject(new Error("Could not read that picture."));
    img.onload = () => {
      const W = 1280, H = 720, c = document.createElement("canvas"), tiny = document.createElement("canvas");
      c.width = W; c.height = H; tiny.width = 32; tiny.height = 18;
      const x = c.getContext("2d"), draw = (ctx, w, h, fit) => { const k = fit(w / img.width, h / img.height), dw = img.width * k, dh = img.height * k; ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh); };
      draw(tiny.getContext("2d"), 32, 18, Math.max);
      x.imageSmoothingQuality = "high";
      x.drawImage(tiny, 0, 0, W, H);
      draw(x, W, H, Math.min);
      URL.revokeObjectURL(url);
      const save = (q) => c.toBlob((b) => (!b ? fail() : b.size > 1000000 && q > 0.5 ? save(q - 0.1) : resolve(b)), "image/jpeg", q);
      save(0.88);
    };
    img.onerror = fail;
    img.src = url;
  });

  // Reveal on scroll
  BL.reveal = (root) => {
    const items = BL.$$(".rv:not(.in)", root);
    if (!("IntersectionObserver" in window)) return items.forEach((i) => i.classList.add("in"));
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12 });
    items.forEach((i) => io.observe(i));
  };

  // Quick-action tile: an icon, a label and an optional count. A link when href is given, otherwise a button named by `tile`.
  BL.tile = ({ href, tile, ico, label, sub, badge, cls }) => {
    const inner = BL.h`<span class="tile__i"><svg viewBox="0 0 24 24" aria-hidden="true">${BL.raw(BL.ico(ico))}</svg>${badge ? BL.raw('<i class="tile__b">' + (badge > 99 ? "99+" : badge) + "</i>") : ""}</span><span class="tile__l">${label}</span>${sub ? BL.h`<span class="tile__s">${sub}</span>` : ""}`;
    return href ? BL.h`<a class="tile ${cls || ""}" href="${href}">${inner}</a>` : BL.h`<button type="button" class="tile ${cls || ""}" data-tile="${tile}">${inner}</button>`;
  };
  // App-style account header: photo, greeting and name. Guests get a sign-in link.
  BL.hello = (box) => {
    const me = BL.api.me, hr = new Date().getHours();
    const greet = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
    const href = me ? "#/me" : "#/auth?mode=login";
    BL.html(box, BL.h`<a class="hello__who" href="${href}">${me ? BL.avatar(me.name, me.photo) : BL.h`<span class="avatar"><svg viewBox="0 0 24 24" aria-hidden="true">${BL.raw(BL.ico("me"))}</svg></span>`}<span class="hello__t"><span class="muted">${greet}</span><b>${me ? me.name.split(" ")[0] : "Sign in to your account"}</b></span></a>${me ? BL.h`<a class="hello__bell" href="#/alerts" aria-label="Alerts"><svg viewBox="0 0 24 24" aria-hidden="true">${BL.raw(BL.ico("alerts"))}</svg><i class="nbadge" data-badge="alerts" hidden></i></a>` : ""}`);
    if (BL.notifications) BL.notifications.paint();
  };
  BL.ico = (name) => ({
    home: '<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
    book: '<path d="M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    trips: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
    jobs: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    pass: '<path d="M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 7l12-3v3M17 14h.01"/>',
    admin: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    alerts: '<path d="M6 8a6 6 0 0112 0c0 7 3 8 3 8H3s3-1 3-8M10 21a2 2 0 004 0"/>',
    bell: '<path d="M6 8a6 6 0 0112 0c0 7 3 8 3 8H3s3-1 3-8M10 21a2 2 0 004 0"/>',
    riders: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17l4-8h5l3 8M10 9H8M14 9l-2 4"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.7a3.5 3.5 0 010 6.6M18 14.8c2 .7 3.2 2.4 3.5 5.2"/>',
    ticket: '<path d="M3 8a2 2 0 012-2h14a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H5a2 2 0 01-2-2v-2a2 2 0 000-4zM13 6v12"/>',
    megaphone: '<path d="M3 11v2a1 1 0 001 1h2l6 4V6L6 10H4a1 1 0 00-1 1zM16 9a4 4 0 010 6M19 6.5a8 8 0 010 11"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
    parcel: '<path d="M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/>',
    help: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="M5.6 5.6l3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9"/>',
    docs: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.6 1.7-2.3 3-2.3s2.4.7 3 2.3M14 10h4M14 13h3"/>',
    more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  }[name] || "");
})();
