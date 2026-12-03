
// ==========================================
// MEDICAIDE - MAIN JAVASCRIPT
// Firebase Auth + Firestore (appointments)
// Express + MongoDB API (prescriptions, records, AI)
// Cloudinary PDF Upload
// Patient and Doctor Dashboards
// ==========================================

import { auth, db } from "./firebase.js";
import { api } from "./api.js";
import { mountAI } from "./ai-panel.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  doc,
  setDoc,
  getDoc,
  serverTimestamp,
  collection,
  addDoc,
  getDocs,
  query,
  where,
  updateDoc,
  deleteDoc
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ==========================================
// 1. COMMON DATA
// ==========================================

const K = "mp_state";
const U = "mp_user";

const MEERA_UID = "WMrZjK8Ns3ZrMZSiBBBcg5SkP812";

const DOC = {
  id: 1,
  name: "Dr. Meera Iyer"
};

// Cloudinary configuration
const CLOUD_NAME = "p0cmqa1j";
const UPLOAD_PRESET = "medicaide_reports";

// Built-in doctors
const seed = () => ({
  doctors: [
    {
      id: 1,
      uid: MEERA_UID,
      name: "Dr. Meera Iyer",
      spec: "Cardiology",
      loc: "Adyar, Chennai",
      slots: ["10:30", "11:00", "11:30", "14:00"]
    },
    {
      id: 2,
      uid: null,
      name: "Dr. Karan Shah",
      spec: "Dermatology",
      loc: "T. Nagar, Chennai",
      slots: ["09:00", "09:30", "16:00"]
    },
    {
      id: 3,
      uid: null,
      name: "Dr. Anita Rao",
      spec: "Pediatrics",
      loc: "Anna Nagar, Chennai",
      slots: ["10:00", "12:00", "15:30"]
    }
  ],

  appts: [],

  records: [],

  visits: []
});

// ==========================================
// 2. HELPER FUNCTIONS
// ==========================================

const get = k => {
  try {
    return JSON.parse(localStorage.getItem(k));
  } catch {
    return null;
  }
};

const put = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch (error) {
    console.error(error);
  }
};

let S = get(K) || seed();

if (!S.doctors || !S.doctors.length) {
  S.doctors = seed().doctors;
}

S.doctors = seed().doctors.map(doctor => {
  const oldDoctor = S.doctors.find(d => d.id === doctor.id);

  return {
    ...doctor,
    ...(oldDoctor || {}),
    uid: doctor.uid
  };
});

if (!S.appts) S.appts = [];
if (!S.records) S.records = [];
if (!S.visits) S.visits = [];

const commit = () => put(K, S);

const me = () => get(U) || {
  role: "patient",
  name: "Asha Rao"
};

const $ = s => document.querySelector(s);

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;"
}[c]));

const iso = d =>
  new Date(d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);

const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return iso(d);
};

const fmt = d =>
  new Date(d + "T00:00").toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short"
  });

const byTime = (a, b) =>
  (a.date + a.time).localeCompare(b.date + b.time);

let tt;

const toast = message => {
  let t = $(".toast");

  if (!t) {
    t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", "status");
    document.body.append(t);
  }

  t.textContent = message;
  t.classList.add("show");

  clearTimeout(tt);

  tt = setTimeout(() => {
    t.classList.remove("show");
  }, 4000);
};

// Wait for Firebase login session
function waitForUser() {
  return new Promise(resolve => {
    const unsubscribe = onAuthStateChanged(auth, user => {
      unsubscribe();
      resolve(user);
    });
  });
}

// ==========================================
// 3. COMMON DASHBOARD FUNCTIONS
// ==========================================

const common = draw => {

  const logoutButton = $("#logout");
  const resetButton = $("#reset");

  if (logoutButton) {
    logoutButton.onclick = async () => {
      try {
        await signOut(auth);
        localStorage.removeItem(U);
        location.href = "login.html";
      } catch (error) {
        console.error(error);
        alert("Unable to log out. Please try again.");
      }
    };
  }

  if (resetButton) {
    resetButton.onclick = () => {
      if (confirm("Reset local demo data?")) {
        localStorage.removeItem(K);
        location.reload();
      }
    };
  }

  addEventListener("storage", e => {
    if (e.key === K) {
      S = get(K) || seed();
      draw();
    }
  });
};

