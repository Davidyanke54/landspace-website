async function lsSignIn(email, password) {
  const cred = await firebase.auth().signInWithEmailAndPassword(email, password);
  if (!cred.user.emailVerified) {
    try { await cred.user.sendEmailVerification(); } catch (e) { console.warn(e); }
    await firebase.auth().signOut();
    const msg = 'Please verify your email first. Check your inbox and spam, tap the link, then log in again.';
    alert(msg);
    throw new Error(msg);
  }
  return cred;
}

// ============================================
// LOGIN PAGE — role toggle + Firebase Auth login
// Shows clean, human-friendly error messages instead
// of raw Firebase error text.
// ============================================

document.addEventListener("DOMContentLoaded", () => {

    const tabStudent = document.getElementById("tabStudent");
    const tabLandlord = document.getElementById("tabLandlord");
    const studentFields = document.getElementById("studentFields");
    const landlordFields = document.getElementById("landlordFields");

    const studentForm = document.getElementById("studentLoginForm");
    const landlordForm = document.getElementById("landlordLoginForm");

    function showError(boxId, message) {
        const box = document.getElementById(boxId);
        if (!box) return;
        box.textContent = message;
        box.classList.add("show");
    }

    function hideError(boxId) {
        const box = document.getElementById(boxId);
        if (!box) return;
        box.classList.remove("show");
    }

    // ---------- TRANSLATE FIREBASE ERROR CODES TO FRIENDLY MESSAGES ----------
    function getFriendlyErrorMessage(error) {
        const code = error.code || "";

        switch (code) {
            case "auth/invalid-credential":
            case "auth/wrong-password":
            case "auth/user-not-found":
                return "Incorrect email or password. Please try again.";
            case "auth/invalid-email":
                return "Please enter a valid email address.";
            case "auth/too-many-requests":
                return "Too many attempts. Please wait a moment and try again.";
            case "auth/network-request-failed":
                return "Network error. Please check your internet connection.";
            case "auth/user-disabled":
                return "This account has been disabled. Please contact support.";
            default:
                return "Something went wrong. Please try again.";
        }
    }

    // ---------- TAB SWITCHING ----------
    if (tabStudent && tabLandlord) {
        tabStudent.addEventListener("click", () => {
            tabStudent.classList.add("active");
            tabLandlord.classList.remove("active");
            studentFields.classList.add("active");
            landlordFields.classList.remove("active");
        });

        tabLandlord.addEventListener("click", () => {
            tabLandlord.classList.add("active");
            tabStudent.classList.remove("active");
            landlordFields.classList.add("active");
            studentFields.classList.remove("active");
        });
    }

    // ---------- STUDENT LOGIN ----------
    if (studentForm) {
        studentForm.addEventListener("submit", (e) => {
            e.preventDefault();
            hideError("studentError");

            const email = document.getElementById("studentEmail").value.trim();
            const password = document.getElementById("studentPassword").value;

            if (!email || !password) {
                showError("studentError", "Please fill in all fields.");
                return;
            }

            lsSignIn(email, password)
                .then(() => {
                    window.location.href = "studentdashboard.html";
                })
                .catch((error) => {
                    showError("studentError", getFriendlyErrorMessage(error));
                });
        });
    }

    // ---------- LANDLORD LOGIN ----------
    if (landlordForm) {
        landlordForm.addEventListener("submit", (e) => {
            e.preventDefault();
            hideError("landlordError");

            const email = document.getElementById("landlordEmail").value.trim();
            const password = document.getElementById("landlordPassword").value;

            if (!email || !password) {
                showError("landlordError", "Please fill in all fields.");
                return;
            }

            lsSignIn(email, password)
                .then(() => {
                    window.location.href = "agentdashboard.html";
                })
                .catch((error) => {
                    showError("landlordError", getFriendlyErrorMessage(error));
                });
        });
    }

});