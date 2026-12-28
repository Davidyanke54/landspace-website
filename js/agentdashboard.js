// ============================================
// AGENT DASHBOARD LOGIC — LandSpace
// Requires firebase-config.js loaded first (gives us `db` and firebase.auth()).
//
// Day 3 fixes:
// 1. Listings only load AFTER the account is confirmed to be an agent.
// 2. A student who lands here is sent to the student dashboard.
// 3. Everything shown on the page is escaped (no HTML injection).
// 4. Listings listener is attached only once.
//
// Day 4 change:
// The agent's PUBLIC profile (publicProfiles/{uid}: name, username,
// bio, photo, role) is kept in sync. It is refreshed every time the
// dashboard loads and whenever the username, bio or photo changes.
// Students read this instead of the private users/ record.
//
// Day 9 (this version):
// 1. Each listing card shows a badge with its photo count and a video icon.
// 2. NEW: "Edit" button on every listing. The agent can change the
//    title, area, address, phone, description, price, photos (up to 6,
//    tap one to make it the cover) and the video (up to 4 minutes).
// 3. After an edit the listing goes back to "pending", so an admin must
//    approve it again (stops bait-and-switch edits on live listings).
// 4. Delete is still only a REQUEST that an admin must approve.
// ============================================

// ---- FILL THESE IN ----
const CLOUDINARY_CLOUD_NAME = "n1p8w6ol";
const CLOUDINARY_UPLOAD_PRESET = "landspace_uploads";
const LOGIN_PAGE = "login.html";
const STUDENT_DASHBOARD_PAGE = "studentdashboard.html";
// ------------------------

const MAX_PHOTOS = 6;
const MAX_IMAGE_MB = 10;
const MAX_VIDEO_MB = 100;
const MAX_VIDEO_SECONDS = 240; // 4 minutes

let currentUid = null;
let currentUserData = null;
let usernameCheckTimer = null;
let usernameIsValidAndAvailable = false; // gate for the Save button
let listingsLoaded = false;

// This agent's listings, by id (the edit window reads from here)
let myListings = {};

