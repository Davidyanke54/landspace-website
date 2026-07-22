// ============================================
// STUDENT DASHBOARD — filtering, listings, wallet/credit system,
// landlord mini-profile, reviews.
//
// WALLET LOGIC: paying ₦1,500 via Paystack adds 1 credit, valid
// for 60 days. Unlocking a listing uses 1 credit if available —
// no repeat payment needed until credits run out or expire.
// ============================================

const CREDIT_EXPIRY_DAYS = 60;
const CREDIT_PRICE_KOBO = 150000; // ₦1,500

const dashboardGrid = document.getElementById("dashboardGrid");
const payModal = document.getElementById("payModal");
const checkoutBtn = document.getElementById("checkoutBtn");

const walletCreditsAmount = document.getElementById("walletCreditsAmount");
const walletExpiryText = document.getElementById("walletExpiryText");

const reviewModal = document.getElementById("reviewModal");
const starPicker = document.getElementById("starPicker");
const reviewComment = document.getElementById("reviewComment");
const submitReviewBtn = document.getElementById("submitReviewBtn");

let currentUnlockListingId = null;
let currentReviewLandlordId = null;
let selectedStars = 0;

// ---------- AUTH CHECK ----------
firebase.auth().onAuthStateChanged((user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }
    loadWallet();
    filterResults();
});

// ---------- LOAD + DISPLAY WALLET (checks expiry automatically) ----------
function loadWallet() {
    const user = firebase.auth().currentUser;
    if (!user) return;

    db.ref("users/" + user.uid).once("value").then((snapshot) => {
        const profile = snapshot.val() || {};
        const credits = profile.credits || 0;
        const expiresAt = profile.creditsExpiresAt || null;

        const now = Date.now();
        const isExpired = expiresAt && now > expiresAt;

        if (isExpired && credits > 0) {
            // Credits expired unused — reset them and let the student know
            db.ref("users/" + user.uid).update({ credits: 0, creditsExpiresAt: null });
            walletCreditsAmount.textContent = "0";
            walletExpiryText.textContent = "Your credits have expired. Top up to unlock landlord contacts again.";
            walletExpiryText.style.color = "#dc2626";
            return;
        }

        walletCreditsAmount.textContent = credits;

        if (credits > 0 && expiresAt) {
            const daysLeft = Math.ceil((expiresAt - now) / (1000 * 60 * 60 * 24));
            walletExpiryText.textContent = `Expires in ${daysLeft} day${daysLeft !== 1 ? "s" : ""}`;
            walletExpiryText.style.color = "#64748b";
        } else {
            walletExpiryText.textContent = "No active credits";
            walletExpiryText.style.color = "#64748b";
        }
    });
}

// ---------- RENDER LISTINGS ----------
function renderListings(listings) {
    if (!dashboardGrid) return;

    dashboardGrid.innerHTML = "";

    if (listings.length === 0) {
        dashboardGrid.innerHTML = `<p style="color:#64748b;">No listings found for this area yet.</p>`;
        return;
    }

    listings.forEach((listing) => {
        const card = document.createElement("div");
        card.className = "apartment-card";
        card.setAttribute("data-listing-id", listing.id);
        card.innerHTML = `
            <div class="card-img-holder">
                <img src="${listing.imageUrl}" alt="${listing.title}">
            </div>
            <div class="card-body">
                <div class="card-tag">${listing.area}</div>
                <div class="card-title">${listing.title}</div>

                <div class="landlord-row" id="landlord-row-${listing.id}">
                    <div class="landlord-pic"><i class="fa-solid fa-user"></i></div>
                    <div class="landlord-meta">
                        <div class="name-row">Loading landlord info...</div>
                    </div>
                </div>

                <p class="card-text">${listing.description}</p>
                <div class="card-footer">
                    <div class="price-tag">
                        <div class="amount">₦${Number(listing.price).toLocaleString()}</div>
                        <div class="label">per year</div>
                    </div>
                    <div class="contact-area" id="contact-${listing.id}">
                        <button class="btn-reveal" onclick="handleUnlockClick('${listing.id}')">Unlock Contact</button>
                    </div>
                </div>
            </div>
        `;
        dashboardGrid.appendChild(card);

        loadLandlordMiniProfile(listing.landlordId, listing.id);
        checkIfAlreadyUnlocked(listing.id);
    });
}

