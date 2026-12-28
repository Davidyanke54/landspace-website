document.querySelector('[data-ls="1"]').addEventListener("click", function (event) {
  var r = (function (event) {
filterResults()
  }).call(this, event);
  if (r === false) event.preventDefault();
});
document.querySelector('[data-ls="2"]').addEventListener("click", function (event) {
  var r = (function (event) {
closePayModal()
  }).call(this, event);
  if (r === false) event.preventDefault();
});
document.querySelector('[data-ls="3"]').addEventListener("click", function (event) {
  var r = (function (event) {
closeReviewModal()
  }).call(this, event);
  if (r === false) event.preventDefault();
});