// ---------- SAFETY HELPERS ----------
function esc(value) {
    return String(value == null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function safeUrl(url) {
    try {
        const parsed = new URL(url);
        return (parsed.protocol === "https:" || parsed.protocol === "http:") ? parsed.href : "";
    } catch (e) {
        return "";
    }
}

// ---------- AUTH GATE ----------
firebase.auth().onAuthStateChanged((user) => {
    if (!user) {
        window.location.href = LOGIN_PAGE;
        return;
    }

    currentUid = user.uid;
    loadAgentProfile(currentUid);
});

// ---------- PUBLIC PROFILE SYNC ----------
// Copies only the safe, public fields into publicProfiles/{uid}.
// Email, phone, NIN and verification details are never copied.
function syncPublicProfile(uid, data) {
    return db.ref("publicProfiles/" + uid).set({
        fullName: data.fullName || null,
        username: data.username || null,
        bio: data.bio || null,
        photoUrl: data.profilePicUrl || null,
        role: "agent"
    }).catch((err) => {
        console.error("Failed to sync public profile:", err);
    });
}

// ---------- LOAD PROFILE ----------
function loadAgentProfile(uid) {
    db.ref("users/" + uid).once("value")
        .then((snap) => {
            const data = snap.val();

            if (!data) {
                console.error("No user record found for this account.");
                window.location.href = LOGIN_PAGE;
                return;
            }

            if (data.role === "student") {
                window.location.href = STUDENT_DASHBOARD_PAGE;
                return;
            }

            // "landlord" accepted for older accounts created before the rename.
            if (data.role !== "agent" && data.role !== "landlord") {
                window.location.href = LOGIN_PAGE;
                return;
            }

            currentUserData = data;
            renderProfile(data);
            renderVerification(data);
            ensureSocialFieldsExist(uid, data);
            syncPublicProfile(uid, data);

            // Only now (role confirmed) load this agent's listings, once.
            if (!listingsLoaded) {
                listingsLoaded = true;
                loadAgentListings(uid);
            }
        })
        .catch((err) => {
            console.error("Failed to load profile:", err);
        });
}

// Adds followerCount/followingCount/postCount to older accounts that were
// created before the social layer existed. Only writes fields that are
// actually missing — never overwrites existing counts.
function ensureSocialFieldsExist(uid, data) {
    const updates = {};
    if (typeof data.followerCount !== "number") updates.followerCount = 0;
    if (typeof data.followingCount !== "number") updates.followingCount = 0;
    if (typeof data.postCount !== "number") updates.postCount = 0;

    if (Object.keys(updates).length > 0) {
        db.ref("users/" + uid).update(updates).catch((err) => {
            console.error("Failed to initialize social fields:", err);
        });
        document.getElementById("statFollowers").textContent = updates.followerCount ?? data.followerCount ?? 0;
        document.getElementById("statFollowing").textContent = updates.followingCount ?? data.followingCount ?? 0;
        document.getElementById("statPosts").textContent = updates.postCount ?? data.postCount ?? 0;
    }
}

function renderProfile(data) {
    document.getElementById("agentNameDisplay").textContent = data.fullName ? ", " + data.fullName : "";
    document.getElementById("profileNameText").textContent = data.fullName || "Your Profile";
    document.getElementById("profileBioText").textContent = data.bio || "No bio added yet. Tell students a bit about yourself to build trust.";

    const picWrap = document.getElementById("profilePicWrap");
    const picUrl = safeUrl(data.profilePicUrl);
    if (picUrl) {
        picWrap.innerHTML = "";
        const img = document.createElement("img");
        img.src = picUrl;
        img.alt = data.fullName || "Profile";
        picWrap.appendChild(img);
    }

    const badgeArea = document.getElementById("verifiedBadgeArea");
    if (data.verified === true) {
        badgeArea.innerHTML = `<span class="verified-badge"><i class="fa-solid fa-circle-check"></i> Verified</span>`;
    } else {
        badgeArea.innerHTML = `<span class="unverified-badge">Not Verified</span>`;
    }

    // Username display
    const usernameText = document.getElementById("profileUsernameText");
    if (data.username) {
        usernameText.textContent = "@" + data.username;
        usernameText.classList.remove("unset");
    } else {
        usernameText.textContent = "Set your username";
        usernameText.classList.add("unset");
    }

    // Social stats
    document.getElementById("statFollowers").textContent = data.followerCount || 0;
    document.getElementById("statFollowing").textContent = data.followingCount || 0;
    document.getElementById("statPosts").textContent = data.postCount || 0;

    // Pre-fill edit modal fields
    document.getElementById("profileBioInput").value = data.bio || "";
    document.getElementById("profileUsernameInput").value = data.username || "";
    resetUsernameHint(data.username || "");
}

function renderVerification(data) {
    document.getElementById("verificationNameLocked").value = data.fullName || "";

    const status = (data.verification && data.verification.status) || "none";
    const badge = document.getElementById("verificationStatusBadge");
    const ninInput = document.getElementById("verificationNinInput");
    const submitBtn = document.getElementById("submitVerificationBtn");

    if (status === "approved") {
        badge.innerHTML = `<span class="verified-badge"><i class="fa-solid fa-circle-check"></i> Verified</span>`;
        ninInput.disabled = true;
        submitBtn.disabled = true;
        submitBtn.textContent = "Verified";
    } else if (status === "pending") {
        badge.innerHTML = `<span class="unverified-badge">Pending Review</span>`;
        ninInput.disabled = true;
        submitBtn.disabled = true;
        submitBtn.textContent = "Under Review";
    } else if (status === "rejected") {
        badge.innerHTML = `<span class="unverified-badge" style="color:#dc2626;">Rejected — Resubmit</span>`;
        submitBtn.disabled = false;
        submitBtn.textContent = "Resubmit for Review";
    } else {
        badge.innerHTML = `<span class="unverified-badge">Not Submitted</span>`;
        submitBtn.disabled = false;
        submitBtn.textContent = "Submit for Review";
    }

    if (data.verification && data.verification.nin && status !== "rejected") {
        ninInput.value = data.verification.nin;
    }
}

// ---------- SUBMIT VERIFICATION ----------
document.getElementById("submitVerificationBtn").addEventListener("click", async () => {
    const statusEl = document.getElementById("verificationStatus");
    const nin = document.getElementById("verificationNinInput").value.trim();
    const docFile = document.getElementById("verificationDocInput").files[0];

    if (!/^\d{11}$/.test(nin)) {
        statusEl.textContent = "Please enter a valid 11-digit NIN.";
        statusEl.style.color = "#dc2626";
        return;
    }

    statusEl.textContent = "Submitting...";
    statusEl.style.color = "#64748b";

    try {
        let docUrl = null;
        if (docFile) {
            docUrl = await uploadToCloudinary(docFile);
        }

        await db.ref("users/" + currentUid + "/verification").set({
            status: "pending",
            nin: nin,
            docUrl: docUrl || null,
            submittedAt: firebase.database.ServerValue.TIMESTAMP
        });

        statusEl.textContent = "Submitted! We'll review it shortly.";
        statusEl.style.color = "#166534";
        loadAgentProfile(currentUid);
    } catch (err) {
        console.error(err);
        statusEl.textContent = "Something went wrong. Try again.";
        statusEl.style.color = "#dc2626";
    }
});

// ---------- USERNAME PICKER ----------
// Rules: 3-20 chars, lowercase letters/numbers/underscores only.
// Stored lowercase everywhere so "Mazi" and "mazi" can't both be claimed.
function isValidUsernameFormat(username) {
    return /^[a-z0-9_]{3,20}$/.test(username);
}

function resetUsernameHint(currentSavedUsername) {
    const hint = document.getElementById("usernameHint");
    hint.textContent = "3-20 characters: letters, numbers, underscores only.";
    hint.className = "username-hint";
    usernameIsValidAndAvailable = !!currentSavedUsername; // if they don't touch it, saved one is still valid
}

document.getElementById("profileUsernameInput").addEventListener("input", (e) => {
    const raw = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "");
    e.target.value = raw;

    const hint = document.getElementById("usernameHint");
    usernameIsValidAndAvailable = false;

    clearTimeout(usernameCheckTimer);

    if (raw.length === 0) {
        hint.textContent = "3-20 characters: letters, numbers, underscores only.";
        hint.className = "username-hint";
        return;
    }

    if (!isValidUsernameFormat(raw)) {
        hint.textContent = "3-20 characters: letters, numbers, underscores only.";
        hint.className = "username-hint invalid";
        return;
    }

    // If it's unchanged from what's already saved, no need to check availability
    if (currentUserData && currentUserData.username === raw) {
        hint.textContent = "This is your current username.";
        hint.className = "username-hint available";
        usernameIsValidAndAvailable = true;
        return;
    }

    hint.textContent = "Checking availability...";
    hint.className = "username-hint checking";

    // Debounce so we're not hitting the database on every keystroke
    usernameCheckTimer = setTimeout(() => {
        checkUsernameAvailable(raw).then((isAvailable) => {
            // Make sure the input hasn't changed again while we were checking
            if (document.getElementById("profileUsernameInput").value !== raw) return;

            if (isAvailable) {
                hint.textContent = "Username available!";
                hint.className = "username-hint available";
                usernameIsValidAndAvailable = true;
            } else {
                hint.textContent = "That username is already taken.";
                hint.className = "username-hint taken";
                usernameIsValidAndAvailable = false;
            }
        }).catch((err) => {
            console.error("Username check failed:", err);
            hint.textContent = "Couldn't check availability. Try again.";
            hint.className = "username-hint invalid";
        });
    }, 500);
});

// Checks the usernames/ lookup node for a fast, single-read availability check.
function checkUsernameAvailable(username) {
    return db.ref("usernames/" + username).once("value")
        .then((snap) => !snap.exists());
}

// Claims a username: writes the lookup node, updates the user record
// and the public profile, and removes the old lookup entry if the user
// is changing their handle.
function claimUsername(uid, newUsername, oldUsername) {
    const updates = {};
    updates["usernames/" + newUsername] = uid;
    updates["users/" + uid + "/username"] = newUsername;
    updates["publicProfiles/" + uid + "/username"] = newUsername;

    if (oldUsername && oldUsername !== newUsername) {
        updates["usernames/" + oldUsername] = null; // frees up the old handle
    }

    return db.ref().update(updates);
}

// ---------- EDIT PROFILE MODAL ----------
const profileModal = document.getElementById("profileModal");

document.getElementById("editProfileBtn").addEventListener("click", () => {
    profileModal.classList.add("active");
});

document.getElementById("cancelProfileBtn").addEventListener("click", () => {
    profileModal.classList.remove("active");
    // Reset the field back to the saved value so a half-typed username doesn't linger
    document.getElementById("profileUsernameInput").value = (currentUserData && currentUserData.username) || "";
    resetUsernameHint((currentUserData && currentUserData.username) || "");
});

document.getElementById("saveProfileBtn").addEventListener("click", async () => {
    const statusEl = document.getElementById("profileStatus");
    const bio = document.getElementById("profileBioInput").value.trim();
    const picFile = document.getElementById("profilePicInput").files[0];
    const newUsername = document.getElementById("profileUsernameInput").value.trim();
    const oldUsername = currentUserData ? currentUserData.username : null;
    const usernameChanged = newUsername !== (oldUsername || "");

    // Block save if they typed something invalid or unavailable
    if (usernameChanged && newUsername.length > 0 && !usernameIsValidAndAvailable) {
        statusEl.textContent = "Please choose a valid, available username first.";
        statusEl.style.color = "#dc2626";
        return;
    }

    const saveBtn = document.getElementById("saveProfileBtn");
    saveBtn.disabled = true;
    statusEl.textContent = "Saving...";
    statusEl.style.color = "#64748b";

    try {
        // Handle username claim separately since it touches several nodes at once
        if (usernameChanged && newUsername.length > 0) {
            // Final safety check right before saving, in case someone else
            // grabbed it in the few seconds since the last check
            const stillAvailable = await checkUsernameAvailable(newUsername);
            if (!stillAvailable) {
                statusEl.textContent = "That username was just taken. Try another.";
                statusEl.style.color = "#dc2626";
                saveBtn.disabled = false;
                return;
            }
            await claimUsername(currentUid, newUsername, oldUsername);
        }

        // Bio (and photo, if a new one was chosen) go to both the
        // private record and the public profile.
        const updates = {};
        updates["users/" + currentUid + "/bio"] = bio;
        updates["publicProfiles/" + currentUid + "/bio"] = bio || null;

        if (picFile) {
            const picUrl = await uploadToCloudinary(picFile);
            updates["users/" + currentUid + "/profilePicUrl"] = picUrl;
            updates["publicProfiles/" + currentUid + "/photoUrl"] = picUrl;
        }

        await db.ref().update(updates);

        statusEl.textContent = "Saved!";
        statusEl.style.color = "#166534";
        loadAgentProfile(currentUid);

        setTimeout(() => {
            profileModal.classList.remove("active");
            statusEl.textContent = "";
            saveBtn.disabled = false;
        }, 800);
    } catch (err) {
        console.error(err);
        statusEl.textContent = "Failed to save. Try again.";
        statusEl.style.color = "#dc2626";
        saveBtn.disabled = false;
    }
});

// ---------- CLOUDINARY UPLOAD HELPERS ----------
// Photos only (profile picture, NIN document)
async function uploadToCloudinary(file) {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`, {
        method: "POST",
        body: formData
    });

    if (!res.ok) throw new Error("Cloudinary upload failed");

    const data = await res.json();
    return data.secure_url;
}

// Photos or videos (listing media). resourceType is "image" or "video".
async function uploadMediaToCloudinary(file, resourceType) {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/${resourceType}/upload`, {
        method: "POST",
        body: formData
    });

    if (!res.ok) throw new Error("Cloudinary upload failed");

    const data = await res.json();
    if (!data.secure_url) throw new Error("Cloudinary upload failed");
    return data.secure_url;
}