// ---------- CHECK IF ALREADY UNLOCKED (from a previous session) ----------
function checkIfAlreadyUnlocked(listingId) {
    const user = firebase.auth().currentUser;
    if (!user) return;

    db.ref("unlocks/" + user.uid + "/" + listingId).once("value").then((snapshot) => {
        if (snapshot.exists()) {
            unlockContact(listingId);
        }
    });
}

// ---------- LOAD LANDLORD MINI-PROFILE FOR A CARD ----------
function loadLandlordMiniProfile(landlordId, listingId) {
    if (!landlordId) return;

    const rowEl = document.getElementById("landlord-row-" + listingId);
    if (!rowEl) return;

    db.ref("users/" + landlordId).once("value").then((snapshot) => {
        const profile = snapshot.val();
        if (!profile) return;

        const picHtml = profile.profilePicUrl
            ? `<img src="${profile.profilePicUrl}" alt="${profile.fullName || 'Landlord'}">`
            : `<i class="fa-solid fa-user"></i>`;

        const verifiedHtml = profile.verified === true
            ? `<span class="verified-tag"><i class="fa-solid fa-circle-check"></i> Verified</span>`
            : "";

        rowEl.innerHTML = `
            <div class="landlord-pic">${picHtml}</div>
            <div class="landlord-meta">
                <div class="name-row">${profile.fullName || "Landlord"} ${verifiedHtml}</div>
                <div class="rating-row" id="rating-${listingId}">Loading rating...</div>
            </div>
        `;

        loadLandlordRating(landlordId, listingId);
    });
}

// ---------- LOAD AVERAGE RATING FOR A LANDLORD ----------
function loadLandlordRating(landlordId, listingId) {
    const ratingEl = document.getElementById("rating-" + listingId);
    if (!ratingEl) return;

    db.ref("reviews/" + landlordId).once("value").then((snapshot) => {
        const reviews = [];
        snapshot.forEach((child) => {
            reviews.push(child.val());
        });

        if (reviews.length === 0) {
            ratingEl.innerHTML = `No reviews yet`;
            return;
        }

        const total = reviews.reduce((sum, r) => sum + (r.rating || 0), 0);
        const avg = (total / reviews.length).toFixed(1);
        ratingEl.innerHTML = `<i class="fa-solid fa-star"></i> ${avg} (${reviews.length} review${reviews.length > 1 ? "s" : ""})`;
    });
}

// ---------- FETCH FROM FIREBASE + FILTER BY LOCATION ----------
function filterResults() {
    const selectedArea = document.getElementById("locationInput").value;

    db.ref("listings")
        .orderByChild("area")
        .equalTo(selectedArea)
        .once("value")
        .then((snapshot) => {
            const listings = [];
            snapshot.forEach((child) => {
                const data = child.val();
                listings.push({
                    id: child.key,
                    title: data.title,
                    area: data.area,
                    description: data.description,
                    price: data.price,
                    imageUrl: data.imageUrl,
                    landlordId: data.landlordId
                });
            });
            renderListings(listings);
        })
        .catch((error) => {
            console.error("Error fetching listings:", error);
            dashboardGrid.innerHTML = `<p style="color:#dc2626;">Something went wrong loading listings. Please try again.</p>`;
        });
}

