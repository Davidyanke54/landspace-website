// ============================================
// STUDENT DASHBOARD — filtering, listings, agent mini-profile, reviews.
//
// UNLOCK LOGIC (admin-confirmed):
// Paying ₦1,500 via Paystack does NOT unlock the contact instantly.
// It creates a record in paymentRequests/{requestId} marked "pending".
// An admin checks it against the real Paystack dashboard and only THEN
// approves it, which writes unlocks/{uid}/{listingId}.
//
// While a request is pending, unlockRequests/{uid}/{listingId} = true
// so the button shows "pending" instead of "Unlock Contact" again.
//
// Day 4: agent name/photo come from publicProfiles/{agentId}.
// Day 7: the agent's name links to profile.html?u=username.
//
// Day 8 (this version):
// - Tapping a listing card opens a detail popup with a swipeable photo
//   gallery (all photos), a video player (if the agent added a video),
//   the full description, the agent, and the Unlock Contact button.
// - Cards show a small badge with the photo count and a video icon.
// - Old listings (one photo only, no video) still work.
// - Contact state (unlocked / pending) now updates the card AND the
//   popup together.
// ============================================

const UNLOCK_PRICE_KOBO = 150000; // ₦1,500
const UNLOCK_PRICE_NAIRA = 1500;
const LOGIN_PAGE = "login.html";
const AGENT_DASHBOARD_PAGE = "agentdashboard.html";

const dashboardGrid = document.getElementById("dashboardGrid");
const payModal = document.getElementById("payModal");
const checkoutBtn = document.getElementById("checkoutBtn");

const reviewModal = document.getElementById("reviewModal");
const starPicker = document.getElementById("starPicker");
const reviewComment = document.getElementById("reviewComment");
const submitReviewBtn = document.getElementById("submitReviewBtn");

const detailModal = document.getElementById("detailModal");
const detailCloseBtn = document.getElementById("detailCloseBtn");
const galleryMain = document.getElementById("galleryMain");
const galleryPrev = document.getElementById("galleryPrev");
const galleryNext = document.getElementById("galleryNext");
const galleryCount = document.getElementById("galleryCount");
const galleryThumbs = document.getElementById("galleryThumbs");
const gallery = document.getElementById("gallery");
const detailVideoWrap = document.getElementById("detailVideoWrap");
const detailVideo = document.getElementById("detailVideo");
const detailInfo = document.getElementById("detailInfo");

let currentUnlockListingId = null;
let currentReviewLandlordId = null;
let selectedStars = 0;

// Listings currently on screen, by id (so the popup can read all their data)
let listingsById = {};

// Contact state per listing: "unlocked" or "pending" (missing = not requested yet)
let contactStateById = {};

// Gallery state
let galleryImages = [];
let galleryIndex = 0;

