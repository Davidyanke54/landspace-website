(function () {
  if (/signup/.test(location.pathname)) {
    document.querySelectorAll('form').forEach(function (form) {
      var btn = form.querySelector('[type="submit"], button:not([type])');
      if (!btn || !form.querySelector('input[type="password"]')) return;
      var label = document.createElement('label');
      label.style.display = 'block';
      label.style.margin = '12px 0';
      label.innerHTML = '<input type="checkbox" required> I agree to the <a href="/terms.html" target="_blank">Terms</a> and <a href="/privacy.html" target="_blank">Privacy Policy</a>';
      btn.parentNode.insertBefore(label, btn);
    });
  }
  var saved = null;
  try { saved = localStorage.getItem('lsConsent'); } catch (e) {}
  if (saved || /terms|privacy/.test(location.pathname)) return;
  var box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:16px;right:16px;top:32%;max-width:420px;margin:auto;background:#fff;color:#1e293b;padding:18px;border-radius:12px;box-shadow:0 8px 40px rgba(0,0,0,.35);z-index:99999';
  box.innerHTML = '<p><b>Cookies on LandSpace</b></p><p>We use only what is needed to log you in, keep you safe and take payments. <a href="/privacy.html">Read more</a></p>';
  ['Accept', 'Necessary only'].forEach(function (text) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.style.cssText = 'padding:10px 16px;margin-right:8px;border:1px solid #2563eb;border-radius:8px;background:#fff;color:#2563eb';
    b.onclick = function () {
      try { localStorage.setItem('lsConsent', text); } catch (e) {}
      box.remove();
    };
    box.appendChild(b);
  });
  document.body.appendChild(box);
})();
