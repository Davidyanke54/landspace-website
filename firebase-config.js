// ============================================
// FIREBASE CONFIG — shared connection for LandSpace
// Uses the Firebase CDN (compat) SDKs — no build tools needed,
// works the same way as your other plain <script> files.
// ============================================

const firebaseConfig = {
  apiKey: "AIzaSyDagdYSf60EbBWIaZ3zlxJyq-RwUOX0kCQ",
  authDomain: "workers-id-658f7.firebaseapp.com",
  databaseURL: "https://workers-id-658f7-default-rtdb.firebaseio.com",
  projectId: "workers-id-658f7",
  storageBucket: "workers-id-658f7.firebasestorage.app",
  messagingSenderId: "664779982766",
  appId: "1:664779982766:web:8d3200a70412518a7f2a3f"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
if (firebase.appCheck) {
  try {
    firebase.appCheck().activate(new firebase.appCheck.ReCaptchaEnterpriseProvider('6Ld-FFAuAAAAAAYDkjocg6HeXhn_mACXw_6HV3vW'), true);
  } catch (e) { console.warn('App Check', e); }
}

// Reference to the Realtime Database — used across all LandSpace pages
const db = firebase.database();