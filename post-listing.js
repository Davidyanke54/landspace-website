// ============================================
// LISTING DETAIL PAGE — one home with a photo gallery + video,
// the agent's profile, and reviews.
// Phone + address stay locked (listingSecrets).
// ============================================

const detail = document.getElementById("detail");
const navLinks = document.getElementById("navLinks");
const listingId = new URLSearchParams(window.location.search).get("id");

const HIDDEN_STATUSES = ["pending", "rejected", "declined", "deleted", "removed", "expired"];

let isLoggedIn = false;
let gallery = [];

function esc(text) {
    const d = document.createElement("div");
    d.textContent = text == null ? "" : String(text);
    return d.innerHTML;
}

function isPublic(l) {
    if (l.deleteRequested === true) return false;
    const status = String(l.status || "").toLowerCase();
    return !HIDDEN_STATUSES.includes(status);
}

function updateUnlockButton() {
    const btn = document.getElementById("unlockBtn");
    if (!btn) return;
    btn.href = isLoggedIn ? "studentdashboard.html" : "login.html";
    btn.textContent = isLoggedIn ? "Unlock contact on dashboard" : "Log in to unlock contact";
}

firebase.auth().onAuthStateChanged((user) => {
    isLoggedIn = !!user;
    if (user) {
        navLinks.innerHTML = `<a href="studentdashboard.html" class="btn-primary">My Dashboard</a>`;
    }
    updateUnlockButton();
});

function showMessage(icon, text) {
    detail.innerHTML = `<div class="state-box"><i class="fa-solid ${icon}"></i>${text}</div>`;
}

if (!listingId) {
    showMessage("fa-house-circle-exclamation", "No home selected. Go back and pick one from the list.");
} else {
    db.ref("listings/" + listingId).once("value")
        .then((snap) => {
            const l = snap.val();
            if (!l || !isPublic(l)) {
                showMessage("fa-house-circle-exclamation", "This home is no longer available.");
                return;
            }
            renderListing(l);
            loadAgent(l.landlordId);
        })
        .catch((error) => {
            console.error(error);
            showMessage("fa-triangle-exclamation", "Could not load this home. Check your connection and refresh.");
        });
}

// ---------- GALLERY ----------
function videoThumbOf(url) {
    return url.replace(/\.[^/.]+$/, ".jpg");
}

function buildGallery(l) {
    const items = [];
    const urls = (Array.isArray(l.photos) && l.photos.length)
        ? l.photos
        : [l.photoUrl || l.imageUrl].filter(Boolean);

    urls.forEach((u) => {
        if (u.includes("/video/upload/")) {
            items.push({ type: "video", url: u, thumb: videoThumbOf(u) });
        } else {
            items.push({ type: "photo", url: u, thumb: u });
        }
    });

    if (l.videoUrl) {
        items.push({ type: "video", url: l.videoUrl, thumb: l.videoThumb || videoThumbOf(l.videoUrl) });
    }
    return items;
}

function showMain(index) {
    const main = document.getElementById("mainMedia");
    const item = gallery[index];
    if (!main || !item) return;

    if (item.type === "video") {
        main.innerHTML = `<video src="${esc(item.url)}" poster="${esc(item.thumb)}" controls playsinline preload="metadata"></video>`;
    } else {
        main.innerHTML = `<img src="${esc(item.url)}" alt="Home photo ${index + 1}">`;
    }

    document.querySelectorAll(".thumb").forEach((t, i) => {
        t.classList.toggle("active", i === index);
    });
}

function renderGallery() {
    const thumbs = document.getElementById("thumbs");
    if (!thumbs) return;

    if (gallery.length <= 1) {
        thumbs.style.display = "none";
    } else {
        thumbs.innerHTML = gallery.map((item, i) => `
            <button type="button" class="thumb" data-index="${i}" aria-label="${item.type === "video" ? "Play video" : "Show photo " + (i + 1)}">
                <img src="${esc(item.thumb)}" alt="" loading="lazy">
                ${item.type === "video" ? `<span class="play"><i class="fa-solid fa-circle-play"></i></span>` : ""}
            </button>
        `).join("");

        thumbs.addEventListener("click", (e) => {
            const btn = e.target.closest(".thumb");
            if (btn) showMain(Number(btn.getAttribute("data-index")));
        });
    }

    showMain(0);
}

