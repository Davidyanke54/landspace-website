// ============================================
// LANDLORD DASHBOARD — profile (pic + bio), verified badge,
// identity verification (NIN number, name-locked), and
// this landlord's own listings.
// ============================================

// ---------- CLOUDINARY CONFIG (reused from post-listing) ----------
const CLOUDINARY_CLOUD_NAME = "n1p8w6ol";
const CLOUDINARY_UPLOAD_PRESET = "landspace_uploads";

const landlordListingsGrid = document.getElementById("landlordListingsGrid");
const landlordNameDisplay = document.getElementById("landlordNameDisplay");
const logoutBtn = document.getElementById("logoutBtn");

const profilePicWrap = document.getElementById("profilePicWrap");
const profileNameText = document.getElementById("profileNameText");
const profileBioText = document.getElementById("profileBioText");
const verifiedBadgeArea = document.getElementById("verifiedBadgeArea");
const editProfileBtn = document.getElementById("editProfileBtn");

const profileModal = document.getElementById("profileModal");
const profilePicInput = document.getElementById("profilePicInput");
const profileBioInput = document.getElementById("profileBioInput");
const saveProfileBtn = document.getElementById("saveProfileBtn");
const cancelProfileBtn = document.getElementById("cancelProfileBtn");
const profileStatus = document.getElementById("profileStatus");

const verificationStatusBadge = document.getElementById("verificationStatusBadge");
const verificationNameLocked = document.getElementById("verificationNameLocked");
const verificationNinInput = document.getElementById("verificationNinInput");
const verificationDocInput = document.getElementById("verificationDocInput");
const verificationStatus = document.getElementById("verificationStatus");
const submitVerificationBtn = document.getElementById("submitVerificationBtn");

let currentUserId = null;
let currentUserFullName = null;
let pendingProfilePicUrl = null; // set if a new picture is uploaded during editing
let pendingVerificationDocUrl = null; // set once ID document is uploaded

// ---------- AUTH CHECK ----------
firebase.auth().onAuthStateChanged((user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }

    currentUserId = user.uid;
    loadProfile(user.uid);
    loadLandlordListings(user.uid);
});

// ---------- LOAD PROFILE ----------
function loadProfile(uid) {
    db.ref("users/" + uid).once("value").then((snapshot) => {
        const profile = snapshot.val();
        if (!profile) return;

        if (profile.fullName) {
            landlordNameDisplay.textContent = ", " + profile.fullName.split(" ")[0];
            profileNameText.textContent = profile.fullName;
            currentUserFullName = profile.fullName;
            if (verificationNameLocked) {
                verificationNameLocked.value = profile.fullName;
            }
        }

        if (profile.bio) {
            profileBioText.textContent = profile.bio;
        }

        if (profile.profilePicUrl) {
            profilePicWrap.innerHTML = `<img src="${lsEsc(profile.profilePicUrl)}" alt="Profile picture">`;
        }

        if (profile.ninNumber && verificationNinInput) {
            verificationNinInput.value = profile.ninNumber;
        }

        // Verified badge is set manually by admin in Firebase console (users/{uid}/verified = true)
        if (profile.verified === true) {
            verifiedBadgeArea.innerHTML = `<span title="Verified" aria-label="Verified" style="display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:#16a34a;color:#fff;font-size:13px;font-weight:700;">✓</span>`;
        } else {
            verifiedBadgeArea.innerHTML = `<span class="unverified-badge"><i class="fa-solid fa-clock"></i> Not Verified</span>`;
        }

        renderVerificationStatus(profile);
    });
}

// ---------- RENDER VERIFICATION STATUS BADGE ----------
function renderVerificationStatus(profile) {
    if (!verificationStatusBadge) return;

    if (profile.verified === true) {
        verificationStatusBadge.innerHTML = `<span title="Verified" aria-label="Verified" style="display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:#16a34a;color:#fff;font-size:13px;font-weight:700;">✓</span>`;
        submitVerificationBtn.textContent = "Verified";
        submitVerificationBtn.disabled = true;
    } else if (profile.verificationStatus === "pending") {
        verificationStatusBadge.innerHTML = `<span class="unverified-badge" style="background-color:#fef9c3; color:#854d0e;"><i class="fa-solid fa-hourglass-half"></i> Pending Review</span>`;
        submitVerificationBtn.textContent = "Resubmit for Review";
        submitVerificationBtn.disabled = false;
    } else {
        verificationStatusBadge.innerHTML = `<span class="unverified-badge"><i class="fa-solid fa-clock"></i> Not Verified</span>`;
        submitVerificationBtn.textContent = "Submit for Review";
        submitVerificationBtn.disabled = false;
    }
}

