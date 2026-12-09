/* Rider: go online with a day pass, bid on rides and parcels, run the active job, finish verification. */
(function () {
  const BL = (window.BL = window.BL || {});
  let sec, rider = null, jobs = [], mine = {}, job = null, contact = null, unsubs = [], ticker = null, beat = null, pending = null;
  const here = () => (rider && rider.lat ? { lat: rider.lat, lng: rider.lng } : null);
  // Share the rider's location when the phone allows it. It only helps passengers see who is near.
  const share = async () => { try { const p = await BL.locate(); return { lat: p.lat, lng: p.lng }; } catch (_) { return {}; } };
  const SIZE = { small: "Small", medium: "Medium", large: "Large" };

  const myRider = async () => { rider = await BL.api.q(BL.db("riders").select("*").eq("member_id", BL.api.me.id).maybeSingle()); return rider; };
  const patchRider = async (data) => { rider = await BL.api.q(BL.db("riders").update(data).eq("id", rider.id).select().single()); return rider; };
  const soon = (fn) => { clearTimeout(pending); pending = setTimeout(fn, 250); };
  const passUntil = () => (rider && rider.pass_until ? BL.date(rider.pass_until) : null);
  const passOn = () => { const d = passUntil(); return !!d && d.getTime() > Date.now(); };
  let bal = null;   // token wallet, loaded from the token_balance function when token mode is on
  const tokOn = () => BL.cfg.token_mode === 1;
  const tk = (n) => String(Math.round(Number(n || 0) * 100) / 100);
  const day = (s) => { const d = BL.date(s); return d ? d.toLocaleDateString("en-KE", { day: "numeric", month: "short" }) + " " + BL.clock(s) : ""; };
  const loadBal = async () => { if (!tokOn()) { bal = null; return null; } try { bal = await BL.api.rpc("token_balance"); } catch (_) {} return bal; };
  const canGo = () => (tokOn() ? (bal ? !!bal.can_bid : true) : passOn());
  const passText = () => {
    if (tokOn()) {
      const a = bal ? Number(bal.available) : 0, min = tk(+BL.cfg.bid_fee + +BL.cfg.trip_fee);
      return [tk(a) + " tokens", !bal || bal.can_bid ? "A bid holds " + tk(BL.cfg.bid_fee) + " tokens and a job you win costs " + tk(BL.cfg.trip_fee) + " more. You keep every shilling of every fare." : "You need at least " + min + " tokens to go online and bid. Top up from " + BL.money(BL.cfg.min_topup) + ". 1 shilling is 1 token."];
    }
    const d = passUntil();
    if (!passOn()) return ["No active pass", "Buy " + BL.cfg.pass_hours + " hours for " + BL.money(BL.cfg.pass_price) + " to go online. Riders keep every shilling of every fare."];
    const h = Math.max(1, Math.round((d.getTime() - Date.now()) / 3600000));
    return ["Until " + BL.clock(rider.pass_until), "About " + h + " hour" + (h > 1 ? "s" : "") + " left. You keep every shilling of every fare."];
  };

  /* ---------- jobs screen ---------- */
  function paintStatus() {
    const me = BL.api.me, $ = (s) => BL.$(s, sec);
    $("#rHello").textContent = "Hi " + me.name.split(" ")[0];
    $("#rState").textContent = rider.online ? "You are online" : "You are offline";
    $("#rPlate").textContent = rider.plate;
    const go = $("#rGo");
    go.textContent = rider.online ? "Go offline" : "Go online";
    go.className = "btn btn--lg btn--block go " + (rider.online ? "btn--dark" : "btn--green");
    $("#rLoc").textContent = rider.lat ? "Shared" : "Not shared";
    const [t, hint] = passText();
    $("#rPassLbl").textContent = tokOn() ? "Boda tokens" : "Day pass";
    $("#rPass").textContent = t; $("#rPassHint").textContent = hint;
    const msg = { pending: ["Your account is in review", "Finish your documents. We review riders within a day" + (tokOn() ? "." : ", and your first 24 hours online are free."), "#/join", "Open checklist", "warn"],
      rejected: ["Verification needs attention", me.reject_reason || "Open your checklist to see what to fix.", "#/join", "Fix it", "err"],
      suspended: ["Account suspended", "Contact BodaLink to find out why.", "", "", "err"] }[me.status];
    const buy = msg ? null : tokOn() ? (bal && !bal.can_bid ? ["Top up tokens to go online", "Pay " + BL.money(BL.cfg.min_topup) + " or more by M-Pesa. 1 shilling is 1 token.", "#/pass", "Top up", "warn"] : null)
      : !passOn() ? ["Buy a day pass to go online", BL.money(BL.cfg.pass_price) + " for " + BL.cfg.pass_hours + " hours, paid by M-Pesa.", "#/pass", "Buy pass", "warn"] : null;
    const m = msg || buy;
    BL.html($("#rBanner"), m ? BL.h`<div class="card ${m[4] === "err" ? "" : "card--flat"}" style="border-color:var(--${m[4] === "err" ? "red" : "brand"})"><b>${m[0]}</b><p class="small muted" style="margin:4px 0 10px">${m[1]}</p>${m[2] ? BL.h`<a class="btn btn--dark btn--sm" href="${m[2]}">${m[3]}</a>` : ""}</div>` : "");
  }

  
  const pickupSpot = (j) => ({ text: j.pickup, lat: j.pickup_lat, lng: j.pickup_lng });
  const away = (j) => BL.km(here(), j.pickup_lat ? { lat: j.pickup_lat, lng: j.pickup_lng } : null);

  function paintJobs() {
    const list = jobs.filter((j) => !job || j.id !== job.id).sort((x, y) => (away(x) === null) - (away(y) === null) || (away(x) || 0) - (away(y) || 0));
    BL.$("#rCount", sec).textContent = rider.online ? list.length : 0;
    const box = BL.$("#rJobs", sec);
    if (!rider.online) return BL.html(box, BL.h`<div class="card empty"><h3>You are offline</h3><p>Go online to see rides and parcels near you.</p></div>`);
    if (job) return BL.html(box, BL.h`<div class="card empty"><p>Finish your current job to see new ones.</p></div>`);
    if (!list.length) return BL.html(box, BL.h`<div class="card empty"><div class="pulse"></div><p style="margin-top:24px">Waiting for jobs. We will beep when one lands.</p></div>`);
    BL.html(box, BL.h`${list.map((j) => {
      const p = j.kind === "parcel", m = mine[j.id], left = Math.max(0, Math.round((BL.date(j.bidding_ends).getTime() - Date.now()) / 1000)), d = BL.kmText(away(j));
      return BL.h`<article class="card stack job ${p ? "job--parcel" : ""}" data-ends="${j.bidding_ends}"><div class="row between"><span class="row" style="gap:6px"><span class="badge ${p ? "badge--parcel" : "badge--ok"}">${p ? "Parcel" : "Boda ride"}</span>${d ? BL.h`<span class="badge">${d}</span>` : ""}</span><span class="badge" data-left>${left}s left</span></div>
        <div class="route"><p>${j.pickup}${j.pickup_note ? BL.h`<small class="muted" style="display:block;font-weight:500">${j.pickup_note}</small>` : ""}</p><p>${j.dropoff}</p></div>
        ${p ? BL.h`<p class="small"><b>${j.item}</b>, ${SIZE[j.weight]} parcel. ${j.payer === "recipient" ? "Recipient pays you on delivery." : "Sender pays you at pickup."}</p>` : ""}
        <div class="row wrap"><a class="maps" target="_blank" rel="noopener" href="${BL.mapsRoute(pickupSpot(j), { text: j.dropoff })}">See route in Google Maps</a></div>
        ${j.auto_accept ? BL.h`<p class="hint">They take the first bid up to ${BL.money(j.max_price)}.</p>` : ""}
        <div class="bids">${BL.QUICK_BIDS.map((n) => BL.h`<button class="bid" data-act="bid" data-id="${j.id}" data-amt="${n}" aria-pressed="${!!m && m.amount === n}">${n}</button>`)}</div>
        <div class="row"><input class="input grow" inputmode="numeric" placeholder="Your own price" data-custom="${j.id}"><button class="btn btn--dark" data-act="custom" data-id="${j.id}">Bid</button></div>
        <p class="hint">You set the price and keep all of it.${tokOn() ? " A bid holds " + tk(BL.cfg.bid_fee) + " tokens until the passenger decides." : ""}${m ? BL.h` <b>Your bid is ${BL.money(m.amount)}.</b> You can change it until bidding closes.` : ""}</p></article>`;
    })}`);
  }

  function paintJob() {
    const box = BL.$("#rActive", sec);
    if (!job) return BL.html(box, "");
    const p = job.kind === "parcel", picked = job.status === "picked";
    const who = contact ? BL.h`<div class="row">${BL.avatar(contact.name, contact.photo, "lg")}<div class="grow"><div class="t">${contact.name}${contact.verified ? " ✓" : ""}</div><div class="s">${p ? "Sender" : "Passenger"} +${contact.phone}</div></div>
        <a class="btn btn--soft btn--sm" href="${BL.tel(contact.phone)}">Call</a><a class="btn btn--soft btn--sm" target="_blank" rel="noopener" href="${BL.waLink(contact.phone, "Hi, this is your BodaLink rider " + BL.api.me.name.split(" ")[0] + ", plate " + rider.plate + ". I am on my way.")}">WhatsApp</a></div>` : "";
    const recip = p && contact && contact.recipient_phone ? BL.h`<div class="row"><div class="avatar" style="background:var(--forest);color:#fff">${BL.initials(contact.recipient_name)}</div><div class="grow"><div class="t">${contact.recipient_name}</div><div class="s">Recipient +${contact.recipient_phone}</div></div>
        <a class="btn btn--soft btn--sm" href="${BL.tel(contact.recipient_phone)}">Call</a></div>` : "";
    BL.html(box, BL.h`<div class="card stack" style="border:2px solid var(--${p ? "forest" : "brand"})">
      <div class="row between"><span class="badge ${p ? "badge--parcel" : "badge--ok"}">${p ? "Parcel" : "Ride"}, ${picked ? "in progress" : "go to pickup"}</span><b class="money" style="font-size:22px">${BL.money(job.fare)}</b></div>
      <div class="route"><p>${job.pickup}${job.pickup_note ? BL.h`<small class="muted" style="display:block;font-weight:500">${job.pickup_note}</small>` : ""}</p><p>${job.dropoff}</p></div>
      ${p ? BL.h`<p class="small"><b>${job.item}</b>, ${SIZE[job.weight]} parcel</p>` : ""}${who}${recip}
      <div class="row wrap"><a class="maps" target="_blank" rel="noopener" href="${BL.mapsRoute(null, pickupSpot(job))}">Navigate to pickup</a><a class="maps" target="_blank" rel="noopener" href="${BL.mapsRoute(pickupSpot(job), { text: job.dropoff })}">Navigate to drop-off</a></div>
      <p class="hint">${p ? (job.payer === "recipient" ? "Collect " + BL.money(job.fare) + " from the recipient on delivery." : "The sender pays you " + BL.money(job.fare) + " at pickup.") : "Collect " + BL.money(job.fare) + " in cash from the passenger."}</p>
      ${p && !picked ? BL.h`<div class="field"><label for="rCode">Pickup code from the sender</label><input class="input pin" id="rCode" inputmode="numeric" maxlength="4"></div>` : ""}
      <button class="btn btn--green btn--lg btn--block" data-act="${picked ? "complete" : "start"}" data-id="${job.id}">${picked ? (p ? "Mark delivered" : "Complete ride") : (p ? "Confirm pickup" : "Start ride")}</button>
      ${!picked ? BL.h`<button class="btn btn--soft btn--block" data-act="release" data-id="${job.id}">Drop this job</button>` : ""}</div>`);
  }

  async function loadJobs() {
    try {
      const [js, bs, act] = await Promise.all([
        BL.api.q(BL.db("requests").select("*").eq("status", "bidding").gt("bidding_ends", new Date().toISOString()).order("created_at", { ascending: false }).limit(30)).catch(() => []),
        BL.api.q(BL.db("bids").select("*").eq("status", "open").eq("rider_id", rider.id).limit(50)).catch(() => []),
        BL.api.q(BL.db("requests").select("*").eq("rider_id", rider.id).in("status", ["assigned", "picked"]).limit(1)),
      ]);
      const before = jobs.length, had = job && job.id;
      jobs = js; mine = {}; bs.forEach((b) => (mine[b.request_id] = b));
      job = act[0] || null;
      if (job && (!contact || had !== job.id)) contact = await BL.api.rpc("get_request_contact", { p_request: job.id }).catch(() => null);
      if (!job) contact = null;
      if (jobs.length > before && rider.online) BL.beep();
    } catch (e) { BL.toast(e.message, "err"); }
    if (tokOn()) loadBal().then(paintStatus).catch(() => {});
    paintJob(); paintJobs();
  }

  async function act(b) {
    const a = b.dataset.act, id = b.dataset.id;
    if (a === "bid" || a === "custom") {
      const amt = a === "bid" ? +b.dataset.amt : parseInt((BL.$('[data-custom="' + id + '"]', sec).value || "").replace(/\D/g, ""), 10);
      if (!(amt >= 50 && amt <= 2000)) return BL.toast("Enter a price between KSh 50 and KSh 2,000.", "err");
      return BL.busy(b, async () => {
        mine[id] = await BL.api.rpc("place_bid", { p_request: id, p_amount: amt });
        BL.toast("Bid of " + BL.money(amt) + " sent.", "ok"); paintJobs(); await loadBal(); paintStatus();
      });
    }
    if (a === "start") {
      const code = job.kind === "parcel" ? (BL.$("#rCode", sec).value || "").trim() : "";
      if (job.kind === "parcel" && code.length !== 4) return BL.toast("Ask the sender for the 4 digit code.", "err");
      return BL.busy(b, async () => { await BL.api.rpc("confirm_pickup", { p_request: id, p_code: code || null }); await loadJobs(); });
    }
    if (a === "complete") return BL.busy(b, async () => { await BL.api.rpc("complete_trip", { p_request: id }); BL.toast("Done. Well done.", "ok"); await loadJobs(); });
    if (a === "release" && (await BL.confirm("Drop this job?", "It goes back out for bids from other riders.", "Drop job"))) return BL.busy(b, async () => { await BL.api.rpc("release_request", { p_request: id }); await loadJobs(); });
  }

  BL.views.rider = {
    mount(s) {
      sec = s;
      BL.$("#rGo", sec).onclick = (e) => {
        if (!rider.online && BL.api.me.status !== "approved") { BL.toast("BodaLink is still reviewing your account.", "err"); location.hash = "#/join"; return; }
        if (!rider.online && !canGo() && BL.api.me.status === "approved") { BL.toast(tokOn() ? "Top up tokens to go online." : "Buy a day pass to go online.", "err"); location.hash = "#/pass"; return; }
        BL.busy(e.currentTarget, async () => { await patchRider({ online: !rider.online, ...(rider.online ? {} : await share()) }); paintStatus(); await loadJobs(); BL.toast(rider.online ? "You are online." : "You are offline.", rider.online ? "ok" : ""); });
      };
      BL.html(BL.$("#rTiles", sec), BL.h`${BL.tile({ tile: "jobs", ico: "jobs", label: "Jobs" })}${BL.tile({ href: "#/pass", ico: "pass", label: "Earnings" })}${BL.tile({ href: "#/join", ico: "docs", label: "Documents" })}${BL.tile({ href: "#/contact", ico: "help", label: "Help" })}`);
      sec.addEventListener("click", (e) => {
        if (e.target.closest("[data-tile=jobs]")) return BL.$("#rJobs", sec).scrollIntoView({ behavior: "smooth", block: "start" });
        const b = e.target.closest("[data-act]"); if (b) act(b);
      });
    },
    async show() {
      if (!(await myRider())) return BL.toast("Rider profile missing. Contact BodaLink.", "err");
      await BL.api.refresh(); await loadBal();
      paintStatus(); await loadJobs();
      BL.deck.mount(BL.$("#rDeck", sec));
      unsubs = [BL.realtime.on("requests/*", () => soon(loadJobs)), BL.realtime.on("bids/*", () => soon(loadJobs)),
        BL.realtime.on("riders/*", (ev) => { if (ev.record.id === rider.id) { rider = ev.record; paintStatus(); paintJobs(); } })];
      clearInterval(ticker); clearInterval(beat);
      ticker = setInterval(() => {
        BL.$$("[data-ends]", sec).forEach((c) => { const l = Math.max(0, Math.round((BL.date(c.dataset.ends).getTime() - Date.now()) / 1000)); BL.$("[data-left]", c).textContent = l + "s left"; });
        if (!tokOn() && rider.online && !passOn()) { rider.online = false; paintStatus(); paintJobs(); BL.toast("Your day pass ended.", "err"); }
      }, 1000);
      beat = setInterval(() => { if (rider && rider.online && !document.hidden) share().then((loc) => patchRider({ online: true, ...loc })).catch(() => {}); }, 45000);
    },
    hide() { unsubs.forEach((u) => u()); unsubs = []; clearInterval(ticker); clearInterval(beat); },
  };

  /* ---------- tokens and day pass ---------- */
  let poll = null;
  async function topupSheet() {
    const wa = BL.config.SUPPORT_WHATSAPP, note = BL.config.MPESA_NOTE || "Pay by M-Pesa using the details BodaLink gave you.";
    const bundles = await BL.api.q(BL.db("token_bundles").select("price,bonus").eq("active", true).order("price")).catch(() => []);
    const text = "Hi BodaLink, I paid KSh ____ for tokens. M-Pesa code ____. Rider " + BL.api.me.name + ", plate " + rider.plate + ", phone +" + BL.api.me.phone + ".";
    BL.sheet(BL.h`<h3>Top up Boda tokens</h3><p class="muted" style="margin:6px 0 12px">KSh 1 buys 1 token. The smallest top-up is ${BL.money(BL.cfg.min_topup)}.</p>
      ${bundles.length ? BL.h`<div class="stack" style="gap:6px;margin-bottom:8px">${bundles.map((b) => BL.h`<div class="item"><div class="grow t">${BL.money(b.price)}</div><b>${b.price + b.bonus} tokens</b></div>`)}</div><p class="hint" style="margin-bottom:12px">Bonus tokens expire in ${BL.cfg.promo_expiry_days} days. Paid tokens expire ${BL.cfg.token_expiry_days} days after they are added.</p>` : BL.h`<p class="hint" style="margin-bottom:12px">Paid tokens expire ${BL.cfg.token_expiry_days} days after they are added.</p>`}
      <ol class="steps"><li class="done">${note}</li><li class="done">Send BodaLink a message with your name and the M-Pesa code.</li><li class="done">We add your tokens and send you an alert.</li></ol>
      ${wa ? BL.h`<a class="btn btn--green btn--block" style="margin-top:14px" target="_blank" rel="noopener" href="${BL.waLink(wa, text)}">Message BodaLink on WhatsApp</a>` : ""}
      <button class="btn btn--soft btn--block" style="margin-top:8px" data-close>Close</button>`);
  }
  BL.views.pass = {
    mount(s) {
      const $ = (x) => BL.$(x, s);
      $("#pBuy").onclick = () => {
        if (tokOn()) return topupSheet();
        const wa = BL.config.SUPPORT_WHATSAPP, note = BL.config.MPESA_NOTE || "Pay by M-Pesa using the details BodaLink gave you.";
        const text = "Hi BodaLink, I paid " + BL.money(BL.cfg.pass_price) + " for a day pass. Rider " + BL.api.me.name + ", plate " + rider.plate + ", phone +" + BL.api.me.phone + ".";
        BL.sheet(BL.h`<h3>Buy a day pass</h3><p class="muted" style="margin:6px 0 12px">${BL.money(BL.cfg.pass_price)} for ${BL.cfg.pass_hours} hours online.</p>
          <ol class="steps"><li class="done">${note}</li><li class="done">Send BodaLink a message with your name and the M-Pesa code.</li><li class="done">We switch your pass on and send you an alert.</li></ol>
          ${wa ? BL.h`<a class="btn btn--green btn--block" style="margin-top:14px" target="_blank" rel="noopener" href="${BL.waLink(wa, text)}">Message BodaLink on WhatsApp</a>` : ""}
          <button class="btn btn--soft btn--block" style="margin-top:8px" data-close>Close</button>`);
      };
    },
    async show(s) {
      const $ = (x) => BL.$(x, s);
      await myRider(); await BL.api.refresh(); await loadBal();
      const tok = tokOn();
      $("#pLabel").textContent = tok ? "Your Boda tokens" : "Your day pass"; $("#pHistH").textContent = tok ? "Token history" : "Pass history";
      const [t, hint] = passText();
      $("#pStatus").textContent = t; $("#pHint").textContent = hint;
      $("#pBuy").textContent = tok ? "Top up tokens" : (passOn() ? "Add " : "Buy ") + BL.cfg.pass_hours + " hours for " + BL.money(BL.cfg.pass_price);
      $("#pBuy").disabled = BL.api.me.status !== "approved";
      $("#pMsg").hidden = BL.api.me.status === "approved";
      if (BL.api.me.status !== "approved") $("#pMsg").textContent = tok ? "You can top up once BodaLink approves your account." : "You can buy a pass once BodaLink approves your account. Your first 24 hours are free.";
      $("#pBreak").hidden = !(tok && bal);
      if (tok && bal) $("#pBreak").textContent = "Paid " + tk(bal.paid) + ", bonus " + tk(bal.promo) + (Number(bal.held) ? ", held for open bids " + tk(bal.held) : "") + (bal.next_expiry ? ". Next tokens expire " + day(bal.next_expiry) + "." : ".");
      const [led, done] = await Promise.all([
        BL.api.q(tok ? BL.db("token_txns").select("*").eq("rider_id", rider.id).order("created_at", { ascending: false }).limit(40) : BL.db("ledger").select("*").eq("rider_id", rider.id).order("created_at", { ascending: false }).limit(30)).catch(() => []),
        BL.api.q(BL.db("requests").select("fare,done_at").eq("rider_id", rider.id).eq("status", "done").order("done_at", { ascending: false }).limit(100)).catch(() => []),
      ]);
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const earn = (since) => done.filter((r) => BL.date(r.done_at) >= since).reduce((a, r) => a + r.fare, 0);
      $("#eToday").textContent = BL.money(earn(start));
      $("#eWeek").textContent = BL.money(earn(new Date(start - 6 * 86400000)));
      if (tok) {
        const tn = { topup: "Top-up", bonus: "Bundle bonus", grant: "Free tokens", bid_hold: "Bid fee", bid_release: "Bid fee returned", trip_fee: "Job fee", trip_reversal: "Job fee returned", expiry: "Expired" };
        return BL.html($("#pLedger"), led.length ? BL.h`${led.map((l) => BL.h`<div class="item"><div class="grow"><div class="t">${tn[l.kind] || l.kind}</div><div class="s">${l.note ? l.note + ", " : ""}${BL.ago(l.created_at)}</div></div><b class="money">${(Number(l.tokens) > 0 ? "+" : "") + tk(l.tokens)}</b></div>`)}` : BL.h`<div class="empty">Your token history will show up here.</div>`);
      }
      const names = { pass: "Day pass", free_pass: "Free day", admin_pass: "Free time from BodaLink" };
      BL.html($("#pLedger"), led.length ? BL.h`${led.map((l) => BL.h`<div class="item"><div class="grow"><div class="t">${names[l.kind] || l.kind}</div><div class="s">${l.note}, ${BL.ago(l.created_at)}</div></div>
        <div style="text-align:right"><b class="money">${l.amount ? BL.money(l.amount) : "Free"}</b><div class="s">until ${BL.clock(l.valid_until)}</div></div></div>`)}`
        : BL.h`<div class="empty">Your passes will show up here.</div>`);
    },
    hide() { clearInterval(poll); },
  };

  /* ---------- verification checklist ---------- */
  const shrink = (file) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read that photo."))), "image/jpeg", 0.82);
    };
    img.onerror = () => reject(new Error("Could not read that photo."));
    img.src = URL.createObjectURL(file);
  });

  BL.views.join = {
    mount(s) {
      BL.$("#hSw", s).onclick = async (e) => {
        try { await patchRider({ helmet: !rider.helmet }); e.currentTarget.setAttribute("aria-checked", rider.helmet); BL.toast(rider.helmet ? "Saved. We will check it." : "Saved.", "ok"); }
        catch (er) { BL.toast(er.message, "err"); }
      };
      s.addEventListener("change", async (e) => {
        const inp = e.target.closest(".file input"); if (!inp || !inp.files[0]) return;
        const box = inp.closest(".file"), field = box.dataset.f;
        box.classList.add("busy");
        try {
          const blob = await shrink(inp.files[0]);
          const path = await BL.api.uploadDoc(field, blob); await patchRider({ [field]: path });
          BL.toast("Photo saved.", "ok");
          BL.views.join.show(s);
        } catch (er) { BL.toast(er.message, "err"); }
        box.classList.remove("busy");
      });
    },
    async show(s) {
      await BL.api.refresh(); await myRider();
      const me = BL.api.me, ok = me.status === "approved";
      const jp = BL.$("#jPrice", s); if (jp) jp.textContent = BL.money(BL.cfg.pass_price);
      if (tokOn()) BL.$("#jHint", s).textContent = "Once you are approved, top up at least " + BL.money(BL.cfg.min_topup) + " by M-Pesa. 1 shilling is 1 token. A job you win costs " + tk(BL.cfg.trip_fee) + " tokens." + (Number(BL.cfg.welcome_tokens) > 0 ? " New riders get " + tk(BL.cfg.welcome_tokens) + " free tokens when approved." : "");
      BL.$("#hSw", s).setAttribute("aria-checked", !!rider.helmet);
      const steps = [["Account created", true], ["Email confirmed", me.email_confirmed], ["Profile photo added", !!me.photo], ["National ID number given", !!me.national_id],
        ["ID photo uploaded", !!rider.id_photo], ["Bike and plate photo uploaded", !!rider.bike_photo], ["BodaLink review", ok]];
      const firstOpen = steps.findIndex((x) => !x[1]);
      BL.html(BL.$("#jSteps", s), BL.h`${steps.map(([t, d], i) => BL.h`<li class="${d ? "done" : i === firstOpen ? "now" : ""}">${t}</li>`)}`);
      const st = { approved: ["You are verified", tokOn() ? "Top up tokens, then open Jobs and go online." : "Open Jobs and go online. Your first 24 hours are free.", "ok"], pending: ["In review", "Finish the checklist. We review within a day and send you an alert.", "warn"],
        rejected: ["Needs attention", me.reject_reason || "Fix the items below and we will look again.", "err"], suspended: ["Suspended", "Contact BodaLink.", "err"] }[me.status];
      BL.html(BL.$("#jStatus", s), BL.h`<span class="badge badge--${st[2]}">${st[0]}</span><p style="margin-top:8px">${st[1]}</p>${ok ? BL.h`<a class="btn btn--green" style="margin-top:12px" href="#/rider">Go to jobs</a>` : ""}`);
      const urls = {}; for (const k of ["id_photo", "bike_photo"]) urls[k] = rider[k] ? await BL.api.docUrl(rider[k]) : "";
      BL.$$(".file", s).forEach((box) => {
        const f = box.dataset.f, img = BL.$("img", box); if (img) img.remove();
        box.classList.toggle("done", !!rider[f]);
        BL.$("span", box).textContent = rider[f] ? "Saved. Tap to replace" : BL.$("span", box).textContent.replace("Saved. Tap to replace", "Tap to take a photo");
        if (urls[f]) { const i = document.createElement("img"); i.alt = ""; i.src = urls[f]; box.prepend(i); }
      });
    },
  };
})();
