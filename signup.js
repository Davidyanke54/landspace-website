// ============================================
// SIGNUP PAGE — role toggle + Firebase Auth signup
// After successful signup, users are sent to the LOGIN page
// to sign in fresh with their new credentials — not straight
// into the dashboard.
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

// Translates Firebase Auth error codes into plain-English messages.
// Falls back to a generic message for anything not explicitly handled,
// so users never see raw Firebase error text like "(auth/email-already-in-use)".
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

// ---------- STUDENT SIGNUP ----------
const studentSignupForm = document.getElementById('studentSignupForm');

studentSignupForm.addEventListener('submit', function (e) {
    e.preventDefault();
    hideError('studentError');

    const fullName = document.getElementById('studentFullName').value.trim();
    const email = document.getElementById('studentEmail').value.trim();
    const phone = document.getElementById('studentPhone').value.trim();
    const password = document.getElementById('studentPassword').value;
    const confirmPassword = document.getElementById('studentConfirmPassword').value;

    if (password !== confirmPassword) {
        showError('studentError', 'Passwords do not match.');
        return;
    }
    if (password.length < 6) {
        showError('studentError', 'Password must be at least 6 characters.');
        return;
    }

    firebase.auth().createUserWithEmailAndPassword(email, password)
        .then((userCredential) => {
            const uid = userCredential.user.uid;
            return db.ref('users/' + uid).set({
                fullName: fullName,
                email: email,
                phone: phone,
                role: 'student',
                createdAt: Date.now()
            });
        })
        .then(() => {
            // Sign the user out immediately after account creation,
            // so they must log in fresh with their new credentials.
            return firebase.auth().signOut();
        })
        .then(() => {
            alert('Account created successfully! Please log in to continue.');
            window.location.href = 'login.html';
        })
        .catch((error) => {
            showError('studentError', getFriendlyAuthError(error));
        });
});

// ---------- LANDLORD SIGNUP (2-step with OTP) ----------
const landlordSignupForm = document.getElementById('landlordSignupForm');
const landlordStep1 = document.getElementById('landlordStep1');
const landlordStep2 = document.getElementById('landlordStep2');
const otpForm = document.getElementById('otpForm');

let pendingLandlordData = null;
const PLACEHOLDER_OTP = '1234'; // TODO: replace with real SMS OTP once an SMS provider is connected

landlordSignupForm.addEventListener('submit', function (e) {
    e.preventDefault();
    hideError('landlordError1');

    const fullName = document.getElementById('landlordFullName').value.trim();
    const email = document.getElementById('landlordEmail').value.trim();
    const phone = document.getElementById('landlordPhone').value.trim();
    const password = document.getElementById('landlordPassword').value;
    const confirmPassword = document.getElementById('landlordConfirmPassword').value;

    if (password !== confirmPassword) {
        showError('landlordError1', 'Passwords do not match.');
        return;
    }
    if (password.length < 6) {
        showError('landlordError1', 'Password must be at least 6 characters.');
        return;
    }

    // Hold onto the details until OTP step passes — account isn't created yet
    pendingLandlordData = { fullName, email, phone, password };

    console.log(`(Placeholder) OTP for ${phone}: ${PLACEHOLDER_OTP}`);

    document.getElementById('phoneDisplay').textContent = phone;
    landlordStep1.classList.remove('active');
    landlordStep2.classList.add('active');
});

// OTP digit auto-advance
const otpDigits = document.querySelectorAll('.otp-digit');
otpDigits.forEach((input, index) => {
    input.addEventListener('input', () => {
        if (input.value.length === 1 && index < otpDigits.length - 1) {
            otpDigits[index + 1].focus();
        }
    });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && input.value === '' && index > 0) {
            otpDigits[index - 1].focus();
        }
    });
});

otpForm.addEventListener('submit', function (e) {
    e.preventDefault();
    hideError('landlordError2');

    const enteredCode = Array.from(otpDigits).map(i => i.value).join('');

    if (enteredCode.length < 4) {
        showError('landlordError2', 'Please enter the full 4-digit code.');
        return;
    }

    if (enteredCode !== PLACEHOLDER_OTP) {
        showError('landlordError2', 'Incorrect code. Please try again.');
        return;
    }

    if (!pendingLandlordData) {
        showError('landlordError2', 'Something went wrong. Please start over.');
        return;
    }

    const { fullName, email, phone, password } = pendingLandlordData;

    firebase.auth().createUserWithEmailAndPassword(email, password)
        .then((userCredential) => {
            const uid = userCredential.user.uid;
            return db.ref('users/' + uid).set({
                fullName: fullName,
                email: email,
                phone: phone,
                role: 'landlord',
                createdAt: Date.now()
            });
        })
        .then(() => {
            // Sign the user out immediately after account creation,
            // so they must log in fresh with their new credentials.
            return firebase.auth().signOut();
        })
        .then(() => {
            const successBox = document.getElementById('landlordSuccess2');
            successBox.textContent = 'Account created! Redirecting you to log in...';
            successBox.classList.add('show');

            setTimeout(() => {
                window.location.href = 'login.html';
            }, 1500);
        })
        .catch((error) => {
            showError('landlordError2', getFriendlyAuthError(error));
        });
});

const resendLink = document.getElementById('resendLink');
resendLink.addEventListener('click', () => {
    console.log(`(Placeholder) Resending OTP: ${PLACEHOLDER_OTP}`);
    alert('A new code has been sent. (Placeholder — check console for test code)');
});