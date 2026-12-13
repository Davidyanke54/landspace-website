// ============================================
// BROWSE PAGE — search + filter all listings (Zillow/Airbnb style).
// Loads every listing once, then filters/sorts in the browser,
// so no extra Firebase indexes are needed.
// Phone number + address stay locked (listingSecrets) — unlocking
// still happens on the student dashboard.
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

let allListings = [];
const landlordCache = {};   // landlordId -> { name, pic, verified, avg, count }
let isLoggedIn = false;
let loaded = false;   // true once listings have come back from Firebase

// ---------- SAFETY: never put raw text into innerHTML ----------
function esc(text) {
    const d = document.createElement("div");
    d.textContent = text == null ? "" : String(text);
    return d.innerHTML;
}

// ---------- NAV: show dashboard link if logged in ----------
firebase.auth().onAuthStateChanged((user) => {
    isLoggedIn = !!user;
    if (user) {
        navLinks.innerHTML = `<a href="studentdashboard.html" class="btn-primary">My Dashboard</a>`;
    }
    render(); // refresh the unlock button links
});

// ---------- READ ?area= FROM THE URL (from the homepage search) ----------
const params = new URLSearchParams(window.location.search);
if (params.get("area")) fArea.value = params.get("area");

// ---------- LOAD LISTINGS ----------
db.ref("listings").once("value")
    .then((snapshot) => {
        snapshot.forEach((child) => {
            allListings.push({ id: child.key, ...child.val() });
        });
        loaded = true;
        render();
        loadLandlords();
    })
    .catch((error) => {
        console.error("Error loading listings:", error);
        grid.innerHTML = `<div class="state-box error"><i class="fa-solid fa-triangle-exclamation"></i>Could not load homes. Check your connection and refresh. If it keeps happening, the database rules may need to allow public reading of listings.</div>`;
        resultCount.textContent = "";
    });

// ---------- LOAD EACH LANDLORD ONCE (name, photo, verified, rating) ----------
function loadLandlords() {
    const ids = [...new Set(allListings.map((l) => l.landlordId).filter(Boolean))];
    ids.forEach((id) => {
        const profileP = db.ref("users/" + id).once("value").catch(() => null);
        const reviewsP = db.ref("reviews/" + id).once("value").catch(() => null);
        Promise.all([profileP, reviewsP]).then(([pSnap, rSnap]) => {
            const p = pSnap && pSnap.val();
            if (!p) return;
            let total = 0, count = 0;
            if (rSnap) rSnap.forEach((c) => { total += (c.val().rating || 0); count++; });
            landlordCache[id] = {
                name: p.fullName || "Landlord",
                pic: p.profilePicUrl || "",
                verified: p.verified === true,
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
function mediaHtml(url, title) {
    if (!url) return "";
    if (url.includes("/video/upload/")) {
        return `<video src="${esc(url)}" muted playsinline preload="metadata" controls></video>`;
    }
    return `<img src="${esc(url)}" alt="${esc(title)}" loading="lazy">`;
}

function landlordHtml(id) {
    const info = landlordCache[id];
    if (!info) return `<div class="lord-pic"><i class="fa-solid fa-user"></i></div><div class="lord-name">Landlord</div>`;
    const pic = info.pic ? `<img src="${esc(info.pic)}" alt="">` : `<i class="fa-solid fa-user"></i>`;
    const verified = info.verified ? `<span class="lord-verified"><i class="fa-solid fa-circle-check"></i> Verified</span>` : "";
    const rating = info.avg
        ? `<div class="lord-rating"><i class="fa-solid fa-star"></i> ${info.avg} (${info.count} review${info.count > 1 ? "s" : ""})</div>`
        : `<div class="lord-rating">No reviews yet</div>`;
    return `<div class="lord-pic">${pic}</div><div><div class="lord-name">${esc(info.name)}${verified}</div>${rating}</div>`;
}

function render() {
    const list = getFiltered();

    if (!loaded) return; // still loading — keep the spinner

    resultCount.textContent = list.length === 1 ? "1 home found" : list.length + " homes found";

    if (list.length === 0) {
        grid.innerHTML = `<div class="state-box"><i class="fa-solid fa-house-circle-exclamation"></i>No homes match these filters. Try a wider price range or clear the filters.</div>`;
        return;
    }

    const unlockHref = isLoggedIn ? "studentdashboard.html" : "login.html";
    const unlockText = isLoggedIn ? "Unlock contact on dashboard" : "Log in to unlock contact";

    grid.innerHTML = list.map((l) => `
        <article class="home-card">
            <div class="home-media">
                ${mediaHtml(l.imageUrl, l.title)}
                <span class="home-area">${esc(l.area)}</span>
            </div>
            <div class="home-body">
                <div class="home-price">₦${Number(l.price).toLocaleString()} <small>per year</small></div>
                <div class="home-title">${esc(l.title)}</div>
                <p class="home-desc">${esc(l.description)}</p>
                <div class="home-lord">${landlordHtml(l.landlordId)}</div>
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
    render();
});
