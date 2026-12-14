// Handles the homepage search form.
// When a student picks an area and hits Search, we send them to the
// browse page with the chosen area attached as a URL parameter.
// The browse page reads this parameter and filters listings accordingly.
//
// NOTE: This script is shared across multiple pages (e.g. index.html and
// studentdashboard.html). Not every page has a #searchForm element, so we
// check it exists first — this prevents "Cannot read properties of null"
// errors on pages that don't have this form.

const searchForm = document.getElementById('searchForm');

if (searchForm) {
    searchForm.addEventListener('submit', function (e) {
        e.preventDefault();

        const area = document.getElementById('areaSelect').value;

        if (!area) {
            alert('Please select an area first.');
            return;
        }

        // The homepage uses small letters (sabo); the browse page uses Sabo
        const areaName = area.charAt(0).toUpperCase() + area.slice(1).toLowerCase();

        window.location.href = `browse.html?area=${encodeURIComponent(areaName)}`;
    });
}
