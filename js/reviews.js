(function () {
  const db = firebase.database();
  const grid = document.getElementById("dashboardGrid");
  if (!grid) return;

  function el(tag, text, css) {
    const e = document.createElement(tag);
    if (text) e.textContent = text;
    if (css) e.style.cssText = css;
    return e;
  }

  function addButtons() {
    grid.querySelectorAll(".apartment-card[data-listing-id]").forEach((card) => {
      if (card.querySelector(".ls-report")) return;
      const b = el("button", "⚠ Report / Reviews", "position:absolute;top:10px;left:10px;z-index:2;background:#fff;color:#b91c1c;border:1px solid #fecaca;border-radius:20px;padding:7px 12px;font-weight:600;font-size:13px;");
      b.type = "button";
      b.className = "ls-report";
      b.onclick = (e) => {
        e.stopPropagation();
        openForListing(card.getAttribute("data-listing-id"));
      };
      const holder = card.querySelector(".card-img-holder") || card;
      holder.style.position = "relative";
      holder.appendChild(b);
    });
  }

  function openForListing(id) {
    db.ref("listings/" + id + "/landlordId").once("value").then((s) => {
      if (s.val()) openPanel(s.val());
      else alert("No agent found for this post.");
    });
  }

  function openPanel(agentId) {
    const user = firebase.auth().currentUser;
    if (!user) return;
    const ref = db.ref("reviews/" + agentId);
    const field = "display:block;width:100%;box-sizing:border-box;padding:10px;margin:8px 0;border:1px solid #cbd5e1;border-radius:8px;font:inherit;";

    const back = el("div", "", "position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:flex-end;justify-content:center;");
    const box = el("div", "", "background:#fff;color:#0f172a;width:100%;max-width:480px;max-height:85vh;overflow-y:auto;border-radius:16px 16px 0 0;padding:18px;box-sizing:border-box;");
    const close = el("button", "✕ Close", "float:right;border:0;background:none;font-size:14px;");
    close.onclick = () => back.remove();
    const summary = el("p", "Loading...", "color:#64748b;");
    const list = el("div");

    const stars = el("select", "", field);
    stars.add(new Option("Choose a rating", ""));
    for (let i = 5; i >= 1; i--) stars.add(new Option("★".repeat(i), i));
    const comment = el("textarea", "", field + "min-height:80px;");
    comment.maxLength = 500;
    comment.placeholder = "What happened with this agent?";
    const label = el("label", "", "display:block;margin:8px 0;");
    const scam = el("input");
    scam.type = "checkbox";
    label.append(scam, " This is a scam warning");
    const send = el("button", "Post publicly", field + "background:#0f172a;color:#fff;font-weight:600;");

    function load() {
    const starText = (v) => {
      const n = Math.max(0, Math.min(5, Math.round(v || 0)));
      return "★".repeat(n) + "☆".repeat(5 - n);
    };
    ref.once("value").then((snap) => {
      const all = [];
      snap.forEach((c) => { all.push(c.val()); });
      list.textContent = "";
      summary.textContent = "";
      if (!all.length) { summary.textContent = "No reviews yet."; return; }
      const avg = all.reduce((t, r) => t + (r.rating || 0), 0) / all.length;
      const warns = all.filter((r) => r.scam).length;
      summary.append(
        el("div", avg.toFixed(1), "font-size:40px;font-weight:700;color:#0f172a;"),
        el("div", starText(avg), "font-size:20px;color:#f59e0b;"),
        el("div", "Reviews: " + all.length + (warns ? " · Scam warnings: " + warns : ""))
      );
      for (let n = 5; n >= 1; n--) {
        const count = all.filter((r) => Math.round(r.rating) === n).length;
        const row = el("div", "", "display:flex;align-items:center;gap:8px;");
        const track = el("div", "", "flex:1;height:8px;background:#e2e8f0;border-radius:4px;");
        track.appendChild(el("div", "", "height:8px;border-radius:4px;background:#f59e0b;width:" + (count / all.length * 100) + "%;"));
        row.append(el("span", String(n)), track, el("span", String(count)));
        summary.appendChild(row);
      }
      all.sort((a, b) => b.createdAt - a.createdAt);
      list.style.maxHeight = "45vh";
      list.style.overflowY = "auto";
      const more = el("button", "Show more reviews", "width:100%;padding:10px;");
      more.type = "button";
      let shown = 0;
      const next = () => {
        all.slice(shown, shown + 20).forEach((r) => {
          const item = el("div", "", "border-top:1px solid #e2e8f0;padding:10px 0;color:#0f172a;");
          item.append(
            el("strong", r.studentName || "A student"),
            el("div", starText(r.rating) + "  " + new Date(r.createdAt).toLocaleDateString(), "color:#f59e0b;"),
            el("div", r.comment || "", "white-space:pre-wrap;overflow-wrap:anywhere;color:#0f172a;")
          );
          if (r.scam) item.prepend(el("div", "⚠ SCAM WARNING", "color:#b91c1c;font-weight:700;"));
          list.insertBefore(item, more);
        });
        shown += 20;
        if (shown >= all.length) more.remove();
      };
      list.appendChild(more);
      more.onclick = next;
      next();
    }).catch(() => { summary.textContent = "Couldn't load reviews."; });
  }

  ref.child(user.uid).once("value").then((s) => {
      const mine = s.val();
      if (!mine) return;
      stars.value = mine.rating;
      comment.value = mine.comment || "";
      scam.checked = !!mine.scam;
      send.textContent = "Update my review";
    });

    send.onclick = () => {
      if (!stars.value) return alert("Please choose a rating.");
      if (!comment.value.trim()) return alert("Please write a comment.");
      send.disabled = true;
      db.ref("users/" + user.uid + "/fullName").once("value")
        .then((s) => ref.child(user.uid).set({
          rating: Number(stars.value),
          comment: comment.value.trim(),
          scam: scam.checked,
          studentName: String(s.val() || "A student").split(" ")[0].slice(0, 40),
          createdAt: Date.now()
        }))
        .then(() => { load(); alert("Posted. Thank you."); })
        .catch((e) => alert("Could not post your review. Please try again."))
        .finally(() => { send.disabled = false; });
    };

    box.append(close, el("h3", "Agent reviews"), summary, list, stars, comment, label, send);
    back.appendChild(box);
    document.body.appendChild(back);
    load();
  }

  window.openReviewModalForListing = openForListing;
  new MutationObserver(addButtons).observe(grid, { childList: true, subtree: true });
  addButtons();
})();