// ---------- OPEN / CLOSE EDIT MODAL ----------
if (editProfileBtn) {
    editProfileBtn.addEventListener("click", () => {
        db.ref("users/" + currentUserId).once("value").then((snapshot) => {
            const profile = snapshot.val();
            profileBioInput.value = (profile && profile.bio) ? profile.bio : "";
            pendingProfilePicUrl = (profile && profile.profilePicUrl) ? profile.profilePicUrl : null;
            profileStatus.textContent = "";
            profileModal.classList.add("active");
        });
    });
}

if (cancelProfileBtn) {
    cancelProfileBtn.addEventListener("click", () => {
        profileModal.classList.remove("active");
    });
}

// ---------- HANDLE PROFILE PIC UPLOAD ----------
if (profilePicInput) {
    profilePicInput.addEventListener("change", function () {
        const file = profilePicInput.files[0];
        if (!file) return;

        profileStatus.textContent = "Uploading picture...";
        profileStatus.style.color = "#2563eb";

        const formData = new FormData();
        formData.append("file", file);
        formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

        fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`, {
            method: "POST",
            body: formData
        })
            .then((response) => response.json())
            .then((data) => {
                if (data.secure_url) {
                    pendingProfilePicUrl = data.secure_url;
                    profileStatus.textContent = "Picture uploaded! Click Save to confirm.";
                    profileStatus.style.color = "#166534";
                } else {
                    profileStatus.textContent = "Upload failed. Please try again.";
                    profileStatus.style.color = "#dc2626";
                }
            })
            .catch(() => {
                profileStatus.textContent = "Upload failed. Please check your connection.";
                profileStatus.style.color = "#dc2626";
            });
    });
}

// ---------- SAVE PROFILE ----------
if (saveProfileBtn) {
    saveProfileBtn.addEventListener("click", () => {
        const bio = profileBioInput.value.trim();

        const updates = { bio: bio };
        if (pendingProfilePicUrl) {
            updates.profilePicUrl = pendingProfilePicUrl;
        }

        db.ref("users/" + currentUserId).update(updates)
            .then(() => {
                profileModal.classList.remove("active");
                loadProfile(currentUserId);
            })
            .catch((error) => {
                profileStatus.textContent = "Could not save. Please try again.";
                profileStatus.style.color = "#dc2626";
                console.error(error);
            });
    });
}

// ---------- HANDLE VERIFICATION DOCUMENT UPLOAD (optional photo) ----------
if (verificationDocInput) {
    verificationDocInput.addEventListener("change", function () {
        const file = verificationDocInput.files[0];
        if (!file) return;

        verificationStatus.textContent = "Uploading document...";
        verificationStatus.style.color = "#2563eb";

        const formData = new FormData();
        formData.append("file", file);
        formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

        fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`, {
            method: "POST",
            body: formData
        })
            .then((response) => response.json())
            .then((data) => {
                if (data.secure_url) {
                    pendingVerificationDocUrl = data.secure_url;
                    verificationStatus.textContent = "Document uploaded! Click 'Submit for Review' to confirm.";
                    verificationStatus.style.color = "#166534";
                } else {
                    verificationStatus.textContent = "Upload failed. Please try again.";
                    verificationStatus.style.color = "#dc2626";
                }
            })
            .catch(() => {
                verificationStatus.textContent = "Upload failed. Please check your connection.";
                verificationStatus.style.color = "#dc2626";
            });
    });
}

