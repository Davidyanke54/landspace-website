const msg = document.getElementById("msg");

document.getElementById("googleBtn").addEventListener("click", () => {
  const provider = new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  msg.textContent = "Opening Google...";

  firebase.auth().signInWithPopup(provider)
    .then((result) =>
      firebase.database().ref("admins/" + result.user.uid).once("value"))
    .then((snap) => {
      if (snap.exists()) {
        window.location.href = "admin.html";
        return;
      }
      msg.textContent = "This account is not an admin.";
      return firebase.auth().signOut();
    })
    .catch((err) => {
      msg.textContent = "Sign-in failed: " + (err.code || err.message);
    });
});
