// Cleaner listings: one card per agent, agent profile view, Load more.
// Sits on top of dashboard.js. Unlock, popup and reviews are unchanged.
(function () {
  const PAGE_SIZE = 6;
  const grid = document.getElementById("dashboardGrid");
  const select = document.getElementById("locationInput");
  if (!grid || !select || typeof renderListings !== "function") return;

  const params = new URLSearchParams(location.search);
  const rawId = params.get("agent") || "";
  const agentId = /^[A-Za-z0-9_-]+$/.test(rawId) ? rawId : "";
  const area = params.get("area");
  if ([...select.options].some((o) => o.value === area)) select.value = area;

  const drawCards = renderListings;
  let cards = [];
  let extra = {};
  let shown = PAGE_SIZE;
  let countLine = null;

  function el(tag, text, css) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (css) node.style.cssText = css;
    return node;
  }

  const moreBtn = el("button", "Load more", "display:none;margin:28px auto;padding:13px 34px;border:0;border-radius:8px;background:#1446e0;color:#fff;font-weight:700;font-size:15px;cursor:pointer;");
  moreBtn.type = "button";
  moreBtn.onclick = () => { shown += PAGE_SIZE; draw(); };
  grid.after(moreBtn);

  function draw() {
    drawCards(cards.slice(0, shown));
    moreBtn.style.display = cards.length > shown ? "block" : "none";
    if (agentId) return;
    grid.querySelectorAll(".apartment-card").forEach((card) => {
      const id = card.getAttribute("data-listing-id");
      const home = cards.find((c) => c.id === id);
      if (!home || !home.landlordId) return;
      const others = extra[home.landlordId];
      const link = el("a", "See more from this agent" + (others ? " (" + others + " more)" : ""),
        "display:block;margin:10px 0;padding:11px;text-align:center;border:2px solid #1446e0;border-radius:8px;color:#1446e0;font-weight:700;text-decoration:none;");
      link.href = "studentdashboard.html?agent=" + encodeURIComponent(home.landlordId) +
        "&area=" + encodeURIComponent(select.value);
      card.querySelector(".card-footer").before(link);
    });
  }

  renderListings = function (listings) {
    const newest = [...listings].reverse();
    extra = {};
    cards = newest;
    if (!agentId) {
      const seen = new Set();
      cards = newest.filter((home) => {
        const owner = home.landlordId;
        if (!owner) return true;
        if (seen.has(owner)) { extra[owner] = (extra[owner] || 0) + 1; return false; }
        seen.add(owner);
        return true;
      });
    }
    if (countLine) countLine.textContent = cards.length + (cards.length === 1 ? " home available" : " homes available");
    shown = PAGE_SIZE;
    draw();
  };

  if (!agentId) return;

  // ---------- AGENT PROFILE VIEW ----------
  select.closest(".search-box-container").style.display = "none";

  const header = el("section", "", "background:#fff;border:1px solid #dbe4ff;border-top:6px solid #1446e0;border-radius:14px;padding:20px;margin-bottom:24px;color:#071a5c;");
  const back = el("a", "← Back to search", "color:#1446e0;font-weight:700;text-decoration:none;");
  back.href = "studentdashboard.html?area=" + encodeURIComponent(select.value);
  const row = el("div", "", "display:flex;align-items:center;gap:14px;margin:16px 0 10px;");
  const name = el("h2", "Agent", "margin:0;font-size:22px;color:#071a5c;");
  const rating = el("p", "Loading rating...", "margin:4px 0;");
  countLine = el("p", "", "margin:4px 0;font-weight:700;");
  const bio = el("p", "", "margin:8px 0;");
  const reviewsBtn = el("button", "Read or write reviews", "margin-top:10px;padding:11px 20px;border:0;border-radius:8px;background:#1446e0;color:#fff;font-weight:700;");
  reviewsBtn.type = "button";
  reviewsBtn.onclick = () => {
    if (cards[0] && window.openReviewModalForListing) window.openReviewModalForListing(cards[0].id);
  };
  row.append(name);
  header.append(back, row, rating, countLine, bio, reviewsBtn);
  grid.before(header);

  filterResults = function () {
    db.ref("publicProfiles/" + agentId).once("value").then((snap) => {
      const p = snap.val() || {};
      name.textContent = p.fullName || "Agent";
      bio.textContent = p.bio || "";
      if (String(p.photoUrl || "").startsWith("https://")) {
        const pic = el("img", "", "width:64px;height:64px;border-radius:50%;object-fit:cover;");
        pic.src = p.photoUrl;
        pic.alt = "";
        row.prepend(pic);
      }
      return db.ref("verifiedAgents/" + agentId).once("value").then((v) => {
        if (v.val() !== true) return;
        const tick = el("span", "✓", "display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;margin-left:6px;border-radius:50%;background:#16a34a;color:#fff;font-size:12px;vertical-align:middle;");
        tick.title = "Verified agent";
        name.append(tick);
      });
    }).catch((e) => console.error("Agent details:", e));

    db.ref("reviews/" + agentId).once("value").then((snap) => {
      const all = [];
      snap.forEach((c) => { all.push(c.val()); });
      const avg = all.reduce((t, r) => t + (r.rating || 0), 0) / (all.length || 1);
      rating.textContent = all.length
        ? "★ " + avg.toFixed(1) + " (" + all.length + (all.length === 1 ? " review)" : " reviews)")
        : "No reviews yet";
    }).catch(() => { rating.textContent = "Couldn't load ratings"; });

    db.ref("listings").orderByChild("landlordId").equalTo(agentId).once("value").then((snap) => {
      const homes = [];
      snap.forEach((child) => {
        const d = child.val();
        if (d.status !== "approved" && d.status !== "active") return;
        const cover = d.photoUrl || d.imageUrl || "";
        let photos = Object.values(d.photos || {}).filter(Boolean);
        if (!photos.length && cover) photos = [cover];
        homes.push({
          id: child.key, title: d.title, area: d.area, description: d.description,
          price: d.price, imageUrl: cover, photos: photos, videoUrl: d.videoUrl || "",
          videoThumb: d.videoThumb || "", landlordId: d.landlordId
        });
      });
      renderListings(homes);
    }).catch((e) => {
      console.error("Agent listings:", e);
      grid.textContent = "Couldn't load this agent's homes. Please refresh.";
    });
  };
})();
