// ============================================
// PUBLIC PROFILE PAGE — LandSpace
// Loads any Agent or Student's public profile via
// profile.html?u=username
//
// Works with Firebase rules v3:
// - Reads ONLY public data: usernames/ (lookup) and publicProfiles/.
// - Follower / following / post counts are counted live.
// - Follow / unfollow, block / unblock.
// - Visitors must be logged in (the rules require it).
//
// Day 6: the person's APPROVED listings are shown in a grid
// (12 at a time, "View more" loads the next 12).
//
// Day 7: a blue "Verified" badge is shown next to an agent's name
// when verifiedAgents/{uid} exists (only an admin can set it).
// ============================================

const LISTINGS_PER_PAGE = 12; // divides evenly into rows of 4, 3 and 2

const loadingState = document.getElementById("loadingState");
const loginState = document.getElementById("loginState");
const notFoundState = document.getElementById("notFoundState");
const profileContent = document.getElementById("profileContent");

let viewedUid = null;
let viewedProfile = null;
let currentViewerUid = null;
let isCurrentlyFollowing = false;
let profileLoadStarted = false;

let allListings = [];
let shownListingsCount = 0;

// ---------- SAFETY HELPER ----------
function safeUrl(url) {
    try {
        const parsed = new URL(url);
        return (parsed.protocol === "https:" || parsed.protocol === "http:") ? parsed.href : "";
    } catch (e) {
        return "";
    }
}

// ---------- PAGE STATES ----------
function hideAllStates() {
    loadingState.classList.add("hidden");
    loginState.classList.add("hidden");
    notFoundState.classList.add("hidden");
    profileContent.classList.remove("visible");
}

function showLogin() {
    hideAllStates();
    loginState.classList.remove("hidden");
}

function showNotFound() {
    hideAllStates();
    notFoundState.classList.remove("hidden");
}

function showProfile() {
    hideAllStates();
    profileContent.classList.add("visible");
}

// ---------- READ USERNAME FROM URL ----------
const urlParams = new URLSearchParams(window.location.search);
const requestedUsername = (urlParams.get("u") || "").trim().toLowerCase();

if (!requestedUsername) {
    showNotFound();
} else {
    firebase.auth().onAuthStateChanged((user) => {
        if (!user) {
            showLogin();
            return;
        }

        currentViewerUid = user.uid;

        if (!profileLoadStarted) {
            profileLoadStarted = true;
            loadProfileByUsername(requestedUsername);
        }
    });
}

// ---------- LOOKUP + LOAD ----------
async function loadProfileByUsername(username) {
    try {
        const uidSnap = await db.ref("usernames/" + username).once("value");
        const uid = uidSnap.val();
        if (!uid) {
            showNotFound();
            return;
        }
        viewedUid = uid;

        const profileSnap = await db.ref("publicProfiles/" + uid).once("value");
        const profile = profileSnap.val();
        if (!profile) {
            showNotFound();
            return;
        }
        viewedProfile = profile;

        // Viewing someone else: check blocks in both directions, then follow status.
        if (currentViewerUid !== viewedUid) {
            const block = await checkBlockStatus();

            if (block.blockedByOwner) {
                // Don't reveal the block — look exactly like "not found".
                showNotFound();
                return;
            }

            if (block.blockedByViewer) {
                showBlockedByYouState(profile);
                return;
            }

            const followSnap = await db.ref("follows/following/" + currentViewerUid + "/" + viewedUid).once("value");
            isCurrentlyFollowing = followSnap.exists();
        }

        renderProfile(profile);
        showProfile();
        loadCounts();
        loadListings();
        loadVerifiedBadge();
    } catch (err) {
        console.error("Failed to load profile:", err);
        showNotFound();
    }
}

// Has the profile owner blocked me, and have I blocked the profile owner?
async function checkBlockStatus() {
    const [ownerSnap, viewerSnap] = await Promise.all([
        db.ref("blockedUsers/" + viewedUid + "/" + currentViewerUid).once("value"),
        db.ref("blockedUsers/" + currentViewerUid + "/" + viewedUid).once("value")
    ]);

    return {
        blockedByOwner: ownerSnap.exists(),
        blockedByViewer: viewerSnap.exists()
    };
}

