/* Rider sign-up: enter the 4 digit WhatsApp code, then wait for admin approval. */
(function () {
  const BL = (window.BL = window.BL || {});
  const $ = (s) => BL.$(s, sec);
  let sec, tick = null, expires = 0, again = 0, sentOnce = false;

  function paintTimer() {
    const left = Math.max(0, Math.ceil((expires - Date.now()) / 1000)), wait = Math.max(0, Math.ceil((again - Date.now()) / 1000));
    $("#vTimer").textContent = expires ? (left ? "Code expires in " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") : "Code expired. Ask for a new one.") : "";
    $("#vResend").disabled = wait > 0;
    $("#vResend").textContent = wait > 0 ? "New code in " + wait + "s" : "Send a new code";
    if (!left && !wait && tick) { clearInterval(tick); tick = null; }
  }
  const run = () => { paintTimer(); if (!tick) tick = setInterval(paintTimer, 1000); };

  async function send(btn) {
    const go = async () => {
      const r = await BL.api.otp("send");
      if (r && r.already) { await BL.api.refresh(); location.hash = BL.home(); return; }
      expires = Date.now() + 5 * 60000; again = Date.now() + 60000; sentOnce = true;
      $("#vCode").value = ""; $("#vCode").focus(); run();
      BL.toast("Code sent on WhatsApp.", "ok");
    };
    if (btn) return BL.busy(btn, go);
    try { await go(); } catch (e) { again = Date.now() + 60000; run(); BL.toast(e.message, "err"); }
  }

  const WHY = { wrong: "That code is not right.", expired: "That code has expired. Ask for a new one.", locked: "Too many wrong tries. Ask for a new code.", none: "Ask for a new code first." };

  BL.views.verify = {
    mount(s) {
      sec = s;
      $("#vCode").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 4); });
      $("#vResend").onclick = (e) => send(e.currentTarget);
      $("#vForm").onsubmit = (e) => {
        e.preventDefault();
        const code = $("#vCode").value;
        if (code.length !== 4) return BL.toast("Enter the 4 digit code.", "err");
        BL.busy(e.submitter, async () => {
          const r = await BL.api.otp("verify", code);
          if (r.ok) { await BL.api.refresh(); BL.toast("Number confirmed.", "ok"); location.hash = BL.home(); return; }
          $("#vCode").value = "";
          BL.toast((WHY[r.reason] || "That code did not work.") + (r.left ? " " + r.left + " tries left." : ""), "err");
        });
      };
    },
    show() {
      const me = BL.api.me;
      if (!me || me.phone_verified || me.status !== "pending" || BL.cfg.rider_otp !== 1) { location.hash = BL.home(); return; }
      $("#vPhone").textContent = "+" + me.phone;
      if (!sentOnce || expires < Date.now()) send(null); else run();
    },
    hide() { if (tick) { clearInterval(tick); tick = null; } },
  };
})();
