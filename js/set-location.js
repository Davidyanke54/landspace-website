// ============================================
// SET LOCATION (Google Maps) — an agent drops a pin so students
// can find them. Only a coarse location (rounded to ~1 km) is
// saved, in the separate node "agentLocations/{agentId}".
// ============================================

const statusEl = document.getElementById("status");
const saveBtn = document.getElementById("saveBtn");
const myLocBtn = document.getElementById("myLocBtn");

let map = null;
let pinMarker = null;
let pin = null;            // { lat, lng }
let currentUser = null;
let isAgent = false;
let userChecked = false;
let savedLoaded = false;

function say(text, color) {
    statusEl.textContent = text;
    statusEl.style.color = color || "#1e293b";
}

// Google calls this if the key is wrong or blocked
window.gm_authFailure = function () {
    say("Google Maps could not start. Check the key and its website restrictions.", "#dc2626");
};

// ---------- MAP ----------
function initMap() {
    map = new google.maps.Map(document.getElementById("map"), {
        center: { lat: 6.5158, lng: 3.385 },
        zoom: 13,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false
    });

    map.addListener("click", (e) => {
        setPin(e.latLng.lat(), e.latLng.lng());
        say("Pin placed. Tap Save location when you are happy with it.");
    });

    maybeLoadSaved();
}

function setPin(lat, lng, zoom) {
    if (!map) {
        say("The map is still loading. Try again in a moment.", "#dc2626");
        return;
    }
    pin = { lat: lat, lng: lng };

    if (pinMarker) {
        pinMarker.setPosition(pin);
    } else {
        pinMarker = new google.maps.Marker({ position: pin, map: map, draggable: true });
        pinMarker.addListener("dragend", () => {
            const p = pinMarker.getPosition();
            pin = { lat: p.lat(), lng: p.lng() };
            saveBtn.disabled = false;
            say("Pin moved. Tap Save location.");
        });
    }

    if (zoom) {
        map.setCenter(pin);
        map.setZoom(zoom);
    }
    saveBtn.disabled = false;
}

myLocBtn.addEventListener("click", () => {
    if (!navigator.geolocation) {
        say("Your browser cannot share location. Tap the map instead.", "#dc2626");
        return;
    }
    say("Finding your location...");
    navigator.geolocation.getCurrentPosition(
        (pos) => {
            setPin(pos.coords.latitude, pos.coords.longitude, 15);
            say("Location found. Saving..."); saveBtn.click();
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

    db.ref("users/" + user.uid).once("value")
        .then((snap) => {
            const data = snap.val();
            // "landlord" accepted for older accounts created before the rename
            isAgent = !!data && (data.role === "agent" || data.role === "landlord");
            userChecked = true;

            if (!isAgent) {
                saveBtn.disabled = true;
                myLocBtn.disabled = true;
                say("Only agents can set a location.", "#dc2626");
                return;
            }
            maybeLoadSaved();
        })
        .catch((error) => {
            console.error(error);
        });
});

// Shows the agent's saved pin once BOTH the map and the account check are ready
function maybeLoadSaved() {
    if (savedLoaded || !map || !userChecked || !isAgent) return;
    savedLoaded = true;

    db.ref("agentLocations/" + currentUser.uid).once("value").then((locSnap) => {
        const saved = locSnap.val();
        if (saved && isFinite(saved.lat) && isFinite(saved.lng)) {
            setPin(Number(saved.lat), Number(saved.lng), 14);
            say("Your saved location is shown. Move the pin to change it.");
            saveBtn.disabled = true;
        }
    }).catch((error) => {
        console.error(error);
    });
}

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

// ---------- START ----------
loadGoogleMaps(initMap, (message) => say(message, "#dc2626"));
