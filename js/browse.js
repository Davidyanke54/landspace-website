// ============================================
// BROWSE PAGE — search + filter all LIVE listings (Zillow/Airbnb style).
// Loads every listing once, then filters/sorts in the browser.
// Hides listings that are pending admin approval, rejected, deleted,
// or that the agent asked to delete.
// Phone + address stay locked (listingSecrets).
// Can show only one agent's homes: browse.html?agent=AGENT_ID
// ============================================

const grid = document.getElementById("browseGrid");
const resultCount = document.getElementById("resultCount");
const fKeyword = document.getElementById("fKeyword");
const fArea = document.getElementById("fArea");
const fMin = document.getElementById("fMin");
const fMax = document.getElementById("fMax");
const fSort = document.getElementById("fSort");
const clearBtn = document.getElementById("clearBtn");
const navLinks = document.getElementById("navLinks");

const HIDDEN_STATUSES = ["pending", "rejected", "declined", "deleted", "removed", "expired"];

let allListings = [];
const agentCache = {};   // agentId -> { name, pic, verified, avg, count }
let isLoggedIn = false;
let loaded = false;

// ---------- SAFETY: never put raw text into innerHTML ----------
function esc(text) {
    const d = document.createElement("div");
    d.textContent = text == null ? "" : String(text);
    return d.innerHTML.replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function isPublic(l) {
    if (l.deleteRequested === true) return false;
    const status = String(l.status || "").toLowerCase();
    return !HIDDEN_STATUSES.includes(status);
}

function coverOf(l) {
    return l.photoUrl || l.imageUrl || (Array.isArray(l.photos) && l.photos[0]) || l.videoThumb || "";
}

function photoCount(l) {
    if (Array.isArray(l.photos)) return l.photos.length;
    return coverOf(l) ? 1 : 0;
}

// ---------- NAV ----------
firebase.auth().onAuthStateChanged((user) => {
    isLoggedIn = !!user;
    if (user) {
        navLinks.innerHTML = `<a href="studentdashboard.html" class="btn-primary">My Dashboard</a>`;
    }
    render();
});

// ---------- READ ?area= AND ?agent= FROM THE URL ----------
const params = new URLSearchParams(window.location.search);
if (params.get("area")) fArea.value = params.get("area");
let agentFilter = params.get("agent");   // set when coming from "Agents near you"

// ---------- LOAD LISTINGS ----------
db.ref("listings").once("value")
    .then((snapshot) => {
        snapshot.forEach((child) => {
            const l = { id: child.key, ...child.val() };
            if (isPublic(l)) allListings.push(l);
        });
        loaded = true;
        render();
        loadAgents();
    })
    .catch((error) => {
        console.error("Error loading listings:", error);
        grid.innerHTML = `<div class="state-box error"><i class="fa-solid fa-triangle-exclamation"></i>Could not load homes. Check your connection and refresh. If it keeps happening, the database rules may need to allow public reading of listings.</div>`;
        resultCount.textContent = "";
    });

// ---------- LOAD EACH AGENT ONCE ----------
function loadAgents() {
    const ids = [...new Set(allListings.map((l) => l.landlordId).filter(Boolean))];
    ids.forEach((id) => {
        const profileP = db.ref("publicProfiles/" + id).once("value").catch(() => null);
            const badgeP = db.ref("verifiedAgents/" + id).once("value").catch(() => null);
        const reviewsP = db.ref("reviews/" + id).once("value").catch(() => null);
        Promise.all([profileP, reviewsP, badgeP]).then(([pSnap, rSnap, vSnap]) => {
            const p = (pSnap && pSnap.val()) || {};
            if (!p) return;
            let total = 0, count = 0;
            if (rSnap) rSnap.forEach((c) => { total += (c.val().rating || 0); count++; });
            agentCache[id] = {
                name: p.fullName || "Agent",
                pic: p.photoUrl || "",
                verified: !!vSnap && vSnap.val() === true,
                avg: count ? (total / count).toFixed(1) : null,
                count: count
            };
            render();
        });
    });
}

// ---------- FILTER + SORT ----------
function getFiltered() {
    const kw = fKeyword.value.trim().toLowerCase();
    const area = fArea.value;
    const min = fMin.value === "" ? 0 : Number(fMin.value);
    const max = fMax.value === "" ? Infinity : Number(fMax.value);

    let list = allListings.filter((l) => {
        if (area && l.area !== area) return false;
        if (agentFilter && l.landlordId !== agentFilter) return false;
        const price = Number(l.price) || 0;
        if (price < min || price > max) return false;
        if (kw) {
            const hay = ((l.title || "") + " " + (l.description || "") + " " + (l.area || "")).toLowerCase();
            if (!hay.includes(kw)) return false;
        }
        return true;
    });

    const sort = fSort.value;
    if (sort === "low") list.sort((a, b) => a.price - b.price);
    else if (sort === "high") list.sort((a, b) => b.price - a.price);
    else list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    return list;
}

// ---------- RENDER ----------
const BADGE_STYLE = "background:rgba(15,23,42,.78);color:#fff;font-size:.72rem;font-weight:600;padding:.2rem .55rem;border-radius:6px;";

function mediaHtml(l) {
    const cover = coverOf(l);
    if (!cover) return "";
    if (cover.includes("/video/upload/")) {
        return `<video src="${esc(cover)}" muted playsinline preload="metadata" controls></video>`;
    }
    return `<a href="listing.html?id=${encodeURIComponent(l.id)}" aria-label="View ${esc(l.title)}"><img src="${esc(cover)}" alt="${esc(l.title)}" loading="lazy"></a>`;
}

function badgesHtml(l) {
    const count = photoCount(l);
    let html = "";
    if (count > 1) html += `<span style="${BADGE_STYLE}"><i class="fa-solid fa-images"></i> ${count}</span>`;
    if (l.videoUrl) html += `<span style="${BADGE_STYLE}"><i class="fa-solid fa-video"></i> Video</span>`;
    if (!html) return "";
    return `<div style="position:absolute;right:.6rem;bottom:.6rem;display:flex;gap:.4rem;">${html}</div>`;
}

function agentHtml(id) {
    const info = agentCache[id];
    if (!info) return `<div class="lord-pic"><i class="fa-solid fa-user"></i></div><div class="lord-name">Agent</div>`;
    const pic = info.pic ? `<img src="${esc(info.pic)}" alt="">` : `<i class="fa-solid fa-user"></i>`;
    const verified = info.verified ? `<span title="Verified" aria-label="Verified" style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;margin-left:5px;border-radius:50%;background:#16a34a;color:#fff;font-size:11px;font-weight:700;vertical-align:middle;">✓</span>` : "";
    const rating = info.avg
        ? `<div class="lord-rating"><i class="fa-solid fa-star"></i> ${info.avg} (${info.count} review${info.count > 1 ? "s" : ""})</div>`
        : `<div class="lord-rating">No reviews yet</div>`;
    return `<div class="lord-pic">${pic}</div><div><div class="lord-name">${esc(info.name)}${verified}</div>${rating}</div>`;
}

function render() {
    if (!loaded) return;

    const list = getFiltered();
    const countText = list.length === 1 ? "1 home found" : list.length + " homes found";
    resultCount.textContent = agentFilter ? countText + " from this agent" : countText;

    if (list.length === 0) {
        grid.innerHTML = `<div class="state-box"><i class="fa-solid fa-house-circle-exclamation"></i>No homes match these filters. Try a wider price range or clear the filters.</div>`;
        return;
    }

    const unlockHref = isLoggedIn ? "studentdashboard.html" : "login.html";
    const unlockText = isLoggedIn ? "Unlock contact on dashboard" : "Log in to unlock contact";

    grid.innerHTML = list.map((l) => `
        <article class="home-card">
            <div class="home-media">
                ${mediaHtml(l)}
                <span class="home-area">${esc(l.area)}</span>
                ${badgesHtml(l)}
            </div>
            <div class="home-body">
                <div class="home-price">₦${Number(l.price).toLocaleString()} <small>per year</small></div>
                <a class="home-title" style="display:block;" href="listing.html?id=${encodeURIComponent(l.id)}">${esc(l.title)}</a>
                <p class="home-desc">${esc(l.description)}</p>
                <div class="home-lord">${agentHtml(l.landlordId)}</div>
                <a class="btn-unlock" href="${unlockHref}">${unlockText}</a>
            </div>
        </article>
    `).join("");
}

// ---------- WIRE UP FILTERS ----------
[fKeyword, fMin, fMax].forEach((el) => el.addEventListener("input", render));
[fArea, fSort].forEach((el) => el.addEventListener("change", render));

clearBtn.addEventListener("click", () => {
    fKeyword.value = "";
    fArea.value = "";
    fMin.value = "";
    fMax.value = "";
    fSort.value = "newest";
    agentFilter = null;   // also stop filtering by a single agent
    render();
});
