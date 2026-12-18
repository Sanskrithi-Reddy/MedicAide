// admin.js
// Admin page: an administrator can verify doctors and give them a doctor ID.
// Only accounts with the "admin" role can use it. The Java backend checks this too.

import { api, getToken, setToken, clearToken } from "./api.js";

const $ = selector => document.querySelector(selector);

let doctors = [];   // every doctor account, loaded from the server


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


// ---------------------------------------------------------
// LOGIN
// ---------------------------------------------------------

$("#signin").addEventListener("submit", async event => {

  event.preventDefault();
  $("#signin-error").textContent = "";

  try {

    const result = await api("/auth/login", {
      method: "POST",
      body: { email: $("#email").value.trim(), password: $("#password").value }
    });

    setToken(result.token);
    await start();

  } catch (error) {
    $("#signin-error").textContent = error.message;
  }
});

$("#logout").addEventListener("click", async event => {
  event.preventDefault();
  clearToken();
  await start();
});

// Decides what to show: sign in form, "administrators only", or the doctor list
async function start() {

  if (!getToken()) {
    $("#who").textContent = "";
    $("#logout").hidden = true;
    show("signin");
    return;
  }

  let user;

  try {
    user = await api("/me");
  } catch (error) {
    clearToken();
    show("signin");
    return;
  }

  $("#who").textContent = user.email;
  $("#logout").hidden = false;

  if (user.role !== "admin") {
    showMessage("This page is only for administrators.");
    return;
  }

  show("dashboard");
  await loadDoctors();
}

// ---------------------------------------------------------
// DOCTOR LIST
// ---------------------------------------------------------

async function loadDoctors() {

  try {

    doctors = await api("/admin/doctors");
    drawDoctors();

  } catch (error) {

    console.error("Could not load doctors:", error);
    showMessage("Could not load the doctors. " + error.message);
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

    if (d.verified === true) {
      button.className = "btn alt sm";
      button.dataset.action = "revoke";
      button.textContent = "Remove verification";
    } else {
      button.className = "btn sm";
      button.dataset.action = "verify";
      button.textContent = "Verify";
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

  try {

    // the server gives the doctor the next free doctor ID when verifying
    const updated = await api("/admin/doctors/" + doctor.uid + "/verification", {
      method: "PUT",
      body: { verified: makeVerified }
    });

    if (makeVerified) {
      showToast(name + " is verified (doctor ID " + updated.doctorId + ").");
    } else {
      showToast(name + " is no longer verified.");
    }

  } catch (error) {

    console.error("Could not update the doctor:", error);
    showToast("Could not update " + name + ". " + error.message);
  }
}

// clicks on the Verify / Remove verification buttons
$("#doctor-rows").addEventListener("click", async event => {

  const button = event.target.closest("button[data-action]");

  if (!button) {
    return;   // the click was not on a button
  }

  const action = button.dataset.action;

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

// show the right screen when the page opens
start();
