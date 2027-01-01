const database = (typeof db !== "undefined") ? db : firebase.database();

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

const id = new URLSearchParams(window.location.search).get("id");
const stateEl = document.getElementById("state");
const contentEl = document.getElementById("content");

function pick(obj, keys) {
  for (let i = 0; i < keys.length; i++) {
    if (obj[keys[i]] != null && obj[keys[i]] !== "") return obj[keys[i]];
  }
  return "";
}

function prettify(key) {
  return key.replace(/([A-Z])/g, " $1").replace(/[_-]/g, " ")
    .replace(/^./, function (c) { return c.toUpperCase(); });
}

function formatPrice(p) {
  if (p === "" || p == null) return "";
  const n = Number(String(p).replace(/[^0-9.]/g, ""));
  if (!isNaN(n) && n > 0) return "\u20A6" + n.toLocaleString("en-NG");
  return String(p);
}

function buildGallery(l) {
  const media = [];
  let photos = [];
  if (Array.isArray(l.photos)) photos = l.photos;
  else if (l.photos && typeof l.photos === "object") photos = Object.values(l.photos);
  photos.forEach(function (p) {
    const url = typeof p === "string" ? p : (p && p.url);
    if (url) media.push({ type: "photo", url: url });
  });
  if (!media.length) {
    const single = l.photoUrl || l.imageUrl;
    if (single) media.push({ type: "photo", url: single });
  }
  if (l.videoUrl) media.push({ type: "video", url: l.videoUrl });

  const gallery = document.getElementById("gallery");
  const thumbs = document.getElementById("thumbs");

  if (!media.length) {
    gallery.innerHTML = '<div style="padding:60px 10px;text-align:center;color:#64748b">No photos</div>';
    return;
  }

  function show(i) {
    const m = media[i];
    gallery.innerHTML = m.type === "video"
      ? '<video class="main-media" src="' + esc(m.url) + '" controls playsinline></video>'
      : '<img class="main-media" src="' + esc(m.url) + '" alt="">';
    Array.prototype.forEach.call(thumbs.children, function (t, idx) {
      t.classList.toggle("active", idx === i);
    });
  }

  thumbs.innerHTML = "";
  media.forEach(function (m, i) {
    let el;
    if (m.type === "video") {
      el = document.createElement("div");
      el.className = "vthumb";
      el.textContent = "Video";
    } else {
      el = document.createElement("img");
      el.src = m.url;
      el.loading = "lazy";
    }
    el.addEventListener("click", function () { show(i); });
    thumbs.appendChild(el);
  });
  show(0);
}

const HIDDEN = ["id", "title", "name", "description", "desc", "photos", "photoUrl", "imageUrl",
  "videoUrl", "videoThumb", "video", "createdAt", "updatedAt", "landlordId", "agentId", "uid",
  "price", "rent", "amount", "status", "approved", "phone", "address", "landlordPhone",
  "deleteRequested"];

function buildDetails(l) {
  const box = document.getElementById("details");
  let html = "";
  Object.keys(l).forEach(function (k) {
    const v = l[k];
    if (HIDDEN.indexOf(k) !== -1) return;
    if (v == null || v === "" || typeof v === "object") return;
    html += '<div class="row"><span>' + esc(prettify(k)) + '</span><span>' + esc(v) + '</span></div>';
  });
  box.innerHTML = html || '<div style="color:#64748b">No extra details.</div>';
}

function buildAgent(l) {
  const agentId = l.landlordId || l.agentId || l.uid;
  const box = document.getElementById("agent");
  if (!agentId) { box.textContent = "Agent info not available."; return; }
  database.ref("publicProfiles/" + agentId).once("value").then(function (s) {
    const u = s.val();
    const name = u && (u.fullName || u.username);
    const label = name || "Agent";
    box.textContent = label;
    database.ref("verifiedAgents/" + agentId).once("value").then(function (v) {
      if (v.val() === true) box.insertAdjacentHTML("beforeend", '<span title="Verified" aria-label="Verified" style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;margin-left:5px;border-radius:50%;background:#16a34a;color:#fff;font-size:11px;font-weight:700;vertical-align:middle;">✓</span>');
    }).catch(function () {});
  }).catch(function () { box.textContent = "Agent"; });
}

function buildContact() {
  const box = document.getElementById("contact");
  database.ref("listingSecrets/" + id).once("value").then(function (s) {
    const d = s.val();
    if (!d) { box.innerHTML = '<div class="locked">Contact details are not available yet.</div>'; return; }
    let html = "";
    if (d.address) html += '<div class="row"><span>Address</span><span>' + esc(d.address) + '</span></div>';
    if ((d.landlordPhone || d.phone)) {
      html += '<div class="row"><span>Phone</span><span>' + esc((d.landlordPhone || d.phone)) + '</span></div>';
      html += '<a class="btn" href="tel:' + esc((d.landlordPhone || d.phone)) + '">Call agent</a>';
    }
    box.innerHTML = html || '<div class="locked">Contact details are not available yet.</div>';
  }).catch(function () {
    box.innerHTML = '<div class="locked">Contact details and address are locked. Unlock access to view them.</div>';
  });
}

function loadListing(user) {
  if (!id) { stateEl.textContent = "No listing selected."; return; }
  database.ref("listings/" + id).once("value").then(function (snap) {
    const l = snap.val();
    if (!l || (l.status === "pending" && l.landlordId !== user.uid)) {
      stateEl.textContent = "This listing was not found or is no longer available.";
      return;
    }
    document.title = (l.title || "Listing") + " | LandSpace";
    document.getElementById("title").textContent = l.title || l.name || "Listing";
    document.getElementById("price").textContent = formatPrice(pick(l, ["price", "rent", "amount"]));
    const desc = l.description || l.desc;
    if (desc) {
      document.getElementById("descCard").style.display = "block";
      document.getElementById("desc").textContent = desc;
    }
    buildGallery(l);
    buildDetails(l);
    buildAgent(l);
    buildContact();
    stateEl.style.display = "none";
    contentEl.style.display = "block";
  }).catch(function (err) {
    console.error(err);
    stateEl.textContent = "Could not load this listing. Please try again.";
  });
}

firebase.auth().onAuthStateChanged(function (user) {
  if (!user) { window.location.href = "login.html"; return; }
  loadListing(user);
});
