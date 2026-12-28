// Handles the homepage search form.
// When a student picks an area and hits Search, we send them to the
// student dashboard with the chosen area attached as a URL parameter.
// dashboard.js reads this parameter on load and pre-selects that area.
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

        // Redirect to the real student dashboard file with the area as a query parameter
        window.location.href = `studentdashboard.html?area=${area}`;
    });
}