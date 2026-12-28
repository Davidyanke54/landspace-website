// js/agents-near.js
// "Agents near you" without a map: verified, online agents sorted by distance
(function () {
    var FRESH_MINUTES = 15; // hide agents not updated within this time

    // Approximate centre of each area (edit or add areas here)
    var AREAS = {
        "Sabo": { lat: 6.5030, lng: 3.3830 },
        "Yaba": { lat: 6.5095, lng: 3.3711 },
        "Akoka (UNILAG)": { lat: 6.5158, lng: 3.3984 },
        "Bariga": { lat: 6.5372, lng: 3.3850 },
        "Surulere": { lat: 6.5000, lng: 3.3569 },
        "Ikeja": { lat: 6.6018, lng: 3.3515 },
        "Ikorodu": { lat: 6.6194, lng: 3.5105 }
    };

    var noticeEl = document.getElementById('locNotice');
    var originEl = document.getElementById('originText');
    var countEl = document.getElementById('nearCount');
    var listEl = document.getElementById('agentList');
    var areaEl = document.getElementById('areaPick');
    var findBtn = document.getElementById('findBtn');

    var agents = {};        // uid -> { lat, lng, accuracy, updatedAt }
    var profiles = {};      // uid -> profile object, or null if none
    var loadingProfile = {};
    var me = null;          // student's own position
    var origin = null;      // where distances are measured from
    var serverOffset = 0;

    Object.keys(AREAS).forEach(function (name) {
        var o = document.createElement('option');
        o.value = name;
        o.textContent = name;
        areaEl.appendChild(o);
    });

    function showNotice(msg, isError) {
        noticeEl.textContent = msg;
        noticeEl.className = 'loc-notice show' + (isError ? ' error' : '');
    }

    function hideNotice() { noticeEl.className = 'loc-notice'; }

    function serverNow() { return Date.now() + serverOffset; }

    function haversine(a, b) {
        var R = 6371000;
        var rad = function (d) { return d * Math.PI / 180; };
        var dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
        var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
    }

    // Rounded on purpose, so an agent's exact spot is never shown
    function formatDistance(m) {
        if (m < 1000) return 'About ' + Math.max(100, Math.round(m / 100) * 100) + ' m';
        return 'About ' + (m / 1000).toFixed(1) + ' km';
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
        b.appendChild(document.createTextNode(' Unlock contact \u00B7 5 credits'));
        return b;
    }

    function updateOriginText() {
        if (!origin) {
            originEl.textContent = 'Allow location, or pick an area, to sort agents by distance.';
        } else {
            originEl.textContent = 'Sorted by distance from ' + origin.label + '.';
        }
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
        var now = serverNow();
        var items = [];

        Object.keys(agents).forEach(function (uid) {
            var a = agents[uid];
            if (!a || typeof a.lat !== 'number' || typeof a.lng !== 'number' || typeof a.updatedAt !== 'number') return;
            if (now - a.updatedAt > FRESH_MINUTES * 60000) return;
            if (profiles[uid] === undefined) { loadProfile(uid); return; }
            items.push({
                uid: uid, a: a, p: profiles[uid],
                dist: origin ? haversine(origin, a) : null
            });
        });

        items.sort(function (x, y) {
            if (x.dist !== null && y.dist !== null) return x.dist - y.dist;
            return y.a.updatedAt - x.a.updatedAt;
        });

        listEl.textContent = '';
        if (!items.length) {
            countEl.textContent = '';
            var box = document.createElement('div');
            box.className = 'state-box';
            var ic = document.createElement('i');
            ic.className = 'fa-solid fa-location-crosshairs';
            box.appendChild(ic);
            box.appendChild(document.createTextNode('No agents are online right now. Check back soon.'));
            listEl.appendChild(box);
            return;
        }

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

            card.appendChild(top);
            card.appendChild(lockedButton());
            listEl.appendChild(card);
        });
    }

    function locateStudent() {
        if (!navigator.geolocation) {
            showNotice('This browser does not support location. Pick your area instead.', false);
            return;
        }
        showNotice('Finding your location...', false);
        navigator.geolocation.getCurrentPosition(function (pos) {
            me = { lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'your location' };
            origin = me;
            areaEl.value = '';
            hideNotice();
            updateOriginText();
            render();
        }, function (err) {
            if (err.code === 1) {
                showNotice('Location is blocked. Allow it in Chrome (lock icon next to the address), or pick your area below.', false);
            } else {
                showNotice('Could not find your location. Turn on GPS, or pick your area instead.', false);
            }
        }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
    }

    findBtn.addEventListener('click', locateStudent);

    areaEl.addEventListener('change', function () {
        var name = areaEl.value;
        if (name && AREAS[name]) {
            origin = { lat: AREAS[name].lat, lng: AREAS[name].lng, label: name };
            hideNotice();
        } else {
            origin = me;
        }
        updateOriginText();
        render();
    });

    function start(user) {
        if (!user) { window.location.href = 'login.html'; return; }
        updateOriginText();
        firebase.database().ref('.info/serverTimeOffset').once('value').then(function (s) {
            serverOffset = s.val() || 0;
        }).catch(function () {}).then(function () {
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
        });
    }

    var started = false;
    firebase.auth().onAuthStateChanged(function (user) {
        if (started) return;
        started = true;
        start(user);
    });
})();
