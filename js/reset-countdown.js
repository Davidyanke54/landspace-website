(function () {
  var KEY = 'lsResetWaitUntil';
  var until = 0, timer = null;
  var btn = document.querySelector('form button, button');
  var input = document.querySelector('input[type="email"], input');
  if (!btn || !input) return;
  var label = btn.textContent;
  var note = document.createElement('p');
  note.style.textAlign = 'center';
  btn.insertAdjacentElement('afterend', note);
  try { until = Number(localStorage.getItem(KEY)) || 0; } catch (e) {}

  function tick() {
    var s = Math.ceil((until - Date.now()) / 1000);
    if (s > 0) {
      btn.disabled = true;
      btn.textContent = 'Resend in ' + s + 's';
      note.textContent = 'If an account exists for that email, a reset link is on its way. Check spam too.';
    } else {
      clearInterval(timer);
      timer = null;
      btn.disabled = false;
      btn.textContent = label;
      note.textContent = 'Didn’t get it? You can send it again.';
    }
  }
  function run() {
    if (!timer) { timer = setInterval(tick, 500); tick(); }
  }
  function start() {
    if (!input.value.trim() || !input.checkValidity()) return;
    until = Date.now() + 60000;
    try { localStorage.setItem(KEY, String(until)); } catch (e) {}
    setTimeout(run, 0);
  }
  function guard(e) {
    var onButton = btn.contains(e.target);
    if (e.type === 'click' && !onButton) return;
    if (Date.now() < until) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (e.type === 'submit' || !(btn.form && btn.type === 'submit')) start();
  }
  window.addEventListener('submit', guard, true);
  window.addEventListener('click', guard, true);
  if (Date.now() < until) run();
})();
