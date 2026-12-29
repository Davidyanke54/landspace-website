// lsEye: show or hide password
(function () {
  var open = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var shut = open.replace('</svg>', '<path d="M3 3l18 18"/></svg>');
  function addEyes() {
    document.querySelectorAll('input[type="password"]').forEach(function (input) {
      var wrap = document.createElement('div');
      wrap.style.position = 'relative';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      input.style.width = '100%';
      input.style.boxSizing = 'border-box';
      input.style.paddingRight = '48px';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.innerHTML = open;
      btn.setAttribute('aria-label', 'Show password');
      var look = { position: 'absolute', top: '0', bottom: '0', right: '6px', width: '40px', border: '0', background: 'transparent', color: '#64748b', padding: '0', margin: '0', cursor: 'pointer' };
      for (var key in look) btn.style[key] = look[key];
      btn.addEventListener('click', function () {
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.innerHTML = show ? shut : open;
        btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      });
      wrap.appendChild(btn);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addEyes);
  else setTimeout(addEyes, 0);
})();

// Password rules shown under the password box
var lsSymbol = /[\^$*.\[\]{}()?"!@#%&\/\\,><':;|_~]/;
document.querySelectorAll('input[placeholder^="At least 6"]').forEach(function (input) {
  var box = document.createElement('div');
  box.style.fontSize = '14px';
  box.style.marginTop = '6px';
  var rules = [
    ['At least 6 characters', /.{6,}/],
    ['An uppercase letter (A-Z)', /[A-Z]/],
    ['A lowercase letter (a-z)', /[a-z]/],
    ['A symbol like @ or *', lsSymbol]
  ];
  function draw() {
    box.textContent = '';
    rules.forEach(function (rule) {
      var ok = rule[1].test(input.value);
      var line = document.createElement('div');
      line.textContent = (ok ? '✓ ' : '• ') + rule[0];
      line.style.color = ok ? '#15803d' : '#64748b';
      box.appendChild(line);
    });
  }
  input.insertAdjacentElement('afterend', box);
  input.addEventListener('input', draw);
  draw();
});

// ============================================
// SIGNUP PAGE — role toggle + Firebase Auth signup
// After successful signup, users are sent to the LOGIN page
// to sign in fresh with their new credentials.
//
// Agent signup is a single step (no OTP) until a real SMS
// provider (e.g. Termii) is connected.
//
// Day 4 change:
// New accounts also get a PUBLIC profile record
// (publicProfiles/{uid}) holding only the name and role,
// so other users can see who an agent is without being
// able to read private data (email, phone, NIN).
// ============================================

const tabStudent = document.getElementById('tabStudent');
const tabLandlord = document.getElementById('tabLandlord');
const studentFields = document.getElementById('studentFields');
const landlordFields = document.getElementById('landlordFields');

tabStudent.addEventListener('click', () => {
    tabStudent.classList.add('active');
    tabLandlord.classList.remove('active');
    studentFields.classList.add('active');
    landlordFields.classList.remove('active');
});

tabLandlord.addEventListener('click', () => {
    tabLandlord.classList.add('active');
    tabStudent.classList.remove('active');
    landlordFields.classList.add('active');
    studentFields.classList.remove('active');
});

function showError(boxId, message) {
    const box = document.getElementById(boxId);
    if (!box) return;
    box.textContent = message;
    box.classList.add('show');
}

function hideError(boxId) {
    const box = document.getElementById(boxId);
    if (!box) return;
    box.classList.remove('show');
}

// Translates Firebase error codes into plain-English messages.
function getFriendlyAuthError(error) {
    switch (error.code) {
        case 'auth/email-already-in-use':
            return 'This email is already registered. Try logging in instead.';
        case 'auth/invalid-email':
            return 'Please enter a valid email address.';
        case 'auth/weak-password':
            return 'Password is too weak. Use at least 6 characters.';
        case 'auth/network-request-failed':
            return 'Network error. Check your connection and try again.';
        default:
            return 'Something went wrong. Please try again.';
    }
}

// Accepts 08031234567, +2348031234567 or 2348031234567 (spaces/dashes ignored).
// Returns the cleaned number, or null if it doesn't look right.
function cleanNigerianPhone(raw) {
    const cleaned = raw.replace(/[\s\-()]/g, '');
    if (/^(\+?234|0)\d{10}$/.test(cleaned)) return cleaned;
    return null;
}

// One shared function for both student and agent signup.
async function createAccount(options) {
    const { fullName, email, phone, password, confirmPassword, role, errorBoxId, button } = options;

    hideError(errorBoxId);

    if (!fullName) {
        showError(errorBoxId, 'Please enter your full name.');
        return;
    }
    const cleanPhone = cleanNigerianPhone(phone);
    if (!cleanPhone) {
        showError(errorBoxId, 'Please enter a valid Nigerian phone number.');
        return;
    }
    if (password !== confirmPassword) {
        showError(errorBoxId, 'Passwords do not match.');
        return;
    }
    const lsError = LS.checkPassword(password) || (lsSymbol.test(password) ? '' : 'Add a symbol like @ or * to your password.') || (LS.checkEmail(email) ? '' : 'Please enter a proper email address.');
    if (lsError) {
        showError(errorBoxId, lsError);
        return;
    }

    const originalText = button ? button.textContent : '';
    if (button) {
        button.disabled = true;
        button.textContent = 'Creating account...';
    }

    try {
        const userCredential = await firebase.auth().createUserWithEmailAndPassword(email, password);
        try { await userCredential.user.sendEmailVerification(); } catch (e) { console.warn(e); }
        const user = userCredential.user;

        try {
            // Save the private record and the public record together.
            const updates = {};
            updates['users/' + user.uid] = {
                fullName: fullName,
                email: email,
                phone: '+234' + cleanPhone.slice(-10),
                role: role,
                createdAt: Date.now(), termsAcceptedAt: Date.now()
            };
            updates['publicProfiles/' + user.uid] = {
                fullName: fullName,
                role: role
            };
            await db.ref().update(updates);
        } catch (profileError) {
            // Profile couldn't be saved: remove the half-created account
            // so the person can try again with the same email.
            console.error('Profile save failed, rolling back account:', profileError);
            await user.delete().catch(() => {});
            throw profileError;
        }

        // Sign out so they log in fresh with their new credentials.
        await firebase.auth().signOut();

        { alert('Account created. Open the link we sent to your email (check spam), then log in.'); firebase.auth().signOut().then(function () { window.location.href = 'login.html'; }); }
    } catch (error) {
        console.error('Signup error:', error);
        showError(errorBoxId, getFriendlyAuthError(error));
        if (button) {
            button.disabled = false;
            button.textContent = originalText;
        }
    }
}

// ---------- STUDENT SIGNUP ----------
const studentSignupForm = document.getElementById('studentSignupForm');

studentSignupForm.addEventListener('submit', function (e) {
    e.preventDefault();

    createAccount({
        fullName: document.getElementById('studentFullName').value.trim(),
        email: document.getElementById('studentEmail').value.trim(),
        phone: document.getElementById('studentPhone').value.trim(),
        password: document.getElementById('studentPassword').value,
        confirmPassword: document.getElementById('studentConfirmPassword').value,
        role: 'student',
        errorBoxId: 'studentError',
        button: studentSignupForm.querySelector('button[type="submit"]')
    });
});

// ---------- AGENT SIGNUP (single step, no OTP) ----------
const landlordSignupForm = document.getElementById('landlordSignupForm');

landlordSignupForm.addEventListener('submit', function (e) {
    e.preventDefault();

    createAccount({
        fullName: document.getElementById('landlordFullName').value.trim(),
        email: document.getElementById('landlordEmail').value.trim(),
        phone: document.getElementById('landlordPhone').value.trim(),
        password: document.getElementById('landlordPassword').value,
        confirmPassword: document.getElementById('landlordConfirmPassword').value,
        role: 'agent',
        errorBoxId: 'landlordError1',
        button: landlordSignupForm.querySelector('button[type="submit"]')
    });
});