/* Landing page: hero booking widget. Booking itself needs a verified passenger account. */
(function () {
  const BL = (window.BL = window.BL || {});
  const draft = (d) => localStorage.setItem("bl.draft", JSON.stringify(d));
  let size = "small";

  BL.views.landing = {
    mount(sec) {
      const $ = (s) => BL.$(s, sec);
      BL.sizeChips($("#wWeights"), size);
      $("#lTiles").addEventListener("click", (e) => {
        const t = e.target.closest("[data-tile]"); if (!t) return;
        const k = t.dataset.tile;
        if (k === "install") return BL.installApp();
        $('.seg [data-k="' + k + '"]').click();
        const f = $(k === "ride" ? "#wFrom" : "#wPFrom");
        f.scrollIntoView({ behavior: "smooth", block: "center" });
        f.focus({ preventScroll: true });
      });
      sec.addEventListener("click", (e) => {
        const tab = e.target.closest(".seg [data-k]");
        if (tab) {
          BL.$$(".seg [data-k]", sec).forEach((b) => b.setAttribute("aria-pressed", b === tab));
          $("#wRide").hidden = tab.dataset.k !== "ride";
          $("#wParcel").hidden = tab.dataset.k !== "parcel";
        }
        const w = e.target.closest("[data-w]");
        if (w) { size = w.dataset.w; BL.sizeChips($("#wWeights"), size); }
      });
      const gate = (d) => {
        draft(d);
        if (!BL.api.authed) location.hash = "#/auth?mode=register&role=passenger&next=/book";
        else if (BL.api.role === "passenger") location.hash = "#/book";
        else BL.toast("Sign in with a passenger account to book.", "err");
      };
      $("#wGo").onclick = () => gate({ kind: "ride", pickup: $("#wFrom").value.trim(), dropoff: $("#wDest").value.trim() });
      $("#wGo2").onclick = () => gate({ kind: "parcel", pickup: $("#wPFrom").value.trim(), dropoff: $("#wDrop").value.trim(), weight: size });
    },
    show(sec) {
      const $ = (s) => BL.$(s, sec), role = BL.api.role, T = BL.tile;
      BL.hello($("#lHello"));
      const books = !role || role === "passenger";   // riders and admins do not book
      $("#w").hidden = !books;
      const link = (href, ico, label) => T({ href, ico, label });
      const main = role === "rider" ? [link("#/rider", "jobs", "Jobs"), link("#/pass", "pass", "Earnings"), link("#/join", "docs", "Documents"), link("#/alerts", "alerts", "Alerts")]
        : role === "admin" ? [link("#/admin/overview", "admin", "Dashboard"), link("#/admin/riders", "riders", "Riders"), link("#/admin/passengers", "people", "Passengers"), link("#/alerts", "alerts", "Alerts")]
        : [T({ tile: "ride", ico: "riders", label: "Book a ride" }), T({ tile: "parcel", ico: "parcel", label: "Send a parcel", cls: "tile--parcel" }), link("#/trip", "trips", "My trips"), link("#/riders", "jobs", "Ride with us")];
      const more = [link("#/me", "me", "Account"), link("#/contact", "help", "Help"), link("#/about", "book", "About"), BL.canInstall() ? T({ tile: "install", ico: "home", label: "Install app" }) : ""];
      BL.html($("#lTiles"), BL.h`${main}${more}`);
      BL.deck.mount($("#lDeck"));
    },
  };

  // Public riders page: everything that concerns riders lives here
  BL.views.riders = {
    show(sec) {
      const tok = BL.cfg.token_mode === 1;
      const set = (sel, v) => BL.$$(sel, sec).forEach((e) => (e.textContent = v));
      BL.$$("[data-mode]", sec).forEach((e) => (e.hidden = (e.dataset.mode === "token") !== tok));
      set("[data-pass]", BL.money(BL.cfg.pass_price));
      set("[data-min-topup]", BL.money(BL.cfg.min_topup));
      set("[data-trip-fee]", BL.cfg.trip_fee);
    },
  };
})();