// ==========================================
// 4. LOGIN AND REGISTRATION
// ==========================================

function login() {

  const form = $("form");

  form.addEventListener("submit", async e => {

    e.preventDefault();

    const isDoctor = $("#r-doctor").checked;
    const isSignup = $("#m-signup").checked;

    const email = $("#email").value.trim();
    const password = $("#password").value;

    const button = form.querySelector('button[type="submit"]');

    try {

      button.disabled = true;
      button.textContent = "Please wait...";

      // SIGN UP
      if (isSignup) {

        const name = $("#name").value.trim();

        if (!name) {
          throw new Error("Please enter your full name.");
        }

        let extraDetails = {};

        if (isDoctor) {

          const specialty = $("#specialty").value;
          const licence = $("#licence").value.trim();
          const clinic = $("#clinic").value.trim();

          if (!licence || !clinic) {
            throw new Error(
              "Please enter your medical licence number and clinic location."
            );
          }

          extraDetails = {
            specialty,
            licence,
            clinic,
            verified: false
          };
        }

        const result = await createUserWithEmailAndPassword(
          auth,
          email,
          password
        );

        await updateProfile(result.user, {
          displayName: name
        });

        await setDoc(doc(db, "users", result.user.uid), {

          uid: result.user.uid,
          name,
          email,

          role: isDoctor ? "doctor" : "patient",

          ...extraDetails,

          createdAt: serverTimestamp()

        });

        put(U, {
          uid: result.user.uid,
          name,
          role: isDoctor ? "doctor" : "patient"
        });

        alert("Registration successful!");

        location.href = isDoctor
          ? "doctor.html"
          : "patient.html";
      }

      // LOGIN
      else {

        const result = await signInWithEmailAndPassword(
          auth,
          email,
          password
        );

        const userDoc = await getDoc(
          doc(db, "users", result.user.uid)
        );

        if (!userDoc.exists()) {
          throw new Error("User profile not found in Firestore.");
        }

        const userData = userDoc.data();

        if (
          userData.role !== "patient" &&
          userData.role !== "doctor"
        ) {
          throw new Error("Invalid user role.");
        }

        put(U, {
          uid: result.user.uid,
          name: userData.name,
          role: userData.role
        });

        alert("Login successful!");

        location.href = userData.role === "doctor"
          ? "doctor.html"
          : "patient.html";
      }

    } catch (error) {

      console.error("Firebase error:", error);

      let message = error.message;

      if (error.code === "auth/email-already-in-use") {
        message = "This email is already registered. Please log in.";
      }

      else if (error.code === "auth/invalid-email") {
        message = "Please enter a valid email address.";
      }

      else if (error.code === "auth/weak-password") {
        message = "Password must contain at least 6 characters.";
      }

      else if (error.code === "auth/invalid-credential") {
        message = "Incorrect email or password.";
      }

      else if (error.code === "permission-denied") {
        message = "Firestore permission denied. Check your Firebase rules.";
      }

      alert(message);

    } finally {

      button.disabled = false;
      button.textContent = "Continue";

    }

  });
}

// ==========================================
// 5. PATIENT DASHBOARD
// ==========================================