// ---------- SAFETY HELPER ----------
// Stops agent-typed text from running as code on a student's screen.
function escapeHtml(value) {
    return String(value === undefined || value === null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// ---------- AUTH + ROLE CHECK ----------
firebase.auth().onAuthStateChanged((user) => {
    if (!user) {
        window.location.href = LOGIN_PAGE;
        return;
    }

    db.ref("users/" + user.uid).once("value")
        .then((snap) => {
            const data = snap.val() || {};
            const role = data.role;

            // Agents belong on their own dashboard
            if (role === "agent" || role === "landlord") {
                window.location.href = AGENT_DASHBOARD_PAGE;
                return;
            }

            if (role !== "student") {
                window.location.href = LOGIN_PAGE;
                return;
            }

            // Keep the student's public record up to date (name + role only).
            db.ref("publicProfiles/" + user.uid).set({
                fullName: data.fullName || null,
                role: "student"
            }).catch((error) => {
                console.error("Could not update public profile:", error);
            });

            filterResults();
        })
        .catch((error) => {
            console.error("Could not check account type:", error);
        });
});

// ---------- RENDER LISTINGS (Airbnb-style cards) ----------
function renderListings(listings) {
    if (!dashboardGrid) return;

    dashboardGrid.innerHTML = "";
    listingsById = {};
    contactStateById = {};

    if (listings.length === 0) {
        dashboardGrid.innerHTML = `<p style="color:#64748b;">No listings found for this area yet.</p>`;
        return;
    }

    listings.forEach((listing) => {
        listingsById[listing.id] = listing;

        const safeId = escapeHtml(listing.id);
        const photoCount = listing.photos.length;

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

        const card = document.createElement("div");
        card.className = "apartment-card";
        card.setAttribute("data-listing-id", safeId);
        card.innerHTML = `
            <div class="card-img-holder">
                <img src="${escapeHtml(listing.imageUrl)}" alt="${escapeHtml(listing.title)}">
                <button class="save-heart" title="Save" type="button">
                    <i class="fa-regular fa-heart"></i>
                </button>
                ${badgeHtml}
            </div>
            <div class="card-body">
                <div class="card-title-row">
                    <div class="card-title">${escapeHtml(listing.title)}</div>
                </div>
                <div class="card-tag">${escapeHtml(listing.area)}, Lagos</div>

                <div class="landlord-row">
                    <div class="landlord-pic"><i class="fa-solid fa-user"></i></div>
                    <div class="landlord-meta">
                        <div class="name-row">Loading agent info...</div>
                    </div>
                </div>

                <p class="card-text">${escapeHtml(listing.description)}</p>
                <div class="card-footer">
                    <div class="price-tag">
                        <span class="amount">₦${Number(listing.price).toLocaleString()}</span>
                        <span class="label">/ year</span>
                    </div>
                    <div class="contact-area" data-listing-id="${safeId}"></div>
                </div>
            </div>
        `;

        // Tapping the card (but not its buttons or links) opens the popup
        card.addEventListener("click", (event) => {
            if (event.target.closest(".btn-reveal, .save-heart, a, .btn-leave-review, .unlocked-box")) return;
            openDetail(listing.id);
        });

        dashboardGrid.appendChild(card);

        setDefaultButton(card.querySelector(".contact-area"), listing.id);
        loadLandlordMiniProfile(listing.landlordId, card.querySelector(".landlord-row"));
        checkContactState(listing.id);
    });
}

// ---------- CONTACT AREAS (card + popup both use these) ----------
function getContactAreas(listingId) {
    return document.querySelectorAll('.contact-area[data-listing-id="' + CSS.escape(listingId) + '"]');
}

function setDefaultButton(area, listingId) {
    if (!area) return;

    area.innerHTML = `<button class="btn-reveal" type="button">Unlock Contact</button>`;
    area.querySelector(".btn-reveal").addEventListener("click", () => {
        handleUnlockClick(listingId);
    });
}

function renderPendingState(listingId) {
    contactStateById[listingId] = "pending";

    getContactAreas(listingId).forEach((area) => {
        area.innerHTML = `
            <div class="unlocked-box" style="border-color:#f59e0b; background-color:#fffbeb; color:#92400e;">
                <i class="fa-solid fa-clock"></i> Payment received — pending admin confirmation
            </div>
        `;
    });
}

// Applies what we already know to a contact area that was just created (the popup)
function applyContactState(listingId) {
    const state = contactStateById[listingId];

    if (state === "unlocked") {
        unlockContact(listingId);
    } else if (state === "pending") {
        renderPendingState(listingId);
    }
}

// ---------- CHECK CONTACT STATE: unlocked, pending, or not yet requested ----------
function checkContactState(listingId) {
    const user = firebase.auth().currentUser;
    if (!user) return;
    const read = (path) => db.ref(path).once("value");

    Promise.all([
        read("unlocks/" + user.uid + "/" + listingId),
        read("agentUnlocks/" + user.uid + "/" + agentOf(listingId))
    ]).then(([one, agent]) => {
        if (one.exists() || agent.exists()) {
            unlockContact(listingId);
            return;
        }
        return read("unlockRequests/" + user.uid + "/" + listingId).then((p) => {
            if (p.exists()) renderPendingState(listingId);
        });
    }).catch((error) => console.error("Could not check contact state:", error));
}

// ---------- AGENT MINI-PROFILE (used on the card and in the popup) ----------
// Reads from publicProfiles (safe, public info only).
// If it can't load, we still show "Agent" and the rating instead of
// leaving "Loading..." forever.
function renderAgentRow(rowEl, profile, landlordId) {
    const p = profile || {};

    const picHtml = p.photoUrl
        ? `<img src="${escapeHtml(p.photoUrl)}" alt="${escapeHtml(p.fullName || "Agent")}">`
        : `<i class="fa-solid fa-user"></i>`;

    const displayName = escapeHtml(p.fullName || "Agent");
    const nameHtml = p.username
        ? `<a href="profile.html?u=${encodeURIComponent(p.username)}" style="color:inherit; text-decoration:underline;">${displayName}</a>`
        : displayName;

    rowEl.innerHTML = `
        <div class="landlord-pic">${picHtml}</div>
        <div class="landlord-meta">
            <div class="name-row">${nameHtml}</div>
            <div class="rating-row">Loading rating...</div>
        </div>
    `;

    loadLandlordRating(landlordId, rowEl.querySelector(".rating-row"));
}

function loadLandlordMiniProfile(landlordId, rowEl) {
    if (!landlordId || !rowEl) return;

    db.ref("publicProfiles/" + landlordId).once("value")
        .then((snapshot) => {
            renderAgentRow(rowEl, snapshot.val(), landlordId);
            db.ref("verifiedAgents/" + landlordId).once("value").then((v) => {
                if (v.val() !== true) return;
                const tag = document.createElement("span");
                tag.innerHTML = '<span title="Verified" aria-label="Verified" style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;margin-left:5px;border-radius:50%;background:#16a34a;color:#fff;font-size:11px;font-weight:700;vertical-align:middle;">✓</span>';
                tag.style.cssText = "display:inline-block;margin-left:8px;color:#16a34a;font-weight:700;";
                rowEl.appendChild(tag);
            }).catch(() => {});
        })
        .catch(() => {
            renderAgentRow(rowEl, null, landlordId);
        });
}

// ---------- LOAD AVERAGE RATING FOR AN AGENT ----------
function loadLandlordRating(landlordId, ratingEl) {
    if (!ratingEl) return;

    db.ref("reviews/" + landlordId).once("value")
        .then((snapshot) => {
            const reviews = [];
            snapshot.forEach((child) => {
                reviews.push(child.val());
            });

            if (reviews.length === 0) {
                ratingEl.textContent = "No reviews yet";
                return;
            }

            const total = reviews.reduce((sum, r) => sum + (r.rating || 0), 0);
            const avg = (total / reviews.length).toFixed(1);
            ratingEl.innerHTML = `<i class="fa-solid fa-star"></i> ${avg} (${reviews.length} review${reviews.length > 1 ? "s" : ""})`;
        })
        .catch(() => {
            ratingEl.textContent = "No reviews yet";
        });
}

// ---------- FETCH FROM FIREBASE + FILTER BY LOCATION ----------
// Only APPROVED listings are shown to students.
function filterResults() {
    const locationInput = document.getElementById("locationInput");
    if (!locationInput || !dashboardGrid) return;

    const selectedArea = locationInput.value;

    db.ref("listings")
        .orderByChild("area")
        .equalTo(selectedArea)
        .once("value")
        .then((snapshot) => {
            const listings = [];
            snapshot.forEach((child) => {
                const data = child.val();
                if ((data.status === "approved" || data.status === "active")) {
                    const cover = data.photoUrl || data.imageUrl || "";

                    // All photos. Old listings only have the one cover photo.
                    let photos = [];
                    if (Array.isArray(data.photos)) {
                        photos = data.photos.filter(Boolean);
                    } else if (data.photos && typeof data.photos === "object") {
                        photos = Object.values(data.photos).filter(Boolean);
                    }
                    if (photos.length === 0 && cover) {
                        photos = [cover];
                    }

                    listings.push({
                        id: child.key,
                        title: data.title,
                        area: data.area,
                        description: data.description,
                        price: data.price,
                        imageUrl: cover,
                        photos: photos,
                        videoUrl: data.videoUrl || "",
                        videoThumb: data.videoThumb || "",
                        landlordId: data.landlordId
                    });
                }
            });
            renderListings(listings);
        })
        .catch((error) => {
            console.error("Error fetching listings:", error);
            dashboardGrid.innerHTML = `<p style="color:#dc2626;">Something went wrong loading listings. Please try again.</p>`;
        });
}

// ---------- LISTING DETAIL POPUP ----------
function openDetail(listingId) {
    const listing = listingsById[listingId];
    if (!listing || !detailModal) return;

    // Gallery
    galleryImages = listing.photos.length > 0 ? listing.photos : [listing.imageUrl];
    galleryIndex = 0;
    renderGallery();

    // Video (only if the agent added one)
    if (listing.videoUrl) {
        detailVideo.src = listing.videoUrl;
        if (listing.videoThumb) {
            detailVideo.setAttribute("poster", listing.videoThumb);
        } else {
            detailVideo.removeAttribute("poster");
        }
        detailVideoWrap.style.display = "block";
    } else {
        detailVideo.removeAttribute("src");
        detailVideo.removeAttribute("poster");
        detailVideoWrap.style.display = "none";
    }

    // Info
    detailInfo.innerHTML = `
        <h3>${escapeHtml(listing.title)}</h3>
        <div class="detail-area"><i class="fa-solid fa-location-dot"></i> ${escapeHtml(listing.area)}, Lagos</div>
        <div class="detail-price">₦${Number(listing.price).toLocaleString()} <span>/ year</span></div>
        <div class="landlord-row">
            <div class="landlord-pic"><i class="fa-solid fa-user"></i></div>
            <div class="landlord-meta">
                <div class="name-row">Loading agent info...</div>
            </div>
        </div>
        <div class="detail-desc">${escapeHtml(listing.description)}</div>
        <div class="contact-area" data-listing-id="${escapeHtml(listing.id)}"></div>
    `;

    const popupContactArea = detailInfo.querySelector(".contact-area");
    setDefaultButton(popupContactArea, listing.id);
    applyContactState(listing.id);
    loadLandlordMiniProfile(listing.landlordId, detailInfo.querySelector(".landlord-row"));

    detailModal.classList.add("active");
    detailModal.scrollTop = 0;
    const body = detailModal.querySelector(".detail-modal-body");
    if (body) body.scrollTop = 0;
}

function closeDetail() {
    if (!detailModal) return;

    detailModal.classList.remove("active");

    // Stop the video so it doesn't keep playing (or downloading) in the background
    detailVideo.pause();
    detailVideo.removeAttribute("src");
    detailVideo.removeAttribute("poster");
    detailVideo.load();
}

// ---------- GALLERY ----------
function renderGallery() {
    const total = galleryImages.length;
    if (total === 0) return;

    galleryMain.src = galleryImages[galleryIndex];
    galleryCount.textContent = (galleryIndex + 1) + " / " + total;

    const showNav = total > 1;
    galleryPrev.style.display = showNav ? "block" : "none";
    galleryNext.style.display = showNav ? "block" : "none";
    galleryCount.style.display = showNav ? "block" : "none";

    galleryThumbs.innerHTML = "";
    galleryThumbs.style.display = showNav ? "flex" : "none";

    if (showNav) {
        galleryImages.forEach((url, index) => {
            const thumb = document.createElement("img");
            thumb.src = url;
            thumb.alt = "Photo " + (index + 1);
            if (index === galleryIndex) thumb.className = "active";
            thumb.addEventListener("click", () => {
                galleryIndex = index;
                renderGallery();
            });
            galleryThumbs.appendChild(thumb);
        });
    }
}

function showNextPhoto() {
    if (galleryImages.length < 2) return;
    galleryIndex = (galleryIndex + 1) % galleryImages.length;
    renderGallery();
}

function showPreviousPhoto() {
    if (galleryImages.length < 2) return;
    galleryIndex = (galleryIndex - 1 + galleryImages.length) % galleryImages.length;
    renderGallery();
}

if (galleryNext) galleryNext.addEventListener("click", showNextPhoto);
if (galleryPrev) galleryPrev.addEventListener("click", showPreviousPhoto);
if (detailCloseBtn) detailCloseBtn.addEventListener("click", closeDetail);

// Tap the dark area outside the popup to close it
if (detailModal) {
    detailModal.addEventListener("click", (event) => {
        if (event.target === detailModal) closeDetail();
    });
}

// Keyboard: Esc closes, arrow keys change photo
document.addEventListener("keydown", (event) => {
    if (!detailModal || !detailModal.classList.contains("active")) return;

    if (event.key === "Escape") closeDetail();
    if (event.key === "ArrowRight") showNextPhoto();
    if (event.key === "ArrowLeft") showPreviousPhoto();
});

// Swipe left/right on a phone
if (gallery) {
    let touchStartX = 0;

    gallery.addEventListener("touchstart", (event) => {
        touchStartX = event.changedTouches[0].clientX;
    }, { passive: true });

    gallery.addEventListener("touchend", (event) => {
        const distance = event.changedTouches[0].clientX - touchStartX;
        if (Math.abs(distance) < 40) return;

        if (distance < 0) {
            showNextPhoto();
        } else {
            showPreviousPhoto();
        }
    }, { passive: true });
}

// ---------- HANDLE UNLOCK CLICK ----------
const UNLOCK_COST_CREDITS = 5;

function agentOf(listingId) {
    return listingsById[listingId] ? listingsById[listingId].landlordId : null;
}

function revealAgent(agentId) {
    Object.keys(listingsById)
        .filter((id) => listingsById[id].landlordId === agentId)
        .forEach((id) => unlockContact(id));
}

function handleUnlockClick(listingId) {
    const user = firebase.auth().currentUser;
    const agentId = agentOf(listingId);
    if (!user || !agentId) return;
    currentUnlockListingId = listingId;
    const root = firebase.database().ref();

    root.child("agentUnlocks/" + user.uid + "/" + agentId).once("value").then((done) => {
        if (done.exists()) {
            revealAgent(agentId);
            return;
        }
        return root.child("users/" + user.uid).once("value").then((snap) => {
            const p = snap.val() || {};
            const credits = typeof p.credits === "number" ? p.credits : 0;

            if (credits >= UNLOCK_COST_CREDITS && p.creditsExpiresAt > Date.now()) {
                if (!confirm("Use 5 credits to unlock this agent? All their houses will open. You have " + credits + " credits.")) return;
                const updates = {};
                updates["users/" + user.uid + "/credits"] = credits - UNLOCK_COST_CREDITS;
                updates["users/" + user.uid + "/lastUnlock"] = listingId;
                updates["unlocks/" + user.uid + "/" + listingId] = true;
                updates["agentUnlocks/" + user.uid + "/" + agentId] = listingId;
                return root.update(updates).then(() => revealAgent(agentId));
            }

            return root.child("unlockRequests/" + user.uid).once("value").then((reqSnap) => {
                if (reqSnap.exists()) {
                    alert("You already have a payment waiting for approval. Please wait for it before paying again.");
                    return;
                }
                openPayModal(listingId);
            });
        });
    }).catch((error) => {
        console.error("Unlock error:", error);
        alert("Could not unlock right now. Please try again.");
    });
}

// ---------- PAYMENT MODAL ----------
function openPayModal(listingId) {
    currentUnlockListingId = listingId;
    if (payModal) payModal.classList.add("active");
}

function closePayModal() {
    if (payModal) payModal.classList.remove("active");
}

// ---------- REVEAL PHONE + ADDRESS (only after admin approval) ----------
function unlockContact(listingId) {
    db.ref("listingSecrets/" + listingId).once("value")
        .then((snapshot) => {
            const secrets = snapshot.val();
            if (!secrets) return;

            contactStateById[listingId] = "unlocked";

            getContactAreas(listingId).forEach((area) => {
                area.innerHTML = `
                    <div class="unlocked-box" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                        <div><i class="fa-solid fa-phone"></i> ${escapeHtml(secrets.landlordPhone || secrets.phone || "No number saved")}</div>
                        <div><i class="fa-solid fa-location-dot"></i> ${escapeHtml(secrets.address)}</div>
                    </div>
                    <button class="btn-leave-review" type="button">
                        <i class="fa-regular fa-star"></i> Leave a Review
                    </button>
                `;

                area.querySelector(".btn-leave-review").addEventListener("click", () => {
                    openReviewModalForListing(listingId);
                });
            });
        })
        .catch((error) => {
            console.error("Error revealing contact:", error);
            alert("We couldn't load the contact details. Please refresh and try again.");
        });
}

function openReviewModalForListing(listingId) {
    db.ref("listings/" + listingId).once("value").then((snapshot) => {
        const listing = snapshot.val();
        if (listing && listing.landlordId) {
            openReviewModal(listing.landlordId);
        }
    });
}

// ---------- PAYSTACK CHECKOUT ----------
// Payment success does NOT unlock anything directly. It creates a
// paymentRequest for admin review and marks unlockRequests/{uid}/{listingId}.
if (checkoutBtn) {
    checkoutBtn.addEventListener("click", function () {
        const user = firebase.auth().currentUser;
        if (!currentUnlockListingId || !user) {
            alert("Something went wrong. Please try clicking 'Unlock Contact' again.");
            return;
        }

        const listingId = currentUnlockListingId;

        const handler = PaystackPop.setup({
            key: "pk_live_e8afa9cb7f21bb28c45c4d7f16797f04e7d9bd6f",
            email: user.email || "student@example.com",
            amount: UNLOCK_PRICE_KOBO,
            currency: "NGN",
            // Shows up in your Paystack dashboard so you can match the payment to the listing
            metadata: {
                custom_fields: [
                    { display_name: "Listing ID", variable_name: "listing_id", value: listingId },
                    { display_name: "Student ID", variable_name: "student_id", value: user.uid }
                ]
            },
            callback: function (response) {
                closePayModal();

                const studentName = (user.email) ? user.email.split("@")[0] : "Student";

                const requestData = {
                    studentId: user.uid,
                    studentName: studentName,
                    listingId: listingId,
                    type: "credits",
                    credits: 50,
                    amount: UNLOCK_PRICE_NAIRA,
                    paystackRef: response.reference || null,
                    status: "pending",
                    createdAt: firebase.database.ServerValue.TIMESTAMP
                };

                const updates = {};
                const newRequestKey = db.ref("paymentRequests").push().key;
                updates["paymentRequests/" + newRequestKey] = requestData;
                updates["unlockRequests/" + user.uid + "/" + listingId] = true;

                db.ref().update(updates)
                    .then(() => {
                        renderPendingState(listingId);
                        currentUnlockListingId = null;
                    })
                    .catch((error) => {
                        console.error("Error recording payment request:", error);
                        alert("Payment succeeded, but something went wrong submitting it for review. Please contact support with your payment reference: " + (response.reference || "N/A"));
                    });
            },
            onClose: function () {
                console.log("Payment window closed.");
            }
        });
        handler.openIframe();
    });
}

// ---------- REVIEW MODAL ----------
function openReviewModal(landlordId) {
    currentReviewLandlordId = landlordId;
    selectedStars = 0;
    reviewComment.value = "";
    updateStarDisplay();
    if (reviewModal) reviewModal.classList.add("active");
}

function closeReviewModal() {
    if (reviewModal) reviewModal.classList.remove("active");
}

function updateStarDisplay() {
    const stars = starPicker.querySelectorAll("i");
    stars.forEach((star) => {
        const starValue = Number(star.getAttribute("data-star"));
        if (starValue <= selectedStars) {
            star.classList.add("selected");
        } else {
            star.classList.remove("selected");
        }
    });
}

if (starPicker) {
    starPicker.querySelectorAll("i").forEach((star) => {
        star.addEventListener("click", () => {
            selectedStars = Number(star.getAttribute("data-star"));
            updateStarDisplay();
        });
    });
}

if (submitReviewBtn) {
    submitReviewBtn.addEventListener("click", () => {
        if (!currentReviewLandlordId) {
            alert("Something went wrong. Please try again.");
            return;
        }

        if (selectedStars === 0) {
            alert("Please select a star rating.");
            return;
        }

        const comment = reviewComment.value.trim();
        if (comment.length > 500) {
            alert("Your review is too long (maximum 500 characters).");
            return;
        }

        const currentUser = firebase.auth().currentUser;
        if (!currentUser) return;

        const landlordId = currentReviewLandlordId;
        submitReviewBtn.disabled = true;

        // Show the student's first name (not part of their email)
        db.ref("users/" + currentUser.uid + "/fullName").once("value")
            .then((snap) => {
                const fullName = snap.val() || "Student";
                const firstName = String(fullName).trim().split(" ")[0] || "Student";

                // The review is saved under the student's own id, so one
                // student can leave only ONE review per agent.
                return db.ref("reviews/" + landlordId + "/" + currentUser.uid).set({
                    rating: selectedStars,
                    comment: comment,
                    studentName: firstName,
                    reviewerId: currentUser.uid,
                    createdAt: Date.now()
                });
            })
            .then(() => {
                alert("Thank you for your review!");
                closeReviewModal();
                currentReviewLandlordId = null;
            })
            .catch((error) => {
                console.error("Review error:", error);
                if (error && error.code === "PERMISSION_DENIED") {
                    alert("You have already reviewed this agent.");
                } else {
                    alert("Could not submit review. Please try again.");
                }
            })
            .then(() => {
                submitReviewBtn.disabled = false;
            });
    });
}

// ---------- WALLET (credits) ----------
firebase.auth().onAuthStateChanged(function (u) {
    if (!u) return;
    firebase.database().ref("users/" + u.uid).on("value", function (snap) {
        var p = snap.val() || {};
        var amountEl = document.getElementById("walletCreditsAmount");
        var expiryEl = document.getElementById("walletExpiryText");
        var ok = typeof p.credits === "number" && p.credits > 0 && p.creditsExpiresAt > Date.now();
        if (amountEl) amountEl.textContent = ok ? p.credits : 0;
        if (expiryEl) expiryEl.textContent = ok ? "Valid until " + new Date(p.creditsExpiresAt).toLocaleDateString() + " (5 credits per agent)" : "No active credits";
    });
});
