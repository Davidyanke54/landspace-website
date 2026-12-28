// ============================================
// LANDSPACE — PUBLIC FEED & HOME PAGE (index.js)
// Handles public listing feeds, search/area filtering,
// and hides soft-deleted ('pending_deletion') properties.
// ============================================

const listingsGrid = document.getElementById("listingsGrid");
const searchInput = document.getElementById("searchInput");
const areaSelect = document.getElementById("areaSelect");

let allListings = [];

// ---------- INITIAL LOAD ----------
document.addEventListener("DOMContentLoaded", () => {
    fetchPublicListings();

    if (searchInput) {
        searchInput.addEventListener("input", filterAndRender);
    }
    if (areaSelect) {
        areaSelect.addEventListener("change", filterAndRender);
    }
});

// ---------- FETCH LISTINGS FROM FIREBASE ----------
function fetchPublicListings() {
    if (!listingsGrid) return;

    db.ref("listings")
        .once("value")
        .then((snapshot) => {
            allListings = [];
            snapshot.forEach((child) => {
                allListings.push({
                    id: child.key,
                    ...child.val()
                });
            });

            filterAndRender();
        })
        .catch((error) => {
            console.error("Error fetching listings:", error);
            listingsGrid.innerHTML = `<p style="color:#dc2626; text-align:center;">Could not load listings. Please try refreshing.</p>`;
        });
}

// ---------- FILTER & RENDER ----------
function filterAndRender() {
    if (!listingsGrid) return;

    const query = searchInput ? searchInput.value.toLowerCase().trim() : "";
    const selectedArea = areaSelect ? areaSelect.value : "";

    // 1. FILTER OUT SOFT-DELETED ITEMS ('pending_deletion')
    // 2. APPLY SEARCH & AREA FILTERS
    const visibleListings = allListings.filter((listing) => {
        // Exclude pending deletions immediately
        if (listing.status === "pending_deletion") {
            return false;
        }

        const matchesQuery =
            listing.title?.toLowerCase().includes(query) ||
            listing.description?.toLowerCase().includes(query) ||
            listing.area?.toLowerCase().includes(query);

        const matchesArea = selectedArea === "" || listing.area === selectedArea;

        return matchesQuery && matchesArea;
    });

    renderGrid(visibleListings);
}

// ---------- RENDER CARDS TO GRID ----------
function renderGrid(listings) {
    listingsGrid.innerHTML = "";

    if (listings.length === 0) {
        listingsGrid.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-house-circle-xmark"></i>
                <p>No available apartments found matching your criteria.</p>
            </div>
        `;
        return;
    }

    listings.forEach((listing) => {
        const card = document.createElement("div");
        card.className = "apartment-card";
        card.innerHTML = `
            <div class="card-img-holder">
                <img src="${listing.imageUrl || 'assets/placeholder.jpg'}" alt="${listing.title}">
            </div>
            <div class="card-body">
                <div class="card-tag">${listing.area || 'General'}</div>
                <div class="card-title">${listing.title}</div>
                <p class="card-text">${listing.description}</p>
                <div class="card-footer">
                    <div class="price-tag">
                        <div class="amount">₦${Number(listing.price).toLocaleString()}</div>
                        <div class="label">per year</div>
                    </div>
                    <a href="listing-details.html?id=${listing.id}" class="btn-primary">
                        View Details
                    </a>
                </div>
            </div>
        `;
        listingsGrid.appendChild(card);
    });
}