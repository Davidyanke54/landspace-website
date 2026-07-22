// ============================================
// POST LISTING — landlord form submission
// Uploads photo/video to Cloudinary. Public listing info goes
// to "listings/{id}", while phone + address go to a SEPARATE
// locked node "listingSecrets/{id}" that students can only
// read after unlocking (paying) via Firebase rules.
// ============================================

const CLOUDINARY_CLOUD_NAME = "n1p8w6ol";
const CLOUDINARY_UPLOAD_PRESET = "landspace_uploads";

const postListingForm = document.getElementById("postListingForm");
const submitBtn = document.getElementById("submitBtn");
const formStatus = document.getElementById("formStatus");

const mediaFileInput = document.getElementById("mediaFileInput");
const uploadBoxText = document.getElementById("uploadBoxText");
const uploadStatus = document.getElementById("uploadStatus");
const uploadPreview = document.getElementById("uploadPreview");

let uploadedMediaUrl = null;

firebase.auth().onAuthStateChanged((user) => {
    if (!user) {
        window.location.href = "login.html";
    }
});

mediaFileInput.addEventListener("change", function () {
    const file = mediaFileInput.files[0];
    if (!file) return;

    uploadedMediaUrl = null;
    uploadStatus.style.display = "block";
    uploadStatus.textContent = "Uploading... please wait.";
    uploadStatus.style.color = "#2563eb";

    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

    const resourceType = file.type.startsWith("video") ? "video" : "image";
    const uploadUrl = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/${resourceType}/upload`;

    fetch(uploadUrl, { method: "POST", body: formData })
        .then((response) => response.json())
        .then((data) => {
            if (data.secure_url) {
                uploadedMediaUrl = data.secure_url;
                uploadStatus.textContent = "Upload successful!";
                uploadStatus.style.color = "#166534";
                uploadBoxText.textContent = "Tap to choose a different file";

                uploadPreview.innerHTML = "";
                uploadPreview.style.display = "block";
                if (resourceType === "video") {
                    const videoEl = document.createElement("video");
                    videoEl.src = uploadedMediaUrl;
                    videoEl.controls = true;
                    uploadPreview.appendChild(videoEl);
                } else {
                    const imgEl = document.createElement("img");
                    imgEl.src = uploadedMediaUrl;
                    uploadPreview.appendChild(imgEl);
                }
            } else {
                uploadStatus.textContent = "Upload failed. Please try again.";
                uploadStatus.style.color = "#dc2626";
                console.error("Cloudinary upload error:", data);
            }
        })
        .catch((error) => {
            uploadStatus.textContent = "Upload failed. Please check your connection and try again.";
            uploadStatus.style.color = "#dc2626";
            console.error("Upload error:", error);
        });
});

if (postListingForm) {
    postListingForm.addEventListener("submit", function (e) {
        e.preventDefault();

        const currentUser = firebase.auth().currentUser;
        if (!currentUser) {
            showStatus("You must be logged in as a landlord to post a listing.", "error");
            return;
        }

        const title = document.getElementById("listingTitle").value.trim();
        const area = document.getElementById("listingArea").value;
        const address = document.getElementById("listingAddress").value.trim();
        const description = document.getElementById("listingDescription").value.trim();
        const price = document.getElementById("listingPrice").value;
        const phone = document.getElementById("listingPhone").value.trim();

        if (!title || !area || !address || !description || !price || !phone) {
            showStatus("Please fill in all fields.", "error");
            return;
        }

        if (!uploadedMediaUrl) {
            showStatus("Please upload a photo or video before posting.", "error");
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = "Posting...";

        // PUBLIC listing data only — no phone or address here anymore
        const newListing = {
            title: title,
            area: area,
            description: description,
            price: Number(price),
            imageUrl: uploadedMediaUrl,
            landlordId: currentUser.uid,
            createdAt: Date.now()
        };

        const newListingRef = db.ref("listings").push();

        newListingRef.set(newListing)
            .then(() => {
                // PRIVATE data — saved separately, only readable after unlock
                return db.ref("listingSecrets/" + newListingRef.key).set({
                    landlordPhone: phone,
                    address: address
                });
            })
            .then(() => {
                showStatus("Listing posted successfully! Redirecting to your dashboard...", "success");
                postListingForm.reset();
                uploadedMediaUrl = null;
                uploadPreview.style.display = "none";
                uploadPreview.innerHTML = "";
                uploadStatus.style.display = "none";
                uploadBoxText.textContent = "Tap to choose a photo or video from your gallery";

                setTimeout(() => {
                    window.location.href = "landlorddashboard.html";
                }, 1200);
            })
            .catch((error) => {
                console.error("Error posting listing:", error);
                showStatus("Something went wrong. Please try again.", "error");
            })
            .finally(() => {
                submitBtn.disabled = false;
                submitBtn.textContent = "Post Listing";
            });
    });
}

function showStatus(message, type) {
    if (!formStatus) return;
    formStatus.textContent = message;
    formStatus.className = `form-status ${type}`;
}