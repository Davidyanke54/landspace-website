// ============================================
// GOOGLE MAPS — one place for the key and the loader.
// The key is public by design (it is in the page code), so protect
// it in the Google Cloud console: restrict it to your websites and
// to the Maps JavaScript API only.
// ============================================

const GOOGLE_MAPS_KEY = "AIzaSyBrK9Q4cQ1WDiXfxahyfjM2Ge8CFgODm-0";

function loadGoogleMaps(onReady, onFail) {
    if (!GOOGLE_MAPS_KEY || GOOGLE_MAPS_KEY.indexOf("PASTE_") === 0) {
        if (onFail) onFail("Google Maps key is not set yet. Add it in js/maps-config.js.");
        return;
    }

    window.__mapsReady = onReady;

    const s = document.createElement("script");
    s.src = "https://maps.googleapis.com/maps/api/js?key=" +
        encodeURIComponent(GOOGLE_MAPS_KEY) + "&callback=__mapsReady&loading=async";
    s.async = true;
    s.onerror = function () {
        if (onFail) onFail("Could not load Google Maps. Check your internet connection.");
    };
    document.head.appendChild(s);
}
