/* Account page for every role: identity details, alerts, install, sign out. */
(function () {
  const BL = (window.BL = window.BL || {});
  BL.views.me = {
    mount(sec) {
      const $ = (s) => BL.$(s, sec);
      $("#mOut").onclick = () => BL.api.logout();
      $("#mPush").onclick = (e) => BL.busy(e.currentTarget, async () => { await BL.push.enable(); BL.toast("Alerts are on.", "ok"); BL.views.me.show(sec); });
      $("#mInstall").onclick = () => BL.installApp();
      $("#mPw").onclick = () => BL.sheet(BL.h`<form class="stack" id="pwForm" novalidate><h3>Change password</h3>
        <div class="field"><label for="cpA">New password (8 or more characters)</label><input class="input" id="cpA" type="password" autocomplete="new-password"></div>
        <div class="field"><label for="cpB">Repeat it</label><input class="input" id="cpB" type="password" autocomplete="new-password"></div>
        <button class="btn btn--green btn--block" type="submit">Save password</button></form>`, (s, close) => {
        BL.$("#pwForm", s).onsubmit = (e) => {
          e.preventDefault();
          const a = BL.$("#cpA", s).value;
          if (a.length < 8) return BL.toast("Your password needs at least 8 characters.", "err");
          if (a !== BL.$("#cpB", s).value) return BL.toast("The two passwords do not match.", "err");
          BL.busy(e.submitter, async () => { await BL.api.updatePassword(a); BL.toast("Password changed.", "ok"); close(); });
        };
      });
      $("#mSave").onclick = (e) => {
        const nid = $("#mNid").value.trim();
        if (nid && !/^\d{6,10}$/.test(nid)) return BL.toast("Check your ID number.", "err");
        const ep = $("#mEp").value.trim();
        if (ep && !BL.normPhone(ep)) return BL.toast("Check the emergency phone number.", "err");
        BL.busy(e.currentTarget, async () => {
          await BL.api.q(BL.db("profiles").update({ national_id: nid || null, emergency_name: $("#mEn").value.trim() || null, emergency_phone: ep ? BL.normPhone(ep) : null }).eq("id", BL.api.me.id));
          await BL.api.refresh();
          BL.toast("Saved. BodaLink will confirm your ID.", "ok");
          BL.views.me.show(sec);
        });
      };
    },
    show(sec) {
      const me = BL.api.me, $ = (s) => BL.$(s, sec);
      $("#mAv").textContent = BL.initials(me.name);
      if (me.photo) { $("#mAv").setAttribute("data-photo", me.photo); $("#mAv").removeAttribute("data-ph"); }
      $("#mName").textContent = me.name;
      $("#mPhone").textContent = "+" + me.phone + (me.email ? ", " + me.email : "");
      const b = $("#mBadge");
      const map = { passenger: me.id_verified ? ["ID verified", "ok"] : ["Passenger", ""], admin: ["Admin", "ok"],
        rider: { pending: ["In review", "warn"], approved: ["Verified rider", "ok"], rejected: ["Needs attention", "err"], suspended: ["Suspended", "err"] }[me.status] };
      const [text, kind] = map[me.role] || map.rider || ["", ""];
      b.textContent = text; b.className = "badge" + (kind ? " badge--" + kind : "");
      $("#mPass").hidden = me.role !== "passenger";
      $("#mNid").value = me.national_id || ""; $("#mEn").value = me.emergency_name || ""; $("#mEp").value = me.emergency_phone ? "0" + me.emergency_phone.slice(3) : "";
      $("#mRider").hidden = me.role !== "rider";
      $("#mRiderMsg").textContent = { pending: BL.cfg.token_mode === 1 ? "Finish your documents. BodaLink reviews riders within a day." : "Finish your documents. BodaLink reviews riders within a day, and your first 24 hours online are free.", approved: "You are verified and can go online.", rejected: me.reject_reason || "Open your checklist to see what to fix.", suspended: "Your account is suspended. Contact BodaLink." }[me.status] || "";
      $("#mPush").textContent = BL.push.enabled() ? "Alerts are on" : "Turn on job and trip alerts";
      $("#mPush").disabled = BL.push.enabled();
      $("#mPush").hidden = !BL.push.supported() || !BL.cfg.vapid_public_key;
      $("#mInstall").hidden = !BL.canInstall();
    },
  };
})();
