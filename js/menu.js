/* Left drawer menu: the links that used to sit in the footer. Version 1.0 */
(function () {
  const BL = (window.BL = window.BL || {});
  BL.VERSION = "1.0";
  const btn = document.getElementById("menuBtn"), drawer = document.getElementById("drawer"),
    scrim = document.getElementById("drawerScrim"), nav = document.getElementById("drawerNav"), closeBtn = document.getElementById("drawerClose");
  if (!btn || !drawer || !nav) return;

  const link = (href, label) => BL.h`<a href="${href}">${label}</a>`;
  function paint() {
    const authed = BL.api.authed, here = "#" + BL.router.parse().path;
    const body = authed
      ? BL.h`${link(BL.home(), "Home")}${link("#/alerts", "Alerts")}${link("#/me", "Account")}`
      : BL.h`<h4>Get started</h4>${link("#/auth?mode=register&role=passenger&next=/book", "Book a ride")}${link("#/auth?mode=register&role=passenger&next=/book&kind=parcel", "Send a parcel")}${link("#/riders", "Ride with us")}${link("#/auth?mode=login", "Sign in")}`;
    BL.html(nav, BL.h`${body}<h4>About</h4>${link("#/about", "About BodaLink")}<h4>Help and legal</h4>${link("#/terms", "Policies and terms")}${link("#/contact", "Contact us")}${authed ? BL.h`<h4>Session</h4><button type="button" class="out" data-out>Sign out</button>` : ""}`);
    nav.querySelectorAll("a").forEach((a) => { if (a.getAttribute("href").split("?")[0] === here) a.setAttribute("aria-current", "page"); });
  }

  function open() {
    paint();
    scrim.hidden = false; requestAnimationFrame(() => scrim.classList.add("on"));
    drawer.removeAttribute("inert"); drawer.setAttribute("aria-hidden", "false"); drawer.classList.add("on");
    btn.setAttribute("aria-expanded", "true"); document.body.classList.add("drawer-open");
    closeBtn.focus();
  }
  function close(refocus) {
    if (!drawer.classList.contains("on")) return;
    drawer.classList.remove("on"); scrim.classList.remove("on");
    drawer.setAttribute("aria-hidden", "true"); drawer.setAttribute("inert", "");
    btn.setAttribute("aria-expanded", "false"); document.body.classList.remove("drawer-open");
    setTimeout(() => { if (!drawer.classList.contains("on")) scrim.hidden = true; }, 260);
    if (refocus) btn.focus();
  }

  btn.addEventListener("click", open);
  closeBtn.addEventListener("click", () => close(true));
  scrim.addEventListener("click", () => close(true));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(true); });
  drawer.addEventListener("click", (e) => {
    if (e.target.closest("[data-out]")) { close(); BL.api.logout(); return; }
    if (e.target.closest("a")) close();
  });
  window.addEventListener("hashchange", () => close());
  BL.on("auth", () => drawer.classList.contains("on") && paint());
})();