// ---------- VERIFIED BADGE ----------
// The badge is created here, so profile.html does not need to change.
// If the read fails for any reason, the profile simply shows no badge.
function removeVerifiedBadge() {
    const old = document.getElementById("profileVerifiedBadge");
    if (old) old.remove();
}

function loadVerifiedBadge() {
    removeVerifiedBadge();

    // Students can't be verified agents
    if (!viewedProfile || viewedProfile.role === "student") return;

    db.ref("verifiedAgents/" + viewedUid).once("value")
        .then((snap) => {
            if (!snap.exists()) return;

            const nameEl = document.getElementById("profileFullName");
            if (!nameEl) return;

            removeVerifiedBadge(); // guard against double insert

            const badge = document.createElement("span");
            badge.id = "profileVerifiedBadge";
            badge.title = "Verified agent";
            badge.style.cssText = "display:inline-flex; align-items:center; gap:4px; margin-left:8px; " +
                "padding:2px 8px; border-radius:12px; background:#dbeafe; color:#1d4ed8; " +
                "font-size:12px; font-weight:600; vertical-align:middle;";

            const icon = document.createElement("i");
            icon.className = "fa-solid fa-circle-check";
            badge.appendChild(icon);
            badge.textContent = "✓";
            badge.style.cssText = "display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;padding:0;margin-left:6px;border-radius:50%;background:#16a34a;color:#fff;font-size:12px;font-weight:700;vertical-align:middle;";

            nameEl.appendChild(badge);
        })
        .catch((err) => {
            console.error("Could not load verified badge:", err);
        });
}

// ---------- LIVE COUNTS ----------
function loadCounts() {
    Promise.all([
        db.ref("follows/followers/" + viewedUid).once("value"),
        db.ref("follows/following/" + viewedUid).once("value"),
        db.ref("posts").orderByChild("ownerId").equalTo(viewedUid).once("value")
    ]).then(([followersSnap, followingSnap, postsSnap]) => {
        document.getElementById("statFollowers").textContent = followersSnap.numChildren();
        document.getElementById("statFollowing").textContent = followingSnap.numChildren();
        document.getElementById("statPosts").textContent = postsSnap.numChildren();
    }).catch((err) => {
        console.error("Failed to load counts:", err);
    });
}

// ---------- LISTINGS GRID ----------
// Only APPROVED listings are shown. They are loaded once, then revealed
// 12 at a time with the "View more" button.
function loadListings() {
    const section = document.getElementById("listingsSection");
    const grid = document.getElementById("listingsGrid");
    const emptyBox = document.getElementById("listingsEmpty");
    const viewMoreWrap = document.getElementById("viewMoreWrap");

    // Students don't post listings, so hide the section for them.
    if (viewedProfile.role === "student") {
        section.style.display = "none";
        return;
    }

    section.style.display = "";
    grid.innerHTML = "";
    emptyBox.style.display = "none";
    viewMoreWrap.style.display = "none";
    allListings = [];
    shownListingsCount = 0;

    db.ref("listings").orderByChild("landlordId").equalTo(viewedUid).once("value")
        .then((snap) => {
            snap.forEach((child) => {
                const data = child.val();
                if (data && data.status === "approved") {
                    allListings.push({
                        id: child.key,
                        title: data.title,
                        area: data.area,
                        price: data.price,
                        photoUrl: data.photoUrl || data.imageUrl || "",
                        createdAt: data.createdAt || 0
                    });
                }
            });

            // Newest first (listings without a date stay in their original order)
            allListings.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

            if (allListings.length === 0) {
                emptyBox.style.display = "block";
                return;
            }

            showMoreListings();
        })
        .catch((err) => {
            console.error("Failed to load listings:", err);
            emptyBox.textContent = "Couldn't load listings. Please refresh and try again.";
            emptyBox.style.display = "block";
        });
}

