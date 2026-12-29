// lsResetLimit: 1 per minute, 3 sends, then 3 hours of silence
(function () {
  var auth = firebase.auth();
  var send = auth.sendPasswordResetEmail.bind(auth);
  var memory = { count: 0, last: 0 };
  function load() {
    try { return JSON.parse(localStorage.getItem('lsReset')) || memory; } catch (e) { return memory; }
  }
  auth.sendPasswordResetEmail = function (email, settings) {
    var data = load(), now = Date.now();
    if (now - data.last >= 3 * 60 * 60 * 1000) data = { count: 0, last: 0 };
    if (data.count >= 3 || now - data.last < 60 * 1000) return Promise.resolve();
    memory = { count: data.count + 1, last: now };
    try { localStorage.setItem('lsReset', JSON.stringify(memory)); } catch (e) {}
    return send(email, settings);
  };
})();

// ============================================
// FORGOT PASSWORD — sends a real Firebase password reset email
// Works for both students and landlords, since both use
// Firebase Authentication with the same email/password system.
// ============================================

const resetPasswordForm = document.getElementById("resetPasswordForm");
const resetBtn = document.getElementById("resetBtn");

function showResetError(message) {
    const box = document.getElementById("resetError");
    if (!box) return;
    box.textContent = message;
    box.classList.add("show");
}

function hideResetError() {
    const box = document.getElementById("resetError");
    if (!box) return;
    box.classList.remove("show");
}

function showResetSuccess(message) {
    const box = document.getElementById("resetSuccess");
    if (!box) return;
    box.textContent = message;
    box.classList.add("show");
}

if (resetPasswordForm) {
    resetPasswordForm.addEventListener("submit", function (e) {
        e.preventDefault();
        hideResetError();

        const email = document.getElementById("resetEmail").value.trim();

        if (!email) {
            showResetError("Please enter your email address.");
            return;
        }

        resetBtn.disabled = true;
        resetBtn.textContent = "Sending...";

        firebase.auth().sendPasswordResetEmail(email)
            .then(() => {
                showResetSuccess("Reset link sent! Please check your inbox — and don't forget to check your Spam/Junk folder if you don't see it within a minute.");
                resetPasswordForm.reset();
            })
            .catch((error) => {
                showResetError(error.message);
            })
            .finally(() => {
                resetBtn.disabled = false;
                resetBtn.textContent = "Send Reset Link";
            });
    });
}