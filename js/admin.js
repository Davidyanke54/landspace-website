
        const LOGIN_PAGE = "admin-login.html";

        // ---------- SAFETY HELPERS ----------
        // Everything an agent or student types is untrusted. Never put it into
        // innerHTML without passing it through esc() first.
        function esc(value) {
            return String(value == null ? "" : value)
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#39;");
        }

        // Only allow normal web links (blocks javascript: links etc.)
        function safeUrl(url) {
            try {
                const parsed = new URL(url);
                return (parsed.protocol === "https:" || parsed.protocol === "http:") ? parsed.href : "";
            } catch (e) {
                return "";
            }
        }

        function onListenError(err) {
            console.error("Database read failed:", err);
        }

        // Old accounts store "landlord", new ones store "agent".
        function isAgentRole(role) {
            return role === "agent" || role === "landlord";
        }

        // Maps the internally-stored role value to what's shown on screen.
        function roleDisplayLabel(role) {
            if (isAgentRole(role)) return "Agent";
            if (role === "student") return "Student";
            return role || "unknown";
        }

        // ---------- AUTH + ADMIN GATE ----------
        firebase.auth().onAuthStateChanged((user) => {
            if (!user) {
                window.location.href = LOGIN_PAGE;
                return;
            }

            user.getIdTokenResult().then((t) => {
                if (t.signInProvider !== "google.com") {
                    window.location.href = LOGIN_PAGE;
                    return new Promise(() => {});
                }
                return db.ref("admins/" + user.uid).once("value");
            })
                .then((snap) => {
                    if (!snap.exists()) {
                        alert("This account doesn't have admin access.");
                        window.location.href = "index.html";
                        return;
                    }
                    // Confirmed admin — load everything
                    loadAllListings();
                    loadUsersData();
                    loadPaymentRequests();
                })
                .catch((err) => {
                    console.error("Admin check failed:", err);
                    window.location.href = "index.html";
                });
        });

        document.getElementById("adminLogoutBtn").addEventListener("click", (e) => {
            e.preventDefault();
            firebase.auth().signOut().then(() => {
                window.location.href = LOGIN_PAGE;
            });
        });

        // ---------- TABS ----------
        document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                document.querySelectorAll(".admin-tab-btn").forEach(b => b.classList.remove("active"));
                document.querySelectorAll(".admin-panel").forEach(p => p.classList.remove("active"));
                btn.classList.add("active");
                document.getElementById(btn.getAttribute("data-tab")).classList.add("active");
            });
        });

        // ============================================
        // LISTINGS — new-listing approval AND delete requests
        // ============================================
        function loadAllListings() {
            db.ref("listings").on("value", (snap) => {
                const listingsList = document.getElementById("listingsList");
                const deleteList = document.getElementById("deleteList");
                listingsList.innerHTML = "";
                deleteList.innerHTML = "";

                let pendingCount = 0;
                let deleteCount = 0;

                if (snap.exists()) {
                    const listings = snap.val();

                    Object.keys(listings).forEach((id) => {
                        const listing = listings[id];

                        if (listing.deleteRequested === true) {
                            deleteCount++;
                            deleteList.appendChild(buildDeleteCard(id, listing));
                        } else if (listing.status === "pending") {
                            pendingCount++;
                            listingsList.appendChild(buildListingCard(id, listing));
                        }
                    });
                }

                if (pendingCount === 0) listingsList.innerHTML = `<p class="empty-note">No new listings waiting for approval.</p>`;
                if (deleteCount === 0) deleteList.innerHTML = `<p class="empty-note">No delete requests.</p>`;

                document.getElementById("tabCountListings").textContent = pendingCount;
                document.getElementById("tabCountDelete").textContent = deleteCount;
                document.getElementById("statPendingListings").textContent = pendingCount;
                document.getElementById("statDeleteRequests").textContent = deleteCount;
            }, onListenError);
        }

        function buildListingCard(id, listing) {
            const card = document.createElement("div");
            card.className = "review-card";
            card.innerHTML = `
                <img class="thumb" src="${esc(safeUrl(listing.photoUrl))}" alt="${esc(listing.title)}">
                <div class="review-info">
                    <h4>${esc(listing.title || "Untitled")}</h4>
                    <div class="meta-line"><i class="fa-solid fa-location-dot"></i> ${esc(listing.area)} — <span class="js-address">loading address...</span></div>
                    <div class="meta-line js-phone-line" style="display:none;"></div>
                    <div class="meta-line">₦${listing.price ? Number(listing.price).toLocaleString() : "0"} / year</div>
                    <div class="meta-line">Agent ID: ${esc(listing.landlordId || "unknown")}</div>
                    <div class="meta-line">${esc(listing.description)}</div>
                </div>
                <div class="review-actions">
                    <button class="btn-approve">Approve</button>
                    <button class="btn-reject">Reject</button>
                </div>
            `;
            card.querySelector(".btn-approve").addEventListener("click", () => approveListing(id));
            card.querySelector(".btn-reject").addEventListener("click", () => rejectListing(id));

            // Address + phone live in the protected listingSecrets node (admins can read it)
            db.ref("listingSecrets/" + id).once("value")
                .then((s) => {
                    const secret = s.val() || {};
                    card.querySelector(".js-address").textContent = secret.address || listing.address || "no address given";
                    if ((secret.landlordPhone || secret.phone)) {
                        const phoneLine = card.querySelector(".js-phone-line");
                        phoneLine.textContent = "Agent phone: " + (secret.landlordPhone || secret.phone);
                        phoneLine.style.display = "block";
                    }
                })
                .catch(() => {
                    card.querySelector(".js-address").textContent = listing.address || "no address given";
                });

            return card;
        }

        function buildDeleteCard(id, listing) {
            const card = document.createElement("div");
            card.className = "review-card";
            card.innerHTML = `
                <img class="thumb" src="${esc(safeUrl(listing.photoUrl))}" alt="${esc(listing.title)}">
                <div class="review-info">
                    <h4>${esc(listing.title || "Untitled")}</h4>
                    <div class="meta-line"><i class="fa-solid fa-location-dot"></i> ${esc(listing.area)}</div>
                    <div class="meta-line" style="color:#dc2626; font-weight:600;">Agent requested deletion</div>
                    <div class="meta-line">Agent ID: ${esc(listing.landlordId || "unknown")}</div>
                </div>
                <div class="review-actions">
                    <button class="btn-approve">Confirm Delete</button>
                    <button class="btn-reject">Keep Listing</button>
                </div>
            `;
            card.querySelector(".btn-approve").addEventListener("click", () => confirmDeleteListing(id));
            card.querySelector(".btn-reject").addEventListener("click", () => rejectDeleteRequest(id));
            return card;
        }

        function approveListing(id) {
            db.ref("listings/" + id).update({ status: "approved" })
                .catch((err) => alert("Failed to approve: " + err.message));
        }

        function rejectListing(id) {
            if (!confirm("Reject this listing? The agent will see it as rejected.")) return;
            db.ref("listings/" + id).update({ status: "rejected" })
                .catch((err) => alert("Failed to reject: " + err.message));
        }

        // Deletes the listing and its protected contact details in ONE atomic write,
        // so you can never end up with half of it deleted.
        function confirmDeleteListing(id) {
            if (!confirm("Permanently delete this listing? This cannot be undone.")) return;

            const updates = {};
            updates["listings/" + id] = null;
            updates["listingSecrets/" + id] = null;

            db.ref().update(updates)
                .catch((err) => alert("Failed to delete: " + err.message));
        }

        function rejectDeleteRequest(id) {
            db.ref("listings/" + id).update({ deleteRequested: false })
                .catch((err) => alert("Failed to update: " + err.message));
        }

        // ============================================
        // USERS — one listener feeds BOTH the NIN verification tab and the users table
        // ============================================
        function loadUsersData() {
            db.ref("users").on("value", (snap) => {
                const users = snap.exists() ? snap.val() : {};
                renderVerifications(users);
                renderUsersTable(users);
            }, onListenError);
        }

        function renderVerifications(users) {
            const verifyList = document.getElementById("verifyList");
            verifyList.innerHTML = "";
            let count = 0;

            Object.keys(users).forEach((uid) => {
                const user = users[uid];
                if (user.verification && user.verification.status === "pending") {
                    count++;
                    verifyList.appendChild(buildVerificationCard(uid, user));
                }
            });

            if (count === 0) verifyList.innerHTML = `<p class="empty-note">No verifications waiting for review.</p>`;

            document.getElementById("tabCountVerify").textContent = count;
            document.getElementById("statVerifications").textContent = count;
        }

        function buildVerificationCard(uid, user) {
            const card = document.createElement("div");
            card.className = "review-card";
            const docLink = safeUrl(user.verification.docUrl);
            const docHtml = docLink
                ? `<a class="doc-link" href="${esc(docLink)}" target="_blank" rel="noopener noreferrer">View uploaded ID document</a>`
                : `<span style="font-size:12px; color:#94a3b8;">No document uploaded</span>`;

            card.innerHTML = `
                <div class="review-info">
                    <h4>${esc(user.fullName || "Unnamed")}</h4>
                    <div class="meta-line">NIN: ${esc(user.verification.nin || "not provided")}</div>
                    <div class="meta-line">${docHtml}</div>
                </div>
                <div class="review-actions">
                    <button class="btn-approve">Approve</button>
                    <button class="btn-reject">Reject</button>
                </div>
            `;
            card.querySelector(".btn-approve").addEventListener("click", () => approveVerification(uid));
            card.querySelector(".btn-reject").addEventListener("click", () => rejectVerification(uid));
            return card;
        }

        // Approving a NIN also gives the public verified badge (verifiedAgents/{uid}).
        // All three writes happen together (all or nothing).
        function approveVerification(uid) {
            const updates = {};
            updates["users/" + uid + "/verified"] = true;
            updates["users/" + uid + "/verification/status"] = "approved";
            updates["verifiedAgents/" + uid] = true;

            db.ref().update(updates)
                .catch((err) => alert("Failed to approve: " + err.message));
        }

        function rejectVerification(uid) {
            const updates = {};
            updates["users/" + uid + "/verified"] = false;
            updates["users/" + uid + "/verification/status"] = "rejected";
            updates["verifiedAgents/" + uid] = null;

            db.ref().update(updates)
                .catch((err) => alert("Failed to reject: " + err.message));
        }

        // Manual badge control from the All Users tab (give or remove).
        function setAgentBadge(uid, makeVerified, btn) {
            const question = makeVerified
                ? "Give this agent the verified badge?"
                : "Remove this agent's verified badge?";
            if (!confirm(question)) return;

            btn.disabled = true;

            const updates = {};
            updates["users/" + uid + "/verified"] = makeVerified;
            updates["verifiedAgents/" + uid] = makeVerified ? true : null;

            db.ref().update(updates)
                .catch((err) => {
                    alert("Failed to update badge: " + err.message);
                    btn.disabled = false;
                });
        }

        function renderUsersTable(users) {
            const tableBody = document.getElementById("usersTableBody");
            tableBody.innerHTML = "";
            let count = 0;

            Object.keys(users).forEach((uid) => {
                const user = users[uid];
                count++;

                const row = document.createElement("tr");
                const isAgent = isAgentRole(user.role);
                const roleClass = isAgent ? "landlord" : "student";
                const isVerified = user.verified === true;

                row.innerHTML = `
                    <td>${esc(user.fullName || "Unnamed")}</td>
                    <td><span class="role-tag ${roleClass}">${esc(roleDisplayLabel(user.role))}</span></td>
                    <td>${isVerified ? "Yes" : "No"}</td>
                    <td class="js-badge-cell"></td>
                `;

                // Badge button only makes sense for agents
                if (isAgent) {
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "btn-verify-toggle " + (isVerified ? "remove" : "give");
                    btn.textContent = isVerified ? "Remove badge" : "Verify";
                    btn.addEventListener("click", () => setAgentBadge(uid, !isVerified, btn));
                    row.querySelector(".js-badge-cell").appendChild(btn);
                } else {
                    row.querySelector(".js-badge-cell").textContent = "—";
                }

                tableBody.appendChild(row);
            });

            if (count === 0) {
                tableBody.innerHTML = `<tr><td colspan="4" class="empty-note">No users found.</td></tr>`;
            }

            document.getElementById("statUsers").textContent = count;
        }

        // ============================================
        // PAYMENT / UNLOCK REQUESTS
        //
        // Approving here is the ONLY thing that writes to unlocks/{uid}/{listingId},
        // which is what reveals an agent's phone/address to a student.
        // Check the Paystack reference in your real Paystack dashboard first.
        // ============================================
        function loadPaymentRequests() {
            db.ref("paymentRequests").on("value", (snap) => {
                const paymentList = document.getElementById("paymentList");
                paymentList.innerHTML = "";
                let count = 0;

                const requests = snap.exists() ? snap.val() : {};

                // Count how many times each Paystack reference was used
                const refCount = {};
                Object.keys(requests).forEach((id) => {
                    const ref = requests[id].paystackRef;
                    if (ref) refCount[ref] = (refCount[ref] || 0) + 1;
                });

                Object.keys(requests).forEach((id) => {
                    const request = requests[id];
                    if (request.status === "pending") {
                        count++;
                        const timesUsed = request.paystackRef ? refCount[request.paystackRef] : 0;
                        paymentList.appendChild(buildPaymentCard(id, request, timesUsed));
                    }
                });

                if (count === 0) paymentList.innerHTML = `<p class="empty-note">No payment requests waiting for review.</p>`;

                document.getElementById("tabCountPayments").textContent = count;
                document.getElementById("statPayments").textContent = count;
            }, onListenError);
        }

        function buildPaymentCard(id, request, timesUsed) {
            const card = document.createElement("div");
            card.className = "review-card payment-request-card";

            const dupWarning = timesUsed > 1
                ? `<div class="meta-line" style="color:#dc2626; font-weight:600;">WARNING: this Paystack reference appears on ${timesUsed} requests. Check before approving.</div>`
                : "";

            card.innerHTML = `
                <div class="review-info">
                    <h4>${esc(request.studentName || "Student")}</h4>
                    <div class="meta-line">Listing ID: ${esc(request.listingId || "unknown")}</div>
                    <div class="meta-line amount">₦${request.amount ? Number(request.amount).toLocaleString() : "0"}</div>
                    <div class="meta-line ref">Paystack ref: ${esc(request.paystackRef || "not recorded")}</div>
                    ${dupWarning}
                </div>
                <div class="review-actions">
                    <button class="btn-approve">Approve</button>
                    <button class="btn-reject">Reject</button>
                </div>
            `;
            const approveBtn = card.querySelector(".btn-approve");
            const rejectBtn = card.querySelector(".btn-reject");

            approveBtn.addEventListener("click", () => approvePaymentRequest(id, request, approveBtn, rejectBtn));
            rejectBtn.addEventListener("click", () => rejectPaymentRequest(id, request, approveBtn, rejectBtn));
            return card;
        }

        function approvePaymentRequest(id, request, approveBtn, rejectBtn) {
            const isPack = request.type === "credits";
            const question = isPack
                ? "Confirm you've checked this payment in the real Paystack dashboard and it's genuine. This will add 50 credits to the student."
                : "Confirm you've checked this payment in the real Paystack dashboard and it's genuine. This will unlock the contact.";
            if (!confirm(question)) {
                return;
            }

            approveBtn.disabled = true;
            rejectBtn.disabled = true;

            const updates = {};
            updates["paymentRequests/" + id + "/status"] = "approved";

            function send() {
                db.ref().update(updates)
                    .catch((err) => {
                        alert("Failed to approve payment: " + err.message);
                        approveBtn.disabled = false;
                        rejectBtn.disabled = false;
                    });
            }

            if (isPack && request.studentId) {
                const sid = request.studentId;
                const now = Date.now();
                db.ref("users/" + sid).once("value").then((snap) => {
                    const u = snap.val() || {};
                    const stillValid = typeof u.credits === "number" && u.creditsExpiresAt > now;
                    const base = stillValid ? u.credits : 0;
                    updates["users/" + sid + "/credits"] = base + 50;
                    updates["users/" + sid + "/creditsExpiresAt"] = now + (60 * 24 * 60 * 60 * 1000);
                    if (request.listingId) {
                        updates["unlockRequests/" + sid + "/" + request.listingId] = null;
                    }
                    send();
                }).catch((err) => {
                    alert("Failed to approve payment: " + err.message);
                    approveBtn.disabled = false;
                    rejectBtn.disabled = false;
                });
                return;
            }

            if (request.studentId && request.listingId) {
                updates["unlocks/" + request.studentId + "/" + request.listingId] = true;
                updates["unlockRequests/" + request.studentId + "/" + request.listingId] = null;
            }
            send();
        }

        function rejectPaymentRequest(id, request, approveBtn, rejectBtn) {
            if (!confirm("Reject this payment request? The student will need to try again or contact support.")) {
                return;
            }

            approveBtn.disabled = true;
            rejectBtn.disabled = true;

            const updates = {};
            updates["paymentRequests/" + id + "/status"] = "rejected";

            if (request.studentId && request.listingId) {
                updates["unlockRequests/" + request.studentId + "/" + request.listingId] = null;
            }

            db.ref().update(updates)
                .catch((err) => {
                    alert("Failed to reject payment: " + err.message);
                    approveBtn.disabled = false;
                    rejectBtn.disabled = false;
                });
        }
    