function showMoreListings() {
    const grid = document.getElementById("listingsGrid");
    const viewMoreWrap = document.getElementById("viewMoreWrap");

    const nextBatch = allListings.slice(shownListingsCount, shownListingsCount + LISTINGS_PER_PAGE);
    nextBatch.forEach((listing) => {
        grid.appendChild(buildListingCard(listing));
    });
    shownListingsCount += nextBatch.length;

    viewMoreWrap.style.display = shownListingsCount < allListings.length ? "block" : "none";
}

document.getElementById("viewMoreBtn").addEventListener("click", showMoreListings);

// Builds one card with safe text (nothing typed by an agent runs as code).
function buildListingCard(listing) {
    const card = document.createElement("div");
    card.className = "product-card";

    const imgWrap = document.createElement("div");
    imgWrap.className = "product-card-img";
    const photo = safeUrl(listing.photoUrl);
    if (photo) {
        const img = document.createElement("img");
        img.src = photo;
        img.alt = listing.title || "Listing";
        img.loading = "lazy";
        imgWrap.appendChild(img);
    } else {
        const icon = document.createElement("i");
        icon.className = "fa-solid fa-image";
        imgWrap.appendChild(icon);
    }

    const body = document.createElement("div");
    body.className = "product-card-body";

    const title = document.createElement("div");
    title.className = "product-card-title";
    title.textContent = listing.title || "Untitled";

    const price = document.createElement("div");
    price.className = "product-card-price";
    price.textContent = "₦" + Number(listing.price || 0).toLocaleString() + " / yr";

    const area = document.createElement("div");
    area.className = "product-card-area";
    const pin = document.createElement("i");
    pin.className = "fa-solid fa-location-dot";
    area.appendChild(pin);
    area.appendChild(document.createTextNode((listing.area || "") + ", Lagos"));

    body.appendChild(title);
    body.appendChild(price);
    body.appendChild(area);

    card.appendChild(imgWrap);
    card.appendChild(body);
    return card;
}

// ---------- PROFILE PICTURE ----------
function setProfilePicture(url, name, blockedIcon) {
    const picWrap = document.getElementById("profilePicWrap");
    picWrap.innerHTML = "";

    const cleanUrl = safeUrl(url);
    if (cleanUrl && !blockedIcon) {
        const img = document.createElement("img");
        img.src = cleanUrl;
        img.alt = name || "Profile";
        picWrap.appendChild(img);
    } else {
        const icon = document.createElement("i");
        icon.className = blockedIcon ? "fa-solid fa-user-slash" : "fa-solid fa-user";
        picWrap.appendChild(icon);
    }
}

// ---------- RENDER (normal profile view) ----------
function renderProfile(profile) {
    document.title = (profile.fullName || "Profile") + " | LandSpace";

    // textContent replaces everything inside, which also clears any old badge
    document.getElementById("profileFullName").textContent = profile.fullName || "Unnamed User";
    document.getElementById("profileUsernameDisplay").textContent = "@" + (profile.username || requestedUsername);

    const bioEl = document.getElementById("profileBioDisplay");
    bioEl.textContent = profile.bio || "";
    bioEl.style.color = "";

    setProfilePicture(profile.photoUrl, profile.fullName, false);

    document.getElementById("profileRoleTag").textContent =
        profile.role === "student" ? "Student" : "Agent";

    document.getElementById("statFollowers").textContent = "0";
    document.getElementById("statFollowing").textContent = "0";
    document.getElementById("statPosts").textContent = "0";
    document.getElementById("postsSection").style.display = "";
    document.getElementById("listingsSection").style.display = "";

    renderActionButton();
}

