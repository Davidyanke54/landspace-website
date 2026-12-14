// js/agents-near.js
// "Agents near you": live map of verified, online agents with photo pins + distance list
(function () {
    var MAP_ID = "DEMO_MAP_ID";            // replace with your own Map ID before launch
    var FRESH_MINUTES = 15;                // hide agents not updated within this time
    var DEFAULT_CENTER = { lat: 6.5244, lng: 3.3792 }; // Lagos, used until we know where the student is

    var noticeEl = document.getElementById('locNotice');
    var countEl = document.getElementById('nearCount');
    var listEl = document.getElementById('agentList');

    var map, infoWindow, AdvancedMarkerElement;
    var mapReady = false;
    var agents = {};      // uid -> { lat, lng, accuracy, updatedAt }
    var profiles = {};    // uid -> profile object, or null if none (undefined = not loaded yet)
    var loadingProfile = {};
    var markers = {};     // uid -> marker
    var me = null;        // { lat, lng } of the student
    var myMarker = null;
    var serverOffset = 0;
    var didFit = false;

    function showNotice(msg, isError) {
        noticeEl.textContent = msg;
        noticeEl.className = 'loc-notice show' + (isError ? ' error' : '');
    }

    function serverNow() { return Date.now() + serverOffset; }

    function haversine(a, b) {
        var R = 6371000;
        var rad = function (d) { return d * Math.PI / 180; };
        var dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
        var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
    }

    function formatDistance(m) {
        if (m < 1000) return Math.max(10, Math.round(m / 10) * 10) + ' m';
        return (m / 1000).toFixed(1) + ' km';
    }

    function timeAgo(ts) {
        var mins = Math.floor((serverNow() - ts) / 60000);
        if (mins < 1) return 'Updated just now';
        return 'Updated ' + mins + ' min ago';
    }

    function safeUrl(u) {
        return (typeof u === 'string' && u.indexOf('https://') === 0) ? u : null;
    }

    function agentName(p) {
        return (p && (p.fullName || p.username)) || 'Agent';
    }

    function initials(name) {
        var parts = String(name).trim().split(/\s+/).slice(0, 2);
        return parts.map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || 'A';
    }

    // Round photo (or initials if there is no photo / it fails to load)
    function fillAvatar(el, p) {
        var name = agentName(p);
        var url = safeUrl(p && p.photoUrl);
        el.textContent = '';
        if (url) {
            var img = document.createElement('img');
            img.alt = '';
            img.referrerPolicy = 'no-referrer';
            img.onerror = function () { el.textContent = initials(name); };
            img.src = url;
            el.appendChild(img);
        } else {
            el.textContent = initials(name);
        }
    }

    function lockedButton() {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn-locked';
        b.disabled = true;
        var i = document.createElement('i');
        i.className = 'fa-solid fa-lock';
        b.appendChild(i);
        b.appendChild(document.createTextNode(' Contact agent \u00B7 \u20A61,500 pass'));
        return b;
    }

    function buildPin(p) {
        var wrap = document.createElement('div');
        wrap.className = 'pin-wrap';
        var pin = document.createElement('div');
        pin.className = 'pin';
        fillAvatar(pin, p);
        var tail = document.createElement('div');
        tail.className = 'pin-tail';
        wrap.appendChild(pin);
        wrap.appendChild(tail);
        return wrap;
    }

    function buildInfo(item) {
        var box = document.createElement('div');
        box.className = 'iw';
        var n = document.createElement('div');
        n.className = 'iw-name';
        n.textContent = agentName(item.p);
        var m = document.createElement('div');
        m.className = 'iw-meta';
        m.textContent = (item.dist !== null ? formatDistance(item.dist) + ' away \u00B7 ' : '') + timeAgo(item.a.updatedAt);
        box.appendChild(n);
        box.appendChild(m);
        box.appendChild(lockedButton());
        return box;
    }

    function openInfo(item) {
        infoWindow.setContent(buildInfo(item));
        infoWindow.open({ map: map, anchor: markers[item.uid] });
    }

    function loadProfile(uid) {
        if (loadingProfile[uid]) return;
        loadingProfile[uid] = true;
        firebase.database().ref('publicProfiles/' + uid).once('value').then(function (snap) {
            profiles[uid] = snap.val() || null;
            render();
        }).catch(function () {
            profiles[uid] = null;
            render();
        });
    }

    function render() {
        if (!mapReady) return;
        var now = serverNow();
        var items = [];

        Object.keys(agents).forEach(function (uid) {
            var a = agents[uid];
            if (!a || typeof a.lat !== 'number' || typeof a.lng !== 'number' || typeof a.updatedAt !== 'number') return;
            if (now - a.updatedAt > FRESH_MINUTES * 60000) return;
            if (profiles[uid] === undefined) { loadProfile(uid); return; }
            items.push({
                uid: uid, a: a, p: profiles[uid],
                dist: me ? haversine(me, a) : null
            });
        });

        items.sort(function (x, y) {
            if (x.dist !== null && y.dist !== null) return x.dist - y.dist;
            return y.a.updatedAt - x.a.updatedAt;
        });

        // --- markers ---
        var visible = {};
        items.forEach(function (it) { visible[it.uid] = true; });
        Object.keys(markers).forEach(function (uid) {
            if (!visible[uid]) { markers[uid].map = null; delete markers[uid]; }
        });
        items.forEach(function (it) {
            var pos = { lat: it.a.lat, lng: it.a.lng };
            if (markers[it.uid]) {
                markers[it.uid].position = pos;
            } else {
                var mk = new AdvancedMarkerElement({
                    map: map, position: pos, content: buildPin(it.p), title: agentName(it.p)
                });
                mk.addListener('click', function () { openInfo(it); });
                markers[it.uid] = mk;
            }
        });

        // --- list ---
        listEl.textContent = '';
        if (!items.length) {
            countEl.textContent = '';
            var box = document.createElement('div');
            box.className = 'state-box';
            var ic = document.createElement('i');
            ic.className = 'fa-solid fa-location-crosshairs';
            box.appendChild(ic);
            box.appendChild(document.createTextNode('No agents are online near you right now. Check back soon.'));
            listEl.appendChild(box);
        } else {
            countEl.textContent = items.length + (items.length === 1 ? ' agent online' : ' agents online');
            items.forEach(function (it) {
                var card = document.createElement('div');
                card.className = 'agent-card';

                var top = document.createElement('div');
                top.className = 'agent-top';
                var av = document.createElement('div');
                av.className = 'agent-avatar';
                fillAvatar(av, it.p);
                var info = document.createElement('div');
                var nm = document.createElement('div');
                nm.className = 'agent-name';
                nm.textContent = agentName(it.p);
                var meta = document.createElement('div');
                meta.className = 'agent-meta';
                meta.textContent = timeAgo(it.a.updatedAt);
                info.appendChild(nm);
                info.appendChild(meta);
                top.appendChild(av);
                top.appendChild(info);
                if (it.dist !== null) {
                    var d = document.createElement('div');
                    d.className = 'agent-dist';
                    d.textContent = formatDistance(it.dist);
                    top.appendChild(d);
                }
                top.addEventListener('click', function () {
                    map.panTo({ lat: it.a.lat, lng: it.a.lng });
                    map.setZoom(Math.max(map.getZoom() || 0, 16));
                    openInfo(it);
                    document.getElementById('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
                });

                card.appendChild(top);
                card.appendChild(lockedButton());
                listEl.appendChild(card);
            });
        }

        // --- fit the map once, to show the student and the agents ---
        if (!didFit && items.length) {
            didFit = true;
            var bounds = new google.maps.LatLngBounds();
            if (me) bounds.extend(me);
            items.forEach(function (it) { bounds.extend({ lat: it.a.lat, lng: it.a.lng }); });
            map.fitBounds(bounds, 70);
            google.maps.event.addListenerOnce(map, 'idle', function () {
                if (map.getZoom() > 17) map.setZoom(17);
            });
        }
    }

    function locateStudent() {
        if (!navigator.geolocation) {
            showNotice('This browser does not support location, so distances cannot be shown.', false);
            return;
        }
        navigator.geolocation.getCurrentPosition(function (pos) {
            me = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            var dot = document.createElement('div');
            dot.className = 'me-dot';
            if (myMarker) myMarker.map = null;
            myMarker = new AdvancedMarkerElement({ map: map, position: me, content: dot, title: 'You are here' });
            if (!didFit) map.setCenter(me);
            if (!didFit) map.setZoom(14);
            render();
        }, function (err) {
            if (err.code === 1) {
                showNotice('Allow location for this site in Chrome (lock icon next to the address) to see how far each agent is from you.', false);
            } else {
                showNotice('Could not find your location. Turn on GPS and reload the page to see distances.', false);
            }
        }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
    }

    async function initMap() {
        try {
            var mapsLib = await google.maps.importLibrary('maps');
            var markerLib = await google.maps.importLibrary('marker');
            AdvancedMarkerElement = markerLib.AdvancedMarkerElement;
            map = new mapsLib.Map(document.getElementById('map'), {
                center: DEFAULT_CENTER, zoom: 12, mapId: MAP_ID,
                mapTypeControl: false, streetViewControl: false, fullscreenControl: true
            });
            infoWindow = new google.maps.InfoWindow();
            mapReady = true;

            locateStudent();

            firebase.database().ref('agentLocations').on('value', function (snap) {
                agents = snap.val() || {};
                render();
            }, function (err) {
                console.error('agentLocations read failed:', err);
                showNotice('Could not load agents right now. Please try again.', true);
            });

            setInterval(render, 30000); // drops agents that go stale
            render();
        } catch (e) {
            console.error(e);
            showNotice('The map could not be started. Check that the Maps JavaScript API is enabled for your key.', true);
        }
    }

    function start(user) {
        if (!user) { window.location.href = 'login.html'; return; }
        firebase.database().ref('.info/serverTimeOffset').once('value').then(function (s) {
            serverOffset = s.val() || 0;
        }).catch(function () {}).then(function () {
            loadGoogleMaps(initMap, function (msg) {
                showNotice(msg, true);
            });
        });
    }

    var started = false;
    firebase.auth().onAuthStateChanged(function (user) {
        if (started) return;
        started = true;
        start(user);
    });
})();
