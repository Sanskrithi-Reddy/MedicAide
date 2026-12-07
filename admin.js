// admin.js
// Admin page: an administrator can verify doctors and give them a doctor ID.
// Only accounts listed in the "admins" collection (added by hand in the
// Firebase console) can use it. The Firestore rules check this too.

import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { collection, query, where, getDocs, getDoc, doc, updateDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const $ = selector => document.querySelector(selector);

let doctors = [];   // every doctor account, loaded from Firestore


// ---------------------------------------------------------
// SMALL HELPERS
// ---------------------------------------------------------

// Shows a small message at the bottom right for a few seconds
let toastTimer = null;

function showToast(message) {

  let toast = $(".toast");

  if (toast === null) {
    toast = document.createElement("div");
    toast.className = "toast";
    toast.setAttribute("role", "status");
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.classList.add("show");

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
  }, 4000);
}

// Shows one of: "signin", "dashboard", "message" and hides the others
function show(sectionId) {
  for (const id of ["signin", "dashboard", "message"]) {
    $("#" + id).hidden = (id !== sectionId);
  }
}

function showMessage(text) {
  $("#message").textContent = text;
  show("message");
}

// Makes a table cell. textContent is used on purpose, so names typed by
// users can never run as HTML.
function cell(text) {
  const td = document.createElement("td");
  td.textContent = text;
  return td;
}

// The next unused doctor ID (highest existing number + 1)
function nextDoctorId() {

  let highest = 1;

  for (const d of doctors) {
    if (Number.isInteger(d.doctorId) && d.doctorId > highest) {
      highest = d.doctorId;
    }
  }

  return highest + 1;
}


// ---------------------------------------------------------
// LOGIN
// ---------------------------------------------------------

$("#signin").addEventListener("submit", async event => {

  event.preventDefault();
  $("#signin-error").textContent = "";

  try {
    await signInWithEmailAndPassword(auth, $("#email").value.trim(), $("#password").value);
  } catch (error) {
    console.error("Admin sign in error:", error);
    $("#signin-error").textContent = "Could not sign in. Check your email and password.";
  }
});

$("#logout").addEventListener("click", async event => {
  event.preventDefault();
  await signOut(auth);
});

// Runs when someone logs in or out
onAuthStateChanged(auth, async user => {

  if (!user) {
    $("#who").textContent = "";
    $("#logout").hidden = true;
    show("signin");
    return;
  }

  $("#who").textContent = user.email;
  $("#logout").hidden = false;

  // Is this person an administrator? (a document in "admins" with their user ID)
  let isAdmin = false;

  try {
    const snap = await getDoc(doc(db, "admins", user.uid));
    isAdmin = snap.exists();
  } catch (error) {
    console.error("Could not check admin status:", error);
  }

  if (!isAdmin) {
    showMessage("This page is only for administrators.");
    return;
  }

  show("dashboard");
  await loadDoctors();
});


// ---------------------------------------------------------
// DOCTOR LIST
// ---------------------------------------------------------

async function loadDoctors() {

  try {

    const snapshot = await getDocs(
      query(collection(db, "users"), where("role", "==", "doctor"))
    );

    doctors = snapshot.docs.map(d => ({ ...d.data(), uid: d.id }));

    drawDoctors();

  } catch (error) {

    console.error("Could not load doctors:", error);
    showMessage("Could not load the doctors. Check the Firestore rules.");
  }
}

function drawDoctors() {

  // waiting doctors first, then verified ones, each group A to Z
  const rows = [...doctors].sort((a, b) => {

    const aDone = a.verified === true ? 1 : 0;
    const bDone = b.verified === true ? 1 : 0;

    if (aDone !== bDone) {
      return aDone - bDone;
    }

    return String(a.name || "").localeCompare(String(b.name || ""));
  });

  const waiting = rows.filter(d => d.verified !== true).length;

  $("#summary").textContent =
    waiting + " waiting for verification, " + (rows.length - waiting) + " verified";

  const body = $("#doctor-rows");
  body.textContent = "";

  if (rows.length === 0) {
    const tr = document.createElement("tr");
    const td = cell("No doctors have signed up yet.");
    td.colSpan = 6;
    td.className = "empty";
    tr.appendChild(td);
    body.appendChild(tr);
    return;
  }

  for (const d of rows) {

    const tr = document.createElement("tr");

    // status label
    const statusCell = document.createElement("td");
    const tag = document.createElement("span");
    tag.className = d.verified === true ? "tag" : "tag warn";
    tag.textContent = d.verified === true ? "Verified" : "Waiting";
    statusCell.appendChild(tag);

    // verify / revoke button
    const actionCell = document.createElement("td");
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.uid = d.uid;

    if (d.verified === true && Number.isInteger(d.doctorId)) {
      button.className = "btn alt sm";
      button.dataset.action = "revoke";
      button.textContent = "Remove verification";
    } else {
      button.className = "btn sm";
      button.dataset.action = "verify";
      button.textContent = d.verified === true ? "Assign ID" : "Verify";
    }

    actionCell.appendChild(button);

    tr.appendChild(cell(d.name || "(no name)"));
    tr.appendChild(cell(d.email || ""));
    tr.appendChild(cell(d.licence || "-"));
    tr.appendChild(statusCell);
    tr.appendChild(cell(Number.isInteger(d.doctorId) ? String(d.doctorId) : "-"));
    tr.appendChild(actionCell);

    body.appendChild(tr);
  }
}


// ---------------------------------------------------------
// VERIFY / REMOVE VERIFICATION
// ---------------------------------------------------------

async function setVerified(doctor, makeVerified) {

  const name = doctor.name || "This doctor";
  const changes = { verified: makeVerified };

  if (makeVerified) {
  const isMeera = doctor.uid === "WMrZjK8Ns3ZrMZSiBBBcg5SkP812";

  changes.doctorId = Number.isInteger(doctor.doctorId)
    ? doctor.doctorId
    : isMeera ? 1 : nextDoctorId();
}

  // 1. the private account record
  try {
    await updateDoc(doc(db, "users", doctor.uid), changes);
  } catch (error) {
    console.error("Could not update the doctor:", error);
    showToast("Could not update " + name + ". Check the Firestore rules.");
    return;
  }

  // 2. the public profile that patients search (only if the doctor has saved one)
  try {

    const publicRef = doc(db, "doctors", doctor.uid);
    const snap = await getDoc(publicRef);

    if (snap.exists()) {
      await updateDoc(publicRef, changes);
    }

  } catch (error) {
    console.error("Could not update the public profile:", error);
    showToast("Saved, but the public profile was not updated. The doctor can open their dashboard to sync it.");
    return;
  }

  if (makeVerified) {
    showToast(name + " is verified (doctor ID " + changes.doctorId + ").");
  } else {
    showToast(name + " is no longer verified.");
  }
}

// clicks on the Verify / Remove verification buttons
$("#doctor-rows").addEventListener("click", async event => {

  const button = event.target;
  const action = button.dataset.action;

  if (!action) {
    return;
  }

  const doctor = doctors.find(d => d.uid === button.dataset.uid);

  if (!doctor) {
    return;
  }

  if (action === "revoke") {
    const sure = confirm(
      "Remove verification for " + (doctor.name || "this doctor") +
      "? They will no longer appear in patient search."
    );

    if (!sure) {
      return;
    }
  }

  button.disabled = true;

  await setVerified(doctor, action === "verify");
  await loadDoctors();
});