async function patient() {

  const user = await waitForUser();

  if (!user) {
    location.href = "login.html";
    return;
  }

  const profileSnap = await getDoc(doc(db, "users", user.uid));

  if (!profileSnap.exists() || profileSnap.data().role !== "patient") {
    alert("Patient account required.");
    await signOut(auth);
    location.href = "login.html";
    return;
  }

  const profile = profileSnap.data();
  const name = profile.name || me().name;

  let move = null;
  const explained = {}; // AI explanations, keyed by prescription id

  $("#who").textContent = "Hi, " + name;

  const dt = $("#date");
  dt.value = dt.min = tomorrow();

  // LOAD APPOINTMENTS
  async function loadAppointments() {

    const q = query(
      collection(db, "appointments"),
      where("patientUid", "==", user.uid)
    );

    const snapshot = await getDocs(q);

    S.appts = snapshot.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));
  }

  // LOAD PRESCRIPTIONS AND RECORDS (MongoDB, through the Express API)
  async function loadMongoData() {
    const [visits, records] = await Promise.all([
      api.get("/visits/mine"),
      api.get("/records/mine")
    ]);
    S.visits = visits;
    S.records = records;
  }

  const mine = () =>
    S.appts
      .filter(a => a.patientUid === user.uid)
      .sort(byTime);

  // DISPLAY PATIENT DASHBOARD
  function draw() {

    if (move && !S.appts.some(a => a.id === move)) {
      move = null;
    }

    const m = S.appts.find(a => a.id === move);

    $("#banner").innerHTML = m
      ? `<div class="banner">
          <span>Pick a new time for your visit with ${esc(m.doctorName || m.doctor)}.</span>
          <button class="btn alt sm" data-stop>
            Keep original
          </button>
        </div>`
      : "";

    const sp = $("#spec").value;
    const lo = $("#loc").value.toLowerCase();
    const date = dt.value;

    const list = S.doctors.filter(d =>
      (sp === "Any" || d.spec === sp) &&
      d.loc.toLowerCase().includes(lo) &&
      (!move || d.id === m?.doctorId)
    );

    $("#docs").innerHTML = list.length
      ? list.map(d => `

          <article class="panel doc">

            <h3>${esc(d.name)}</h3>

            <small>
              ${esc(d.spec)} · ${esc(d.loc)}
            </small>

            <div class="slots">

              ${d.slots.map(t => {

                const alreadyBooked = S.appts.some(a =>
                  a.doctorId === d.id &&
                  a.date === date &&
                  a.time === t
                );

                const unavailable = !d.uid || alreadyBooked;

                return `
                  <button
                    class="slot"
                    data-d="${d.id}"
                    data-t="${t}"
                    ${unavailable ? "disabled" : ""}
                  >
                    ${t}
                  </button>
                `;

              }).join("")}

            </div>

            ${!d.uid
              ? "<small>Doctor registration pending</small>"
              : `<small>Showing ${fmt(date)}</small>`
            }

          </article>

        `).join("")

      : '<p class="empty">No doctors match. Try another specialty or location.</p>';

    // PATIENT APPOINTMENTS
    $("#appt-body").innerHTML = mine().map(a => `
      <tr>

        <td>${esc(a.doctorName || a.doctor)}</td>

        <td>${fmt(a.date)}, ${esc(a.time)}</td>

        <td class="row-actions">

          <button class="btn alt sm" data-move="${a.id}">
            Reschedule
          </button>

          <button class="btn alt sm" data-cancel="${a.id}">
            Cancel
          </button>

        </td>

      </tr>

    `).join("")

      || '<tr><td colspan="3" class="empty">No appointments yet. Pick a time above to book.</td></tr>';

    // PRESCRIPTIONS
    const vs = [...S.visits].reverse();

    $("#visits").innerHTML = vs.map(v => `

      <article class="panel rx">

        <h3>${esc(v.doctor)}</h3>

        <small>${fmt(v.date)}</small>

        <p>
          <strong>Diagnosis:</strong>
          ${esc(v.dx)}
        </p>

        <ul>
          <li>

            <span>
              ${esc(v.med)}
              <br>
              <small>${esc(v.note || "")}</small>
            </span>

            <span class="tag warn">
              Daily at ${esc(v.time)}
            </span>

          </li>
        </ul>

        <button class="btn alt sm" data-test="${esc(v.med)}">
          Test reminder
        </button>

        <button class="btn alt sm" data-explain="${esc(v._id)}">
          Explain in simple words (AI)
        </button>

        ${explained[v._id]
          ? `<div class="ai-out">${esc(explained[v._id])}</div>`
          : ""}

      </article>

    `).join("")

      || '<p class="empty">Your diagnosis and prescription will show here after a visit.</p>';

    // MEDICAL RECORDS WITH PDF LINKS
    $("#rec-body").innerHTML = S.records
      .map(r => `

        <tr>
          <td>
            ${
              r.url
                ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">View PDF</a>`
                : esc(r.name)
            }
          </td>

          <td>${esc(r.date)}</td>
        </tr>

      `).join("")

      || '<tr><td colspan="2" class="empty">No documents yet.</td></tr>';
  }

  // PATIENT BUTTON ACTIONS
  document.addEventListener("click", async e => {

    const b = e.target.closest("button");

    if (!b) return;

    const D = b.dataset;

    try {

      // BOOK OR RESCHEDULE
      // AI: EXPLAIN PRESCRIPTION
      if (D.explain) {

        b.disabled = true;
        toast("Asking the AI assistant...");

        try {
          const result = await api.post("/ai/explain", { visitId: D.explain });
          explained[D.explain] = result.explanation;
        } catch (aiError) {
          toast("AI error: " + aiError.message);
        }

        draw();
      }

      // BOOK OR RESCHEDULE
      else if (D.t) {

        const selectedDoctor = S.doctors.find(x => x.id == D.d);
        const date = dt.value;

        if (!selectedDoctor) return;

        if (!selectedDoctor.uid) {
          alert("This doctor's Firebase account is not connected yet.");
          return;
        }

        const alreadyBooked = S.appts.some(a =>
          a.doctorId === selectedDoctor.id &&
          a.date === date &&
          a.time === D.t &&
          a.id !== move
        );

        if (alreadyBooked) {
          alert("This time slot is already booked.");
          return;
        }

        if (move) {

          await updateDoc(
            doc(db, "appointments", move),
            {
              date,
              time: D.t
            }
          );

          move = null;

          toast("Appointment rescheduled successfully!");
        }

        else {

          await addDoc(
            collection(db, "appointments"),
            {

              patientUid: user.uid,
              patientName: name,

              doctorUid: selectedDoctor.uid,
              doctorId: selectedDoctor.id,

              doctor: selectedDoctor.name,
              doctorName: selectedDoctor.name,

              date,
              time: D.t,

              status: "booked",

              createdAt: serverTimestamp()

            }
          );

          toast("Appointment booked successfully!");
        }

        await loadAppointments();
        draw();
      }

      // RESCHEDULE
      else if (D.move) {

        move = D.move;
        draw();

        $("#find").scrollIntoView();
      }

      // CANCEL APPOINTMENT
      else if (D.cancel) {

        if (!confirm("Cancel this appointment?")) return;

        await deleteDoc(
          doc(db, "appointments", D.cancel)
        );

        await loadAppointments();
        draw();

        toast("Appointment cancelled successfully!");
      }

      // KEEP ORIGINAL
      else if ("stop" in D) {

        move = null;
        draw();
      }

      // TEST MEDICINE REMINDER
      else if (D.test) {

        toast("Time to take " + D.test);
      }

    } catch (error) {

      console.error("Appointment error:", error);

      if (error.code === "permission-denied") {
        alert(
          "Booking was rejected. Check Firebase doctor approval and rules."
        );
      } else {
        alert(
          "Unable to update appointment. Please check your internet connection and Firebase rules."
        );
      }
    }

  });

  // SEARCH FILTERS
  ["spec", "loc", "date"].forEach(i => {
    $("#" + i).addEventListener("input", draw);
  });

  // ==========================================
  // CLOUDINARY PDF UPLOAD
  // ==========================================

  const fileInput = $("#file");

  if (fileInput) {

    fileInput.addEventListener("change", async e => {

      const f = e.target.files[0];

      if (!f) return;

      if (f.type !== "application/pdf") {
        toast("Please select a PDF file.");
        e.target.value = "";
        return;
      }

      if (f.size > 10 * 1024 * 1024) {
        toast("PDF size must be below 10 MB.");
        e.target.value = "";
        return;
      }

      try {

        toast("Uploading report...");

        const formData = new FormData();

        formData.append("file", f);
        formData.append("upload_preset", UPLOAD_PRESET);

        const response = await fetch(
          `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/raw/upload`,
          {
            method: "POST",
            body: formData
          }
        );

        const result = await response.json();

        console.log("Cloudinary response:", result);

        if (!response.ok) {
          throw new Error(
            result.error?.message || "Cloudinary upload failed."
          );
        }

        if (!result.secure_url) {
          throw new Error("Cloudinary did not return a file URL.");
        }

        const saved = await api.post("/records", {
          name: f.name,
          url: result.secure_url,
          publicId: result.public_id
        });

        S.records.push(saved);

        draw();

        toast("Report uploaded successfully!");

      } catch (error) {

        console.error("Cloudinary upload error:", error);

        toast("Upload failed: " + error.message);

      } finally {

        e.target.value = "";

      }

    });

  }

  // ==========================================
  // MEDICINE REMINDERS
  // ==========================================

  let last = "";

  setInterval(() => {

    const n = new Date().toTimeString().slice(0, 5);

    if (n === last) return;

    last = n;

    S.visits
      .filter(v => v.time === n)
      .forEach(v => {
        toast("Time to take " + v.med);
      });

  }, 15000);

  common(draw);

  try {

    await loadAppointments();
    draw();

    await loadMongoData();
    draw();

    mountAI("patient", {
      onSpecialty: spec => {
        const sel = $("#spec");
        sel.value = [...sel.options].some(o => o.value === spec) ? spec : "Any";
        draw();
        $("#find").scrollIntoView();
      }
    });

  } catch (error) {

    console.error("Appointment loading error:", error);

    alert(
      "Could not load appointments from Firebase. Check your Firestore rules."
    );
  }
}

// ==========================================
// 6. DOCTOR DASHBOARD
// ==========================================

async function doctor() {

  const user = await waitForUser();

  if (!user) {
    location.href = "login.html";
    return;
  }

  let profileSnap;

  try {

    profileSnap = await getDoc(
      doc(db, "users", user.uid)
    );

  } catch (error) {

    console.error(error);
    alert("Unable to load doctor profile.");
    return;
  }

  if (!profileSnap.exists()) {
    alert("Doctor profile not found.");
    await signOut(auth);
    location.href = "login.html";
    return;
  }

  const profile = profileSnap.data();

  if (profile.role !== "doctor") {
    alert("This dashboard is only for doctor accounts.");
    location.href = "patient.html";
    return;
  }

  if (profile.verified !== true) {

    $("#sched").innerHTML = `
      <tr>
        <td colspan="3" class="empty">
          Your doctor account is awaiting verification.
          Please contact the administrator.
        </td>
      </tr>
    `;

    alert(
      "Your doctor account is not verified yet. You cannot access patient appointments."
    );

    common(() => {});
    return;
  }

  const doctorId = Number(
    profile.doctorId ??
    (user.uid === MEERA_UID ? 1 : null)
  );

  console.log("Logged-in UID:", user.uid);
  console.log("Firestore Profile:", profile);
  console.log("Doctor ID:", doctorId);

  if (!Number.isInteger(doctorId) || doctorId <= 0) {
    alert("Doctor ID is missing or invalid.");
    return;
  }

  const doctorName = profile.name || user.displayName || DOC.name;

  let doctorAppointments = [];

  // LOAD DOCTOR APPOINTMENTS
  async function loadDoctorAppointments() {

    const q = query(
      collection(db, "appointments"),
      where("doctorUid", "==", user.uid),
      where("doctorId", "==", doctorId)
    );

    const snapshot = await getDocs(q);

    doctorAppointments = snapshot.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));

    doctorAppointments.sort(byTime);

    console.log("Doctor appointments loaded:", doctorAppointments);
  }

  // PATIENT LIST: [uid, name] pairs taken from this doctor's appointments
  const sel = () => [
    ...new Map(
      doctorAppointments
        .filter(a => a.patientUid)
        .map(a => [a.patientUid, a.patientName || "Patient"])
    )
  ];

  // PATIENT HISTORY (MongoDB, through the Express API)
  let history = { visits: [], records: [] };

  async function loadHistory() {

    const uid = $("#hp").value;

    if (!uid) {
      history = { visits: [], records: [] };
      return;
    }

    const [visits, records] = await Promise.all([
      api.get("/visits/patient/" + encodeURIComponent(uid)),
      api.get("/records/patient/" + encodeURIComponent(uid))
    ]);

    history = { visits, records };
  }

  function fill(id) {

    const s = $(id);

    const cur = s.value;

    s.innerHTML = sel()
      .map(([uid, n]) => `<option value="${esc(uid)}">${esc(n)}</option>`)
      .join("");

    if (cur) s.value = cur;
  }

  // DISPLAY DOCTOR DASHBOARD
  function draw() {

    const rows = doctorAppointments;

    $("#sched").innerHTML = rows.map(a => `

      <tr>

        <td>${fmt(a.date)}, ${esc(a.time)}</td>

        <td>${esc(a.patientName || "Patient")}</td>

        <td>
          <button
            class="btn alt sm"
            data-p="${esc(a.patientUid || "")}"
          >
            Add diagnosis
          </button>
        </td>

      </tr>

    `).join("")

      || '<tr><td colspan="3" class="empty">No appointments booked with you yet.</td></tr>';

    fill("#pt");
    fill("#hp");

    const vs = [...history.visits].reverse();
    const rs = history.records;

    $("#hist").innerHTML = `

      <table>

        <thead>
          <tr>
            <th>Date</th>
            <th>Record</th>
            <th>Source</th>
          </tr>
        </thead>

        <tbody>

          ${
            vs.map(v => `

              <tr>
                <td>${fmt(v.date)}</td>
                <td>${esc(v.dx)} (${esc(v.med)})</td>
                <td>${esc(v.doctor)}</td>
              </tr>

            `).join("")
          }

          ${
            rs.map(r => `

              <tr>
                <td>${esc(r.date)}</td>

                <td>
                  ${
                    r.url
                      ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">View PDF</a>`
                      : esc(r.name)
                  }
                </td>

                <td>Uploaded by patient</td>
              </tr>

            `).join("")
          }

        </tbody>

      </table>

    `;
  }

  // SELECT PATIENT FROM SCHEDULE
  document.addEventListener("click", e => {

    const b = e.target.closest("[data-p]");

    if (b) {

      $("#pt").value = b.dataset.p;

      $("#upload").scrollIntoView();

      $("#dx").focus();
    }
  });

  // CHANGE PATIENT HISTORY
  $("#hp").addEventListener("change", async () => {

    try {
      await loadHistory();
    } catch (error) {
      toast("Could not load history: " + error.message);
    }

    draw();
  });

  // SUBMIT DIAGNOSIS AND PRESCRIPTION (saved in MongoDB)
  $("#rxform").addEventListener("submit", async e => {

    e.preventDefault();

    const ptSelect = $("#pt");

    if (!ptSelect.value) {
      alert("Select a patient first.");
      return;
    }

    const savedFor = ptSelect.value;

    try {

      await api.post("/visits", {
        patientUid: savedFor,
        patientName: ptSelect.selectedOptions[0].textContent,
        dx: $("#dx").value,
        med: $("#med").value,
        note: $("#note").value,
        time: $("#mt").value
      });

      e.target.reset();

      if ($("#hp").value === savedFor) {
        await loadHistory();
      }

      draw();

      toast("Saved and sent to the patient.");

    } catch (error) {

      console.error(error);
      toast("Could not save: " + error.message);
    }
  });

  common(draw);

  try {

    await loadDoctorAppointments();
    draw();

    try {
      await loadHistory();
      draw();
    } catch (error) {
      console.error("History loading error:", error);
      toast("Could not load patient history: " + error.message);
    }

    mountAI("doctor", { getPatientUid: () => $("#hp").value });

  } catch (error) {

    console.error("Doctor appointment loading error:", error);

    alert(
      "Could not load doctor appointments. Check Firestore rules and appointment data."
    );
  }
}

// ==========================================
// 7. START THE CORRECT PAGE
// ==========================================

const page = document.body.dataset.page;

if (page === "login") {

  login();

} else if (page === "patient") {

  patient();

} else if (page === "doctor") {

  doctor();

}
