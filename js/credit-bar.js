(function () {
    var balEl = document.getElementById('creditBalance');
    var btn = document.getElementById('buyCreditsBtn');
    if (!balEl || !btn) return;

    btn.addEventListener('click', function () {
        alert('Buying credits is coming soon.');
    });

    if (typeof firebase === 'undefined') { balEl.textContent = '0'; return; }

    firebase.auth().onAuthStateChanged(function (u) {
        if (!u) { balEl.textContent = '0'; return; }
        firebase.database().ref('users/' + u.uid + '/credits').on('value', function (snap) {
            var v = snap.val();
            balEl.textContent = (typeof v === 'number') ? v : 0;
        }, function () {
            balEl.textContent = '0';
        });
    });
})();