// ---------- LISTINGS ----------
// NOTE: listings still use "landlordId" as the field name in the database
// and in the security rules. Renaming it is a separate job.

// All photo links of a listing. Old listings only have the one cover photo.
function getListingPhotos(listing) {
    let photos = [];

    if (Array.isArray(listing.photos)) {
        photos = listing.photos.filter(Boolean);
    } else if (listing.photos && typeof listing.photos === "object") {
        photos = Object.values(listing.photos).filter(Boolean);
    }

    if (photos.length === 0) {
        const cover = listing.photoUrl || listing.imageUrl;
        if (cover) photos = [cover];
    }

    return photos;
}

function loadAgentListings(uid) {
    db.ref("listings").orderByChild("landlordId").equalTo(uid).on("value", (snap) => {
        const grid = document.getElementById("agentListingsGrid");
        grid.innerHTML = "";
        myListings = {};

        if (!snap.exists()) {
            grid.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-house-circle-xmark"></i>
                    <p>You haven't posted any listings yet.</p>
                </div>`;
            return;
        }

        const listings = snap.val();
        myListings = listings;

        Object.keys(listings).forEach((id) => {
            grid.appendChild(buildListingCard(id, listings[id]));
        });
    }, (err) => {
        console.error("Failed to load listings:", err);
    });
}

function buildListingCard(id, listing) {
    const card = document.createElement("div");
    card.className = "apartment-card";

    let statusText = "Pending Approval";
    if (listing.status === "approved") statusText = "Live";
    if (listing.status === "rejected") statusText = "Rejected";

    const pendingTag = listing.deleteRequested
        ? `<div class="card-tag" style="color:#dc2626;">Delete Requested — awaiting admin review</div>`
        : `<div class="card-tag">${statusText}</div>`;

    const photoCount = getListingPhotos(listing).length;
    const badgeParts = [];
    if (photoCount > 1) {
        badgeParts.push(`<span><i class="fa-solid fa-images"></i> ${photoCount}</span>`);
    }
    if (listing.videoUrl) {
        badgeParts.push(`<span><i class="fa-solid fa-video"></i> Video</span>`);
    }
    const badgeHtml = badgeParts.length > 0
        ? `<div class="media-badge">${badgeParts.join("")}</div>`
        : "";

    card.innerHTML = `
        <div class="card-img-holder">
            <img src="${esc(safeUrl(listing.photoUrl))}" alt="${esc(listing.title || "Listing")}">
            ${badgeHtml}
        </div>
        <div class="card-body">
            ${pendingTag}
            <div class="card-title">${esc(listing.title || "Untitled")}</div>
            <div class="card-text">${esc(listing.area)} — ${esc(listing.description)}</div>
            <div class="card-footer">
                <div class="price-tag">
                    <div class="amount">₦${listing.price ? Number(listing.price).toLocaleString() : "0"}</div>
                    <div class="label">per year</div>
                </div>
                <div class="card-actions">
                    <button class="btn-edit-listing" type="button" ${listing.deleteRequested ? "disabled" : ""}>Edit</button>
                    <button class="btn-delete" type="button" ${listing.deleteRequested ? "disabled" : ""}>
                        ${listing.deleteRequested ? "Requested" : "Delete"}
                    </button>
                </div>
            </div>
        </div>
    `;

    card.querySelector(".btn-edit-listing").addEventListener("click", () => {
        openEditModal(id);
    });

    card.querySelector(".btn-delete").addEventListener("click", () => {
        requestDeleteListing(id);
    });

    return card;
}

// Request delete: just raises a flag for admin to see. Nothing is actually
// removed here — an admin has to approve it from the admin panel.
function requestDeleteListing(listingId) {
    if (!confirm("Request deletion of this listing? An admin will review and confirm before it's removed.")) {
        return;
    }

    db.ref("listings/" + listingId).update({
        deleteRequested: true,
        deleteRequestedAt: firebase.database.ServerValue.TIMESTAMP
    }).catch((err) => {
        console.error("Failed to request deletion:", err);
        alert("Couldn't submit the delete request. Try again.");
    });
}

// ---------- EDIT LISTING ----------
const editListingModal = document.getElementById("editListingModal");
const editTitle = document.getElementById("editTitle");
const editArea = document.getElementById("editArea");
const editAddress = document.getElementById("editAddress");
const editPhone = document.getElementById("editPhone");
const editDescription = document.getElementById("editDescription");
const editPrice = document.getElementById("editPrice");

const editPhotoGrid = document.getElementById("editPhotoGrid");
const editPhotoInput = document.getElementById("editPhotoInput");
const editPhotoStatus = document.getElementById("editPhotoStatus");

const editVideoInput = document.getElementById("editVideoInput");
const editVideoStatus = document.getElementById("editVideoStatus");
const editVideoPreview = document.getElementById("editVideoPreview");
const editVideoBtnText = document.getElementById("editVideoBtnText");

const editListingStatus = document.getElementById("editListingStatus");
const saveListingBtn = document.getElementById("saveListingBtn");
const cancelListingBtn = document.getElementById("cancelListingBtn");

let editingListingId = null;

// Each photo: { id, url (null while uploading), status: "uploading" | "done" | "failed" }
let editPhotos = [];
let editPhotoCounter = 0;

// Video: { url, thumb } or null
let editVideo = null;
let editVideoUploading = false;

function setLine(el, message, color) {
    el.style.display = "block";
    el.textContent = message;
    el.style.color = color;
}

function editPhotosStillUploading() {
    return editPhotos.some((p) => p.status === "uploading");
}

function openEditModal(listingId) {
    const listing = myListings[listingId];
    if (!listing) return;

    editingListingId = listingId;

    editTitle.value = listing.title || "";
    editArea.value = listing.area || "Sabo";
    editDescription.value = listing.description || "";
    editPrice.value = listing.price || "";

    // Phone and address are private, so they live in listingSecrets.
    editAddress.value = "";
    editPhone.value = "";
    db.ref("listingSecrets/" + listingId).once("value")
        .then((snap) => {
            if (editingListingId !== listingId) return;
            const secrets = snap.val() || {};
            editAddress.value = secrets.address || "";
            editPhone.value = secrets.landlordPhone || "";
        })
        .catch((err) => {
            console.error("Could not load private details:", err);
            setLine(editListingStatus, "Could not load your phone and address. Please type them again.", "#dc2626");
        });

    editPhotos = getListingPhotos(listing).map((url) => {
        return { id: ++editPhotoCounter, url: url, status: "done" };
    });
    renderEditPhotos();

    if (listing.videoUrl) {
        editVideo = {
            url: listing.videoUrl,
            thumb: listing.videoThumb || listing.videoUrl.replace(/\.[^/.]+$/, ".jpg")
        };
    } else {
        editVideo = null;
    }
    editVideoUploading = false;
    renderEditVideo();

    editPhotoStatus.style.display = "none";
    editVideoStatus.style.display = "none";
    editListingStatus.textContent = "";
    saveListingBtn.disabled = false;
    saveListingBtn.textContent = "Save Changes";

    editListingModal.classList.add("active");
    const body = editListingModal.querySelector(".edit-modal-body");
    if (body) body.scrollTop = 0;
}

function closeEditModal() {
    editListingModal.classList.remove("active");
    editingListingId = null;

    // Stop the video preview so it doesn't keep playing
    const previewVideo = editVideoPreview.querySelector("video");
    if (previewVideo) previewVideo.pause();
}

cancelListingBtn.addEventListener("click", closeEditModal);

editListingModal.addEventListener("click", (event) => {
    if (event.target === editListingModal) closeEditModal();
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && editListingModal.classList.contains("active")) {
        closeEditModal();
    }
});

// ----- edit: photos -----
function renderEditPhotos() {
    editPhotoGrid.innerHTML = "";

    editPhotos.forEach((photo, index) => {
        const item = document.createElement("div");
        item.className = "photo-item";

        if (photo.status === "done") {
            const img = document.createElement("img");
            img.src = photo.url;
            img.alt = "Photo " + (index + 1);
            img.title = "Tap to make this the cover";
            img.addEventListener("click", () => {
                if (index === 0) return;
                const moved = editPhotos.splice(index, 1)[0];
                editPhotos.unshift(moved);
                renderEditPhotos();
            });
            item.appendChild(img);

            if (index === 0) {
                const tag = document.createElement("span");
                tag.className = "cover-tag";
                tag.textContent = "COVER";
                item.appendChild(tag);
            }
        } else {
            const msg = document.createElement("div");
            msg.className = "photo-loading" + (photo.status === "failed" ? " photo-failed" : "");
            msg.textContent = photo.status === "failed" ? "Failed" : "Uploading...";
            item.appendChild(msg);
        }

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "remove-btn";
        removeBtn.textContent = "×";
        removeBtn.addEventListener("click", () => {
            editPhotos = editPhotos.filter((p) => p.id !== photo.id);
            renderEditPhotos();
        });
        item.appendChild(removeBtn);

        editPhotoGrid.appendChild(item);
    });
}

editPhotoInput.addEventListener("change", function () {
    const files = Array.from(editPhotoInput.files);
    editPhotoInput.value = ""; // lets the same file be chosen again later
    if (files.length === 0) return;

    const slotsLeft = MAX_PHOTOS - editPhotos.length;
    if (slotsLeft <= 0) {
        setLine(editPhotoStatus, "You can only have " + MAX_PHOTOS + " photos. Remove one first.", "#dc2626");
        return;
    }

    let message = "";

    if (files.length > slotsLeft) {
        message = "Only " + slotsLeft + " more photo(s) allowed. Extra files were skipped.";
    }

    files.slice(0, slotsLeft).forEach((file) => {
        if (!file.type.startsWith("image")) {
            message = "Only photos can be added here. A non-photo file was skipped.";
            return;
        }

        if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
            message = "A photo was skipped because it is bigger than " + MAX_IMAGE_MB + "MB.";
            return;
        }

        const photo = { id: ++editPhotoCounter, url: null, status: "uploading" };
        editPhotos.push(photo);

        uploadMediaToCloudinary(file, "image")
            .then((url) => {
                photo.url = url;
                photo.status = "done";
            })
            .catch((err) => {
                console.error("Photo upload error:", err);
                photo.status = "failed";
                setLine(editPhotoStatus, "A photo failed to upload. Remove it and try again.", "#dc2626");
            })
            .then(() => {
                renderEditPhotos();
            });
    });

    if (message) {
        setLine(editPhotoStatus, message, "#dc2626");
    } else {
        editPhotoStatus.style.display = "none";
    }

    renderEditPhotos();
});

// ----- edit: video -----
// Reads the video length in the browser, before uploading anything.
// If the browser cannot read it, the check is skipped (resolves 0).
function getVideoDuration(file) {
    return new Promise((resolve) => {
        const tempUrl = URL.createObjectURL(file);
        const probe = document.createElement("video");
        probe.preload = "metadata";

        probe.onloadedmetadata = () => {
            URL.revokeObjectURL(tempUrl);
            resolve(probe.duration || 0);
        };
        probe.onerror = () => {
            URL.revokeObjectURL(tempUrl);
            resolve(0);
        };

        probe.src = tempUrl;
    });
}

function renderEditVideo() {
    editVideoPreview.innerHTML = "";

    if (!editVideo) {
        editVideoPreview.style.display = "none";
        editVideoBtnText.textContent = "Add video";
        return;
    }

    const videoEl = document.createElement("video");
    videoEl.src = editVideo.url;
    videoEl.controls = true;
    videoEl.setAttribute("playsinline", "");
    videoEl.preload = "metadata";
    editVideoPreview.appendChild(videoEl);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "remove-btn";
    removeBtn.textContent = "×";
    removeBtn.addEventListener("click", () => {
        editVideo = null;
        editVideoStatus.style.display = "none";
        renderEditVideo();
    });
    editVideoPreview.appendChild(removeBtn);

    editVideoPreview.style.display = "block";
    editVideoBtnText.textContent = "Replace video";
}

editVideoInput.addEventListener("change", function () {
    const file = editVideoInput.files[0];
    editVideoInput.value = "";
    if (!file) return;

    if (!file.type.startsWith("video")) {
        setLine(editVideoStatus, "Please choose a video file.", "#dc2626");
        return;
    }

    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
        setLine(editVideoStatus, "Video is too big. Maximum is " + MAX_VIDEO_MB + "MB.", "#dc2626");
        return;
    }

    editVideoUploading = true;
    setLine(editVideoStatus, "Checking video...", "#2563eb");

    getVideoDuration(file)
        .then((seconds) => {
            if (seconds > MAX_VIDEO_SECONDS) {
                editVideoUploading = false;
                setLine(editVideoStatus, "Video is too long. Maximum is 4 minutes.", "#dc2626");
                return null;
            }
            setLine(editVideoStatus, "Uploading video... please wait.", "#2563eb");
            return uploadMediaToCloudinary(file, "video");
        })
        .then((url) => {
            if (!url) return;
            editVideoUploading = false;
            // Cloudinary makes a still picture when the link ends in .jpg
            editVideo = { url: url, thumb: url.replace(/\.[^/.]+$/, ".jpg") };
            setLine(editVideoStatus, "Video uploaded!", "#166534");
            renderEditVideo();
        })
        .catch((err) => {
            editVideoUploading = false;
            console.error("Video upload error:", err);
            setLine(editVideoStatus, "Video upload failed. Please check your connection and try again.", "#dc2626");
        });
});

// ----- edit: save -----
saveListingBtn.addEventListener("click", function () {
    if (!editingListingId) return;

    const listingId = editingListingId;
    const title = editTitle.value.trim();
    const area = editArea.value;
    const address = editAddress.value.trim();
    const description = editDescription.value.trim();
    const priceNumber = Number(editPrice.value);
    const phone = editPhone.value.trim().replace(/[\s\-()]/g, "");

    if (!title || !area || !address || !description || !phone) {
        setLine(editListingStatus, "Please fill in all fields.", "#dc2626");
        return;
    }

    if (!Number.isFinite(priceNumber) || priceNumber <= 0) {
        setLine(editListingStatus, "Please enter a valid price.", "#dc2626");
        return;
    }

    if (!/^(\+?234|0)\d{10}$/.test(phone)) {
        setLine(editListingStatus, "Please enter a valid Nigerian phone number.", "#dc2626");
        return;
    }

    if (title.length > 100) {
        setLine(editListingStatus, "Title is too long (maximum 100 characters).", "#dc2626");
        return;
    }

    if (description.length > 1000) {
        setLine(editListingStatus, "Description is too long (maximum 1000 characters).", "#dc2626");
        return;
    }

    if (editPhotosStillUploading() || editVideoUploading) {
        setLine(editListingStatus, "Your files are still uploading. Please wait a moment.", "#dc2626");
        return;
    }

    if (editPhotos.some((p) => p.status === "failed")) {
        setLine(editListingStatus, "A photo failed to upload. Remove it (×) and try again.", "#dc2626");
        return;
    }

    const photoUrls = editPhotos.filter((p) => p.status === "done").map((p) => p.url);

    if (photoUrls.length === 0) {
        setLine(editListingStatus, "Please keep at least one photo.", "#dc2626");
        return;
    }

    saveListingBtn.disabled = true;
    saveListingBtn.textContent = "Saving...";
    setLine(editListingStatus, "Saving...", "#64748b");

    const coverUrl = photoUrls[0];
    const base = "listings/" + listingId + "/";
    const updates = {};

    updates[base + "title"] = title;
    updates[base + "area"] = area;
    updates[base + "description"] = description;
    updates[base + "price"] = priceNumber;
    updates[base + "photoUrl"] = coverUrl;
    updates[base + "imageUrl"] = coverUrl; // kept for older code
    updates[base + "photos"] = photoUrls;
    updates[base + "mediaType"] = "image";
    updates[base + "videoUrl"] = editVideo ? editVideo.url : null;
    updates[base + "videoThumb"] = editVideo ? editVideo.thumb : null;
    updates[base + "status"] = "pending"; // admin must approve the changes
    updates[base + "updatedAt"] = firebase.database.ServerValue.TIMESTAMP;

    // Private details go to the locked node
    updates["listingSecrets/" + listingId + "/landlordPhone"] = phone;
    updates["listingSecrets/" + listingId + "/address"] = address;

    db.ref().update(updates)
        .then(() => {
            setLine(editListingStatus, "Saved! Your listing will be live again once an admin approves it.", "#166534");
            setTimeout(() => {
                closeEditModal();
                saveListingBtn.disabled = false;
                saveListingBtn.textContent = "Save Changes";
            }, 1200);
        })
        .catch((err) => {
            console.error("Failed to save listing:", err);
            setLine(editListingStatus, "Could not save your changes. Please try again.", "#dc2626");
            saveListingBtn.disabled = false;
            saveListingBtn.textContent = "Save Changes";
        });
});

// ---------- LOGOUT ----------
document.getElementById("logoutBtn").addEventListener("click", (e) => {
    e.preventDefault();
    firebase.auth().signOut().then(() => {
        window.location.href = LOGIN_PAGE;
    });
});