// ---------- SUBMIT VERIFICATION FOR REVIEW ----------
if (submitVerificationBtn) {
    submitVerificationBtn.addEventListener("click", () => {
        const ninNumber = verificationNinInput.value.trim();

        if (!ninNumber) {
            verificationStatus.textContent = "Please enter your NIN number.";
            verificationStatus.style.color = "#dc2626";
            return;
        }

        if (!/^\d{11}$/.test(ninNumber)) {
            verificationStatus.textContent = "NIN must be exactly 11 digits.";
            verificationStatus.style.color = "#dc2626";
            return;
        }

        const updates = {
            ninNumber: ninNumber,
            ninName: currentUserFullName, // locked — always matches account name, cannot be edited separately
            verificationStatus: "pending",
            verificationSubmittedAt: Date.now()
        };

        if (pendingVerificationDocUrl) {
            updates.verificationDocUrl = pendingVerificationDocUrl;
        }

        db.ref("users/" + currentUserId).update(updates)
            .then(() => {
                verificationStatus.textContent = "Submitted! Our team will verify your NIN and review your document soon.";
                verificationStatus.style.color = "#166534";
                loadProfile(currentUserId);
            })
            .catch((error) => {
                verificationStatus.textContent = "Something went wrong. Please try again.";
                verificationStatus.style.color = "#dc2626";
                console.error(error);
            });
    });
}

// ---------- LOAD ONLY THIS LANDLORD'S LISTINGS ----------
function loadLandlordListings(uid) {
    db.ref("listings")
        .orderByChild("landlordId")
        .equalTo(uid)
        .once("value")
        .then((snapshot) => {
            const listings = [];
            snapshot.forEach((child) => {
                listings.push({ id: child.key, ...child.val() });
            });
            renderLandlordListings(listings);
        })
        .catch((error) => {
            console.error("Error loading listings:", error);
            landlordListingsGrid.innerHTML = `<p style="color:#dc2626;">Something went wrong loading your listings.</p>`;
        });
}

// ---------- RENDER ----------
function renderLandlordListings(listings) {
    if (!landlordListingsGrid) return;

    landlordListingsGrid.innerHTML = "";

    if (listings.length === 0) {
        landlordListingsGrid.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-house-circle-exclamation"></i>
                <p>You haven't posted any listings yet. Click "Post New Listing" above to add your first one.</p>
            </div>
        `;
        return;
    }

    listings.forEach((listing) => {
        const card = document.createElement("div");
        card.className = "apartment-card";
        card.innerHTML = `
            <div class="card-img-holder">
                <img src="${lsEsc(listing.imageUrl)}" alt="${lsEsc(listing.title)}">
            </div>
            <div class="card-body">
                <div class="card-tag">${lsEsc(listing.area)}</div>
                <div class="card-title">${lsEsc(listing.title)}</div>
                <p class="card-text">${lsEsc(listing.description)}</p>
                <div class="card-footer">
                    <div class="price-tag">
                        <div class="amount">₦${Number(listing.price).toLocaleString()}</div>
                        <div class="label">per year</div>
                    </div>
                    <button class="btn-delete" data-id="${lsEsc(listing.id)}">
                        <i class="fa-solid fa-trash"></i> Delete
                    </button>
                </div>
            </div>
        `;
        landlordListingsGrid.appendChild(card);
    });

   document.querySelectorAll(".btn-delete").forEach((btn) => {
        btn.addEventListener("click", () => {
            const listingId = btn.getAttribute("data-id");
            if (confirm("Are you sure you want to delete this listing?")) {
                db.ref("listings/" + listingId).remove()
                    .then(() => {
                        return db.ref("listingSecrets/" + listingId).remove();
                    })
                    .then(() => {
                        loadLandlordListings(currentUserId);
                    })
                    .catch((error) => {
                        alert("Could not delete the listing. Please try again.");
                    });
            }
        });
    });
}

// ---------- LOGOUT ----------
if (logoutBtn) {
    logoutBtn.addEventListener("click", (e) => {
        e.preventDefault();
        firebase.auth().signOut().then(() => {
            window.location.href = "index.html";
        });
    });
}

function lsEsc(value) {
    return String(value == null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// Only agents may stay on this page
firebase.auth().onAuthStateChanged(function lsRoleGuard(u) {
  if (!u) return;
  firebase.database().ref('users/' + u.uid + '/role').once('value').then(function (snap) {
    var role = String(snap.val() || '').toLowerCase();
    if (role !== 'agent' && role !== 'landlord') {
      window.location.replace('studentdashboard.html');
    }
  });
});
