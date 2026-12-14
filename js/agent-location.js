// js/agent-location.js
// Lets a verified agent share their live location to Firebase (agentLocations/<uid>)
(function () {
    var MAX_ACCURACY_METERS = 100;     // ignore GPS readings worse than this
    var MIN_SECONDS_BETWEEN_WRITES = 20;
    var MIN_METERS_MOVED = 15;

    var toggle = document.getElementById('shareLocationToggle');
    var statusEl = document.getElementById('locationStatus');
    if (!toggle || !statusEl) return;

    var user = null;
    var watchId = null;
    var locRef = null;
    var disconnectSet = false;
    var last = { time: 0, lat: null, lng: null };

    function setStatus(msg, color) {
        statusEl.textContent = msg;
        statusEl.style.color = color || '#64748b';
    }

    function metersBetween(lat1, lng1, lat2, lng2) {
        var R = 6371000;
        var toRad = function (d) { return d * Math.PI / 180; };
        var dLat = toRad(lat2 - lat1);
        var dLng = toRad(lng2 - lng1);
        var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
                Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function onPosition(pos) {
        var lat = pos.coords.latitude;
        var lng = pos.coords.longitude;
        var accuracy = pos.coords.accuracy;

        if (accuracy > MAX_ACCURACY_METERS) {
            setStatus('Waiting for a stronger GPS signal (currently about ' + Math.round(accuracy) + ' m off). Try near a window or outside.', '#b45309');
            return;
        }

        var now = Date.now();
        var secondsSince = (now - last.time) / 1000;
        var moved = last.lat === null ? Infinity : metersBetween(last.lat, last.lng, lat, lng);

        // Save the first reading right away, then only when time has passed AND the agent moved
        if (last.lat !== null && (secondsSince < MIN_SECONDS_BETWEEN_WRITES || moved < MIN_METERS_MOVED)) {
            if (secondsSince >= 120) { /* heartbeat so the pin never looks stale */ } else { return; }
        }

        last = { time: now, lat: lat, lng: lng };

        locRef.set({
            lat: lat,
            lng: lng,
            accuracy: Math.round(accuracy),
            updatedAt: firebase.database.ServerValue.TIMESTAMP
        }).then(function () {
            if (!disconnectSet) {
                locRef.onDisconnect().remove();
                disconnectSet = true;
            }
            setStatus('You are visible on the map (accuracy about ' + Math.round(accuracy) + ' m).', '#16a34a');
        }).catch(function (err) {
            console.error('Location save failed:', err);
            stopSharing(false);
            toggle.checked = false;
            if (err && err.code === 'PERMISSION_DENIED') {
                setStatus('Your account must be verified by LandSpace before you can appear on the map.', '#dc2626');
            } else {
                setStatus('Could not save your location. Check your internet and try again.', '#dc2626');
            }
        });
    }

    function onGeoError(err) {
        toggle.checked = false;
        stopSharing(false);
        if (err.code === 1) {
            setStatus('Location permission denied. Allow location for this site in Chrome (lock icon next to the address), then try again.', '#dc2626');
        } else if (err.code === 2) {
            setStatus('Your phone could not find your location. Turn on GPS/Location and try again.', '#dc2626');
        } else {
            setStatus('Location request timed out. Try again.', '#dc2626');
        }
    }

    function startSharing() {
        if (!user) { toggle.checked = false; setStatus('Please log in again.', '#dc2626'); return; }
        if (!navigator.geolocation) {
            toggle.checked = false;
            setStatus('This browser does not support location.', '#dc2626');
            return;
        }
        locRef = firebase.database().ref('agentLocations/' + user.uid);
        disconnectSet = false;
        last = { time: 0, lat: null, lng: null };
        setStatus('Finding your location...');
        watchId = navigator.geolocation.watchPosition(onPosition, onGeoError, {
            enableHighAccuracy: true,
            maximumAge: 10000,
            timeout: 20000
        });
    }

    function stopSharing(showMessage) {
        if (watchId !== null) {
            navigator.geolocation.clearWatch(watchId);
            watchId = null;
        }
        if (locRef) {
            locRef.onDisconnect().cancel();
            locRef.remove().catch(function () {});
            locRef = null;
        }
        disconnectSet = false;
        if (showMessage) setStatus('Location sharing is off. Students cannot see you on the map.');
    }

    toggle.addEventListener('change', function () {
        if (toggle.checked) startSharing();
        else stopSharing(true);
    });

    // Remove the pin when logging out or closing the page
    var logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', function () { stopSharing(false); }, true);
    window.addEventListener('pagehide', function () { stopSharing(false); });

    firebase.auth().onAuthStateChanged(function (u) {
        user = u;
        toggle.disabled = !u;
        if (!u) stopSharing(false);
    });
})();
