// ============================================
// POST LISTING PAGE — agent posts a home with photos + video
// ============================================

const CLOUD_NAME = "YOUR_CLOUD_NAME";        // CHANGE THIS
const UPLOAD_PRESET = "YOUR_UNSIGNED_PRESET"; // CHANGE THIS

const MAX_PHOTOS = 6;
const ALLOWED_ROLES = ["agent", "landlord"];

const submitBtn = document.getElementById("submitBtn");
const statusEl = document.getElementById("status");
const photosInput = document.getElementById("photos");
const videoInput = document.getElementById("video");
const previews = document.getElementById("previews");

let currentUser = null;
let currentProfile = null;

function setStatus(text, type) {
    statusEl.textContent = text;
    statusEl.className = "status" + (type ? " " + type : "");
}

// ---------- WHO IS LOGGED IN ----------
submitBtn.disabled = true;

firebase.auth().onAuthStateChanged((user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }
    currentUser = user;

    db.ref("users/" + user.uid).once("value")
        .then((snap) => {
            const profile = snap.val();
            if (!profile) {
                setStatus("Could not load your account. Refresh and try again.", "error");
                return;
            }
            const role = String(profile.role || "").toLowerCase();
            if (!ALLOWED_ROLES.includes(role)) {
                window.location.href = "studentdashboard.html";
                return;
            }
            currentProfile = profile;
            submitBtn.disabled = false;
        })
        .catch((err) => {
            console.error(err);
            setStatus("Could not check your account. Check your connection.", "error");
        });
});

// ---------- PHOTO PREVIEWS ----------
photosInput.addEventListener("change", () => {
    previews.innerHTML = "";
    const files = Array.from(photosInput.files);
    if (files.length > MAX_PHOTOS) {
        setStatus("You can only add up to " + MAX_PHOTOS + " photos.", "error");
        photosInput.value = "";
        return;
    }
    setStatus("");
    files.forEach((f) => {
        const img = document.createElement("img");
        img.src = URL.createObjectURL(f);
        previews.appendChild(img);
    });
});

// ---------- CLOUDINARY UPLOAD ----------
function uploadToCloudinary(file, type) {
    const form = new FormData();
    form.append("file", file);
    form.append("upload_preset", UPLOAD_PRESET);

    return fetch("https://api.cloudinary.com/v1_1/" + CLOUD_NAME + "/" + type + "/upload", {
        method: "POST",
        body: form
    })
        .then((res) => res.json())
        .then((data) => {
            if (!data.secure_url) {
                throw new Error((data.error && data.error.message) || "Upload failed");
            }
            return data.secure_url;
        });
}

// ---------- SUBMIT ----------
submitBtn.addEventListener("click", async () => {
    if (!currentUser || !currentProfile) return;

    const title = document.getElementById("title").value.trim();
    const area = document.getElementById("area").value.trim();
    const price = Number(document.getElementById("price").value);
    const description = document.getElementById("description").value.trim();
    const phone = document.getElementById("phone").value.trim();
    const address = document.getElementById("address").value.trim();
    const photoFiles = Array.from(photosInput.files);
    const videoFile = videoInput.files[0] || null;

    if (!title || !area || !description || !phone || !address) {
        setStatus("Please fill in every field.", "error");
        return;
    }
    if (!price || price <= 0) {
        setStatus("Enter a valid price.", "error");
        return;
    }
    if (photoFiles.length === 0) {
        setStatus("Add at least one photo.", "error");
        return;
    }
    if (photoFiles.length > MAX_PHOTOS) {
        setStatus("You can only add up to " + MAX_PHOTOS + " photos.", "error");
        return;
    }

    submitBtn.disabled = true;

    try {
        setStatus("Uploading photos...");
        const photoUrls = [];
        for (let i = 0; i < photoFiles.length; i++) {
            setStatus("Uploading photo " + (i + 1) + " of " + photoFiles.length + "...");
            photoUrls.push(await uploadToCloudinary(photoFiles[i], "image"));
        }

        let videoUrl = null;
        if (videoFile) {
            setStatus("Uploading video...");
            videoUrl = await uploadToCloudinary(videoFile, "video");
        }

        setStatus("Saving your listing...");
        const listingId = db.ref("listings").push().key;

        const listing = {
            title: title,
            area: area,
            price: price,
            description: description,
            photos: photoUrls,
            photoUrl: photoUrls[0],
            landlordId: currentUser.uid,
            status: "active",
            createdAt: firebase.database.ServerValue.TIMESTAMP
        };
        if (videoUrl) listing.videoUrl = videoUrl;

        await db.ref("listings/" + listingId).set(listing);

        await db.ref("listingSecrets/" + listingId).set({
            phone: phone,
            address: address,
            landlordId: currentUser.uid
        });

        setStatus("Listing posted! Taking you back...", "ok");
        setTimeout(() => {
            window.location.href = "agentdashboard.html";
        }, 1200);
    } catch (err) {
        console.error(err);
        setStatus("Something went wrong: " + err.message, "error");
        submitBtn.disabled = false;
    }
});
