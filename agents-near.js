// ============================================
// AGENTS NEAR YOU — sorts agents by distance from the student.
// Uses the phone's location (asks permission) or a picked area.
// Agent locations are coarse (~1 km), saved in "agentLocations".
// ============================================

const HIDDEN_STATUSES = ["pending", "rejected", "declined", "deleted", "removed", "expired"];
const ONLY_AGENTS_WITH_HOMES = true;   // set to false to also show agents with no live homes

// Approximate centres, used when the student picks an area instead of sharing location
const AREA_CENTERS = {
    Sabo: [6.5042, 3.3735],
    Yaba: [6.5095, 3.3711],
    Bariga: [6.5372, 3.3924]
};

const findBtn = document.getElementById("findBtn");
const areaPick = document.getElementById("areaPick");
const nearStatus = document.getElementById("nearStatus");
const agentList = document.getElementById("agentList");

let agents = [];
let agentsLoaded = false;
let origin = null;   // [lat, lng]

const map = L.map("nearMap").setView([6.5158, 3.385], 12);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: "&copy; OpenStreetMap contributors"
}).addTo(map);
const layer = L.layerGroup().addTo(map);

function esc(text) {
    const d = document.createElement("div");
    d.textContent = text == null ? "" : String(text);
    return d.innerHTML;
}

function isPublic(l) {
    if (!l || l.deleteRequested === true) return false;
    return !HIDDEN_STATUSES.includes(String(l.status || "").toLowerCase());
}

// Straight-line distance in km between two points
function distanceKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const toRad = (x) => x * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

function formatDistance(km) {
    if (km < 1) return "Under 1 km";
    return "About " + km.toFixed(1) + " km";
}

// ---------- LOAD AGENTS ----------
function loadAgents() {
    nearStatus.textContent = "Loading agents...";

    return Promise.all([
        db.ref("agentLocations").once("value"),
        db.ref("listings").once("value")
    ])
        .then(([locSnap, listSnap]) => {
            const homes = {};
            listSnap.forEach((c) => {
                const l = c.val();
                if (isPublic(l) && l.landlordId) {
                    homes[l.landlordId] = (homes[l.landlordId] || 0) + 1;
                }
            });

            const base = [];
            locSnap.forEach((c) => {
                const v = c.val();
                if (v && isFinite(v.lat) && isFinite(v.lng)) {
                    base.push({ id: c.key, lat: Number(v.lat), lng: Number(v.lng), homes: homes[c.key] || 0 });
                }
            });

            const wanted = ONLY_AGENTS_WITH_HOMES ? base.filter((a) => a.homes > 0) : base;

            return Promise.all(wanted.map((a) => {
                const profileP = db.ref("users/" + a.id).once("value").catch(() => null);
                const reviewsP = db.ref("reviews/" + a.id).once("value").catch(() => null);
                return Promise.all([profileP, reviewsP]).then(([pSnap, rSnap]) => {
                    const p = (pSnap && pSnap.val()) || {};
                    let total = 0, count = 0;
                    if (rSnap) rSnap.forEach((r) => { total += (r.val().rating || 0); count++; });
                    a.name = p.fullName || "Agent";
                    a.pic = p.profilePicUrl || "";
                    a.verified = p.verified === true;
                    a.avg = count ? (total / count).toFixed(1) : null;
                    a.reviews = count;
                    return a;
                });
            }));
        })
        .then((list) => {
            agents = list;
            agentsLoaded = true;
            nearStatus.textContent = "";
            render();
        })
        .catch((error) => {
            console.error(error);
            nearStatus.textContent = "Could not load agents. Check your connection and refresh.";
            nearStatus.style.color = "#dc2626";
        });
}

// ---------- RENDER ----------
function render() {
    layer.clearLayers();

    if (!agentsLoaded) return;

    if (!origin) {
        agentList.innerHTML = `<div class="empty"><i class="fa-solid fa-location-dot"></i><br>Tap "Use my location" or pick your area to see agents near you.</div>`;
        return;
    }

    L.circleMarker(origin, {
        radius: 9, color: "#0f172a", fillColor: "#0f172a", fillOpacity: 0.9, weight: 2
    }).addTo(layer).bindPopup("You are here");

    const sorted = agents
        .map((a) => ({ a: a, km: distanceKm(origin[0], origin[1], a.lat, a.lng) }))
        .sort((x, y) => x.km - y.km);

    if (sorted.length === 0) {
        agentList.innerHTML = `<div class="empty">No agents have set their location yet. Check back soon, or <a href="browse.html" style="color:var(--accent);font-weight:600;">browse all homes</a>.</div>`;
        map.setView(origin, 13);
        return;
    }

    sorted.forEach((item) => {
        L.circleMarker([item.a.lat, item.a.lng], {
            radius: 9, color: "#1d4ed8", fillColor: "#2563eb", fillOpacity: 0.85, weight: 2
        }).addTo(layer).bindPopup(esc(item.a.name) + " · " + formatDistance(item.km));
    });

    const bounds = L.latLngBounds([origin].concat(sorted.slice(0, 5).map((i) => [i.a.lat, i.a.lng])));
    map.fitBounds(bounds, { padding: [30, 30], maxZoom: 15 });

    agentList.innerHTML = sorted.map((item) => {
        const a = item.a;
        const pic = a.pic ? `<img src="${esc(a.pic)}" alt="">` : `<i class="fa-solid fa-user"></i>`;
        const verified = a.verified ? `<span class="agent-verified"><i class="fa-solid fa-circle-check"></i> Verified</span>` : "";
        const rating = a.avg
            ? `<i class="fa-solid fa-star"></i> ${a.avg} (${a.reviews} review${a.reviews > 1 ? "s" : ""})`
            : "No reviews yet";
        return `
            <article class="agent-card">
                <div class="agent-pic">${pic}</div>
                <div class="agent-info">
                    <div class="agent-name">${esc(a.name)}${verified}</div>
                    <div class="agent-meta">${rating} · ${a.homes} home${a.homes === 1 ? "" : "s"}</div>
                    <a class="btn-homes" href="browse.html?agent=${encodeURIComponent(a.id)}">See their homes</a>
                </div>
                <div class="agent-dist">${formatDistance(item.km)}</div>
            </article>`;
    }).join("");
}

// ---------- GET THE STUDENT'S POSITION ----------
findBtn.addEventListener("click", () => {
    if (!navigator.geolocation) {
        nearStatus.textContent = "Your browser cannot share location. Pick your area instead.";
        nearStatus.style.color = "#dc2626";
        return;
    }
    nearStatus.style.color = "";
    nearStatus.textContent = "Finding your location...";
    areaPick.value = "";

    navigator.geolocation.getCurrentPosition(
        (pos) => {
            origin = [pos.coords.latitude, pos.coords.longitude];
            nearStatus.textContent = "";
            render();
        },
        () => {
            nearStatus.textContent = "We could not get your location. Allow location access, or pick your area instead.";
            nearStatus.style.color = "#dc2626";
        },
        { enableHighAccuracy: false, timeout: 12000 }
    );
});

areaPick.addEventListener("change", () => {
    const c = AREA_CENTERS[areaPick.value];
    if (!c) return;
    origin = c;
    nearStatus.style.color = "";
    nearStatus.textContent = "";
    render();
});

loadAgents();