// ---------- HANDLE UNLOCK CLICK: use a credit if available, else pay ----------
function handleUnlockClick(listingId) {
    const user = firebase.auth().currentUser;
    if (!user) return;

    currentUnlockListingId = listingId;

    db.ref("users/" + user.uid).once("value").then((snapshot) => {
        const profile = snapshot.val() || {};
        const credits = profile.credits || 0;
        const expiresAt = profile.creditsExpiresAt || null;
        const now = Date.now();
        const isExpired = expiresAt && now > expiresAt;

        if (credits > 0 && !isExpired) {
            // Use an existing credit — no payment needed
            useOneCredit(listingId, credits);
        } else {
            // No usable credit — open Paystack to buy one
            openPayModal(listingId);
        }
    });
}

// ---------- DEDUCT ONE CREDIT AND UNLOCK ----------
function useOneCredit(listingId, currentCredits) {
    const user = firebase.auth().currentUser;
    if (!user) return;

    db.ref("users/" + user.uid + "/credits").set(currentCredits - 1)
        .then(() => {
            return db.ref("unlocks/" + user.uid + "/" + listingId).set(true);
        })
        .then(() => {
            unlockContact(listingId);
            loadWallet();
        })
        .catch((error) => {
            console.error("Error using credit:", error);
            alert("Something went wrong. Please try again.");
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

// ---------- REVEAL PHONE + ADDRESS ----------
function unlockContact(listingId) {
    db.ref("listingSecrets/" + listingId).once("value")
        .then((snapshot) => {
            const secrets = snapshot.val();
            const contactArea = document.getElementById("contact-" + listingId);
            if (contactArea && secrets) {
                contactArea.innerHTML = `
                    <div class="unlocked-box" style="flex-direction: column; align-items: flex-start; gap: 4px;">
                        <div><i class="fa-solid fa-phone"></i> ${secrets.landlordPhone}</div>
                        <div><i class="fa-solid fa-location-dot"></i> ${secrets.address}</div>
                    </div>
                    <button class="btn-leave-review" onclick="openReviewModalForListing('${listingId}')">
                        <i class="fa-regular fa-star"></i> Leave a Review
                    </button>
                `;
            }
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

// ---------- PAYSTACK CHECKOUT (buys 1 credit, then immediately uses it) ----------
if (checkoutBtn) {
    checkoutBtn.addEventListener("click", function () {
        const user = firebase.auth().currentUser;
        if (!currentUnlockListingId || !user) {
            alert("Something went wrong. Please try clicking 'Unlock Contact' again.");
            return;
        }

        const handler = PaystackPop.setup({
            key: "pk_live_e8afa9cb7f21bb28c45c4d7f16797f04e7d9bd6f",
            email: user.email || "student@example.com",
            amount: CREDIT_PRICE_KOBO,
            currency: "NGN",
            callback: function (response) {
                closePayModal();

                const newExpiry = Date.now() + (CREDIT_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

                // Add 1 credit with a fresh 60-day expiry, then immediately
                // spend it to unlock the listing they were trying to open.
                db.ref("users/" + user.uid).update({
                    credits: 1,
                    creditsExpiresAt: newExpiry
                })
                    .then(() => {
                        return db.ref("unlocks/" + user.uid + "/" + currentUnlockListingId).set(true);
                    })
                    .then(() => {
                        return db.ref("users/" + user.uid + "/credits").set(0);
                    })
                    .then(() => {
                        unlockContact(currentUnlockListingId);
                        loadWallet();
                        currentUnlockListingId = null;
                    })
                    .catch((error) => {
                        console.error("Error processing credit:", error);
                        alert("Payment succeeded, but something went wrong unlocking the contact. Please contact support.");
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

        const currentUser = firebase.auth().currentUser;
        const studentName = (currentUser && currentUser.email) ? currentUser.email.split("@")[0] : "A student";

        const newReview = {
            rating: selectedStars,
            comment: reviewComment.value.trim(),
            studentName: studentName,
            createdAt: Date.now()
        };

        db.ref("reviews/" + currentReviewLandlordId).push(newReview)
            .then(() => {
                alert("Thank you for your review!");
                closeReviewModal();
                currentReviewLandlordId = null;
            })
            .catch((error) => {
                alert("Could not submit review: " + error.message);
            });
    });
}