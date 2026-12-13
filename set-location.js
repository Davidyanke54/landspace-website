// ============================================
// SET LOCATION — an agent drops a pin so students can find them.
// Only a coarse location (rounded to ~1 km) is saved, in the
// separate node "agentLocations/{agentId}".
// ============================================

const statusEl = document.getElementById("status");
const saveBtn = document.getElementById("saveBtn");
const myLocBtn = document.getElementById("myLocBtn");

let currentUser = null;
let pin = null;        // { lat, lng }
let pinMarker = null;

const map = L.map("map").setView([6.5158, 3.385], 13);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: "&copy; OpenStreetMap contributors"
}).addTo(map);

function say(text, color) {
    statusEl.textContent = text;
    statusEl.style.color = color || "#1e293b";
}

function setPin(lat, lng, zoom) {
    pin = { lat: lat, lng: lng };
    if (pinMarker) {
        pinMarker.setLatLng([lat, lng]);
    } else {
        pinMarker = L.circleMarker([lat, lng], {
            radius: 11, color: "#1d4ed8", fillColor: "#2563eb", fillOpacity: 0.85, weight: 3
        }).addTo(map);
    }
    if (zoom) map.setView([lat, lng], zoom);
    saveBtn.disabled = false;
}

map.on("click", (e) => {
    setPin(e.latlng.lat, e.latlng.lng);
    say("Pin placed. Tap Save location when you are happy with it.");
});

myLocBtn.addEventListener("click", () => {
    if (!navigator.geolocation) {
        say("Your browser cannot share location. Tap the map instead.", "#dc2626");
        return;
    }
    say("Finding your location...");
    navigator.geolocation.getCurrentPosition(
        (pos) => {
            setPin(pos.coords.latitude, pos.coords.longitude, 15);
            say("Location found. Tap Save location.");
        },
        () => {
            say("Could not get your location. Allow location access, or tap the map instead.", "#dc2626");
        },
        { enableHighAccuracy: true, timeout: 12000 }
    );
});

// ---------- AUTH: agents only ----------
firebase.auth().onAuthStateChanged((user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }
    currentUser = user;

    db.ref("users/" + user.uid).once("value").then((snap) => {
        const data = snap.val();
        // "landlord" accepted for older accounts created before the rename
        if (!data || (data.role !== "agent" && data.role !== "landlord")) {
            saveBtn.disabled = true;
            myLocBtn.disabled = true;
            say("Only agents can set a location.", "#dc2626");
            return;
        }
        return db.ref("agentLocations/" + user.uid).once("value").then((locSnap) => {
            const saved = locSnap.val();
            if (saved && isFinite(saved.lat) && isFinite(saved.lng)) {
                setPin(Number(saved.lat), Number(saved.lng), 14);
                say("Your saved location is shown. Move the pin to change it.");
                saveBtn.disabled = true;
            }
        });
    }).catch((error) => {
        console.error(error);
    });
});

// ---------- SAVE (rounded so the exact spot is never stored) ----------
saveBtn.addEventListener("click", () => {
    if (!currentUser || !pin) return;

    const lat = Math.round(pin.lat * 100) / 100;
    const lng = Math.round(pin.lng * 100) / 100;

    saveBtn.disabled = true;
    say("Saving...");

    db.ref("agentLocations/" + currentUser.uid).set({
        lat: lat,
        lng: lng,
        updatedAt: Date.now()
    })
        .then(() => {
            say("Saved! Students near you can now find you.", "#166534");
        })
        .catch((error) => {
            console.error(error);
            saveBtn.disabled = false;
            say("Could not save. Please try again.", "#dc2626");
        });
});
