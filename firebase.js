
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import { getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import { getStorage } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyDHUdQdPwoxdgcRrVt22qGkoRZGqxg8A0g",
  authDomain: "medicaide-304b5.firebaseapp.com",
  projectId: "medicaide-304b5",
  storageBucket: "medicaide-304b5.firebasestorage.app",
  messagingSenderId: "621923666743",
  appId: "1:621923666743:web:7350aeb4ac4dbea4c768b2"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

console.log("MedicAide Firebase connected!");
