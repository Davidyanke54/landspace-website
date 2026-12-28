// ============================================
// HOMEPAGE — fills "Featured Homes" with the newest REAL, approved
// listings from Firebase, and adds "See all homes" and
// "Find agents near you" buttons.
//
// If there are no approved listings yet, a friendly message shows.
// If Firebase cannot be reached, a message with a link to browse shows.
// ============================================

(function () {
    const grid = document.getElementById("listingsGrid");
    if (!grid || typeof db === "undefined") return;

    const HIDDEN_STATUSES = ["pending", "rejected", "declined", "deleted", "removed", "expired"];
    const HOW_MANY = 6;

    function esc(text) {
        const d = document.createElement("div");
        d.textContent = text == null ? "" : String(text);
        return d.innerHTML.replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }

    function isPublic(l) {
        if (!l || l.deleteRequested === true) return false;
        return !HIDDEN_STATUSES.includes(String(l.status || "").toLowerCase());
    }

    function coverOf(l) {
        let url = l.photoUrl || l.imageUrl || (Array.isArray(l.photos) && l.photos[0]) || l.videoThumb || "";
        // A video link becomes a still picture when it ends in .jpg
        if (url.includes("/video/upload/")) url = url.replace(/\.[^/.]+$/, ".jpg");
        return url;
    }

    function shortText(text, max) {
        const t = String(text || "").trim();
        return t.length > max ? t.slice(0, max).trim() + "…" : t;
    }

    function addButtons() {
        const section = grid.parentElement;
        if (!section || section.querySelector(".home-more")) return;

        const wrap = document.createElement("div");
        wrap.className = "home-more";
        wrap.style.cssText = "display:flex;gap:.8rem;justify-content:center;flex-wrap:wrap;margin-top:2.5rem;";
        wrap.innerHTML =
            '<a href="browse.html" class="btn-primary">See all homes</a>' +
            '<a href="agents-near-you.html" class="btn-primary" style="background:#1e3a5f;">' +
            '<i class="fa-solid fa-location-dot"></i> Find agents near you</a>';
        section.appendChild(wrap);
    }

    db.ref("listings").once("value")
        .then((snapshot) => {
            const list = [];
            snapshot.forEach((child) => {
                const l = { id: child.key, ...child.val() };
                if (isPublic(l)) list.push(l);
            });

            list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
            const latest = list.slice(0, HOW_MANY);

            if (latest.length === 0) {
                grid.innerHTML =
                    '<p class="grid-note">New homes are added by verified agents every day. Check back soon.</p>';
                addButtons();
                return;
            }

            // Which of these agents are verified?
            const ids = [...new Set(latest.map((l) => l.landlordId).filter(Boolean))];
            const verified = {};

            return Promise.all(ids.map((id) =>
                db.ref("verifiedAgents/" + id).once("value")
                    .then((s) => { verified[id] = s.val() === true; })
                    .catch(() => { verified[id] = false; })
            )).then(() => {
                grid.innerHTML = latest.map((l) => {
                    const img = coverOf(l);
                    const tag = verified[l.landlordId]
                        ? '<span class="verified-tag"><i class="fa-solid fa-circle-check" style="color:#16a34a;"></i> Verified Agent</span>'
                        : "";
                    return `
                        <a class="listing-card" href="listing.html?id=${encodeURIComponent(l.id)}" style="display:block;">
                            <div class="listing-img-wrap">
                                ${img ? `<img src="${esc(img)}" alt="${esc(l.title)}" loading="lazy">` : ""}
                            </div>
                            <div class="listing-info">
                                <h3>${esc(l.title)}</h3>
                                <p class="location"><i class="fa-solid fa-location-dot"></i> ${esc(l.area)}, Lagos</p>
                                <span class="listing-price">₦${Number(l.price).toLocaleString()} / yr</span>
                                <p class="listing-specs">${esc(shortText(l.description, 60))}</p>
                                ${tag}
                            </div>
                        </a>`;
                }).join("");
                addButtons();
            });
        })
        .catch((error) => {
            console.error("Could not load featured homes:", error);
            grid.innerHTML =
                '<p class="grid-note">We could not load homes right now. ' +
                '<a href="browse.html" style="color:#2563eb;font-weight:600;">Browse all homes</a></p>';
            addButtons();
        });
})();