// ---------- PAGE ----------
function renderListing(l) {
    document.title = l.title + " | LandSpace";
    gallery = buildGallery(l);

    detail.innerHTML = `
        <div class="detail-grid">
            <div>
                <div class="detail-media" id="mainMedia"></div>
                <div class="thumbs" id="thumbs"></div>
            </div>
            <div>
                <span class="detail-area">${esc(l.area)}</span>
                <h1 class="detail-title">${esc(l.title)}</h1>
                <div class="detail-price">₦${Number(l.price).toLocaleString()} <small>per year</small></div>

                <div class="panel">
                    <h3>About this home</h3>
                    <p class="detail-desc">${esc(l.description)}</p>
                </div>

                <div class="panel">
                    <div class="lock-box">
                        <i class="fa-solid fa-lock"></i>
                        <p>The agent's phone number and the exact address unlock with a small fee.</p>
                    </div>
                    <a class="btn-unlock" id="unlockBtn" href="login.html">Log in to unlock contact</a>
                </div>

                <div class="panel" id="agentPanel">
                    <h3>Agent</h3>
                    <p class="lord-bio">Loading agent info...</p>
                </div>
            </div>
        </div>
    `;

    renderGallery();
    updateUnlockButton();
}

function loadAgent(agentId) {
    const panel = document.getElementById("agentPanel");
    if (!agentId || !panel) return;

    const profileP = db.ref("users/" + agentId).once("value").catch(() => null);
    const reviewsP = db.ref("reviews/" + agentId).once("value").catch(() => null);

    Promise.all([profileP, reviewsP]).then(([pSnap, rSnap]) => {
        const p = pSnap && pSnap.val();
        if (!p) {
            panel.innerHTML = `<h3>Agent</h3><p class="lord-bio">Agent details are not available right now.</p>`;
            return;
        }

        const reviews = [];
        if (rSnap) rSnap.forEach((c) => { reviews.push(c.val()); });
        reviews.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

        const total = reviews.reduce((sum, r) => sum + (r.rating || 0), 0);
        const avg = reviews.length ? (total / reviews.length).toFixed(1) : null;

        const pic = p.profilePicUrl ? `<img src="${esc(p.profilePicUrl)}" alt="">` : `<i class="fa-solid fa-user"></i>`;
        const verified = p.verified === true ? `<span class="lord-verified"><i class="fa-solid fa-circle-check"></i> Verified</span>` : "";
        const rating = avg
            ? `<div class="lord-rating"><i class="fa-solid fa-star"></i> ${avg} (${reviews.length} review${reviews.length > 1 ? "s" : ""})</div>`
            : `<div class="lord-rating">No reviews yet</div>`;
        const bio = p.bio ? `<p class="lord-bio">${esc(p.bio)}</p>` : "";

        const reviewsHtml = reviews.slice(0, 5).map((r) => {
            const n = Math.max(0, Math.min(5, r.rating || 0));
            return `
                <div class="review">
                    <div class="stars">${"★".repeat(n)}${"☆".repeat(5 - n)}</div>
                    ${r.comment ? `<p>${esc(r.comment)}</p>` : ""}
                    <div class="who">${esc(r.studentName || "A student")}</div>
                </div>`;
        }).join("");

        panel.innerHTML = `
            <h3>Agent</h3>
            <div class="lord-head">
                <div class="lord-pic">${pic}</div>
                <div>
                    <div class="lord-name">${esc(p.fullName || "Agent")}${verified}</div>
                    ${rating}
                </div>
            </div>
            ${bio}
            ${reviewsHtml ? `<h3 style="margin-top:1rem;">Reviews</h3>${reviewsHtml}` : ""}
        `;
    });
}