// ---------- SHOWN WHEN THE VIEWER HAS BLOCKED THIS PROFILE ----------
function showBlockedByYouState(profile) {
    document.getElementById("profileFullName").textContent = profile.fullName || "Unnamed User";
    document.getElementById("profileUsernameDisplay").textContent = "@" + (profile.username || requestedUsername);

    const bioEl = document.getElementById("profileBioDisplay");
    bioEl.textContent = "You have blocked this user.";
    bioEl.style.color = "#dc2626";

    document.getElementById("profileRoleTag").textContent = "";
    document.getElementById("statFollowers").textContent = "—";
    document.getElementById("statFollowing").textContent = "—";
    document.getElementById("statPosts").textContent = "—";
    document.getElementById("postsSection").style.display = "none";
    document.getElementById("listingsSection").style.display = "none";

    setProfilePicture("", "", true);

    const actions = document.getElementById("profileActions");
    actions.innerHTML = "";

    const unblockBtn = document.createElement("button");
    unblockBtn.className = "btn-follow";
    unblockBtn.textContent = "Unblock";
    unblockBtn.addEventListener("click", () => {
        unblockBtn.disabled = true;
        unblockUser()
            .then(() => {
                window.location.reload();
            })
            .catch((err) => {
                console.error("Unblock failed:", err);
                alert("Something went wrong. Please try again.");
                unblockBtn.disabled = false;
            });
    });
    actions.appendChild(unblockBtn);

    showProfile();
}

// ---------- ACTION BUTTONS ----------
function renderActionButton() {
    const actions = document.getElementById("profileActions");
    actions.innerHTML = "";

    // Your own profile: link to your dashboard to edit it
    if (currentViewerUid === viewedUid) {
        const dashboardPage = viewedProfile.role === "student"
            ? "studentdashboard.html"
            : "agentdashboard.html";

        const editLink = document.createElement("a");
        editLink.href = dashboardPage;
        editLink.className = "btn-edit-own";
        editLink.textContent = "Edit Profile";
        actions.appendChild(editLink);
        return;
    }

    // Follow button
    const followBtn = document.createElement("button");
    followBtn.className = isCurrentlyFollowing ? "btn-follow following" : "btn-follow";
    followBtn.textContent = isCurrentlyFollowing ? "Following" : "Follow";
    followBtn.addEventListener("click", () => {
        toggleFollow(followBtn);
    });
    actions.appendChild(followBtn);

    // Block link
    const blockLink = document.createElement("button");
    blockLink.className = "btn-block-link";
    blockLink.textContent = "Block";
    blockLink.addEventListener("click", () => {
        if (!confirm("Block this user? They won't be able to see your profile, and you will unfollow them.")) {
            return;
        }
        blockUser()
            .then(() => {
                window.location.reload();
            })
            .catch((err) => {
                console.error("Block failed:", err);
                alert("Something went wrong. Please try again.");
            });
    });
    actions.appendChild(blockLink);
}

// ---------- FOLLOW / UNFOLLOW ----------
// Both sides of the relationship are written together (all or nothing).
function toggleFollow(followBtn) {
    followBtn.disabled = true;

    const updates = {};
    const willFollow = !isCurrentlyFollowing;

    updates["follows/following/" + currentViewerUid + "/" + viewedUid] = willFollow ? true : null;
    updates["follows/followers/" + viewedUid + "/" + currentViewerUid] = willFollow ? true : null;

    db.ref().update(updates)
        .then(() => {
            isCurrentlyFollowing = willFollow;
            followBtn.textContent = isCurrentlyFollowing ? "Following" : "Follow";
            followBtn.className = isCurrentlyFollowing ? "btn-follow following" : "btn-follow";
            followBtn.disabled = false;
            loadCounts();
        })
        .catch((err) => {
            console.error("Follow/unfollow failed:", err);
            alert("Something went wrong. Please try again.");
            followBtn.disabled = false;
        });
}

// ---------- BLOCK / UNBLOCK ----------
// Blocking also removes YOUR follow of that person.
function blockUser() {
    const updates = {};
    updates["blockedUsers/" + currentViewerUid + "/" + viewedUid] = true;
    updates["follows/following/" + currentViewerUid + "/" + viewedUid] = null;
    updates["follows/followers/" + viewedUid + "/" + currentViewerUid] = null;

    return db.ref().update(updates);
}

function unblockUser() {
    return db.ref("blockedUsers/" + currentViewerUid + "/" + viewedUid).remove();
}