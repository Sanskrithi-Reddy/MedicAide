
// ==========================================
// MEDICAIDE - MAIN JAVASCRIPT
// Firebase Authentication + Firestore
// Cloudinary PDF Upload
// Patient and Doctor Dashboards
// ==========================================

import { auth, db } from "./firebase.js";
import { suggestSpecialty, warmUp } from "./symptom-ai.js";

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

// Built-in doctor (the only one who had registered before doctors could add their own details)
const seed = () => ({
  doctors: [
    {
      id: 1,
      uid: MEERA_UID,
      name: "Dr. Meera Iyer",
      spec: "Cardiology",
      loc: "Adyar, Chennai",
      slots: ["10:30", "11:00", "11:30", "14:00"]
    }
  ],

  appts: [],

  records: [
    {
      id: 1,
      patient: "Asha Rao",
      name: "Blood test.pdf",
      date: "28 Oct"
    }
  ],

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

          const licence = $("#licence").value.trim();

          if (!licence) {
            throw new Error("Please enter your medical licence number.");
          }

          extraDetails = {
            licence,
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

// ==========================================
// AI SYMPTOM HELPER
// Runs in the browser (see symptom-ai.js). It is free, needs no API key,
// and the symptoms are not sent to any server.
// ==========================================

function setupSymptomHelper() {

  const html = `
    <div class="panel ai-box" id="ai-box">

      <h3>Not sure which doctor to see?</h3>

      <p class="muted">
        Describe your symptoms and the AI assistant will suggest a specialty.
      </p>

      <label class="field">
        Your symptoms
        <textarea id="ai-symptoms" rows="3" maxlength="500"
          placeholder="e.g. occasional palpitations and high blood pressure readings in the evening"></textarea>
      </label>

      <button class="btn" type="button" id="ai-go">Suggest a specialty</button>

      <div id="ai-result" aria-live="polite"></div>

      <p class="muted ai-note">
        AI suggestions are for guidance only and are not a medical diagnosis.
        In an emergency, call your local emergency number.
        Your symptoms are analysed on your own device and are not sent to any server.
      </p>

    </div>
  `;

  // put the box under the "Find a doctor" heading
  const heading = document.querySelector("#find h2");

  if (heading) {
    heading.insertAdjacentHTML("afterend", html);
  } else {
    $("main").insertAdjacentHTML("afterbegin", html);
  }

  const button = $("#ai-go");
  const result = $("#ai-result");

  // start downloading the AI model when the patient clicks the text box
  $("#ai-symptoms").addEventListener("focus", warmUp, { once: true });

  function showSuggestion(data) {

    let out = "";

    if (data.urgent) {
      out += `
        <div class="ai-urgent">
          <strong>These symptoms may be serious.</strong>
          Please seek urgent medical care or call your local emergency number now.
        </div>
      `;
    }

    out += `
      <p>Suggested specialty: <span class="tag">${esc(data.specialty)}</span></p>
      <p class="muted">${esc(data.reason)}</p>
      <button class="btn alt sm" type="button" id="ai-use">Use this specialty</button>
    `;

    if (data.method === "keywords") {
      out += `
        <p class="muted ai-note">
          Basic keyword matching was used because the AI model could not load.
        </p>
      `;
    }

    result.innerHTML = out;

    $("#ai-use").addEventListener("click", () => {

      const select = $("#spec");

      // add the option if the dropdown does not have it yet
      if (![...select.options].some(o => o.value === data.specialty)) {
        select.add(new Option(data.specialty, data.specialty));
      }

      select.value = data.specialty;
      select.dispatchEvent(new Event("input"));

      $("#docs").scrollIntoView({ behavior: "smooth" });
    });
  }

  button.addEventListener("click", async () => {

    const text = $("#ai-symptoms").value.trim();

    if (text.length < 5) {
      result.innerHTML = '<p class="muted">Please describe your symptoms first.</p>';
      return;
    }

    button.disabled = true;
    result.textContent = "";

    try {

      const data = await suggestSpecialty(text, message => {
        result.textContent = message;
      });

      showSuggestion(data);

    } catch (error) {

      console.error("AI helper error:", error);

      result.innerHTML =
        '<p class="ai-error">Could not get a suggestion. ' +
        "You can still search by specialty below.</p>";

    } finally {

      button.disabled = false;
    }
  });
}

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

  // LOAD DOCTORS (verified doctors who saved a profile, plus the built-in doctor)
  async function loadDoctors() {

    const builtIn = seed().doctors;

    try {

      const snapshot = await getDocs(
        query(collection(db, "doctors"), where("verified", "==", true))
      );

      const fromFirestore = snapshot.docs.map(d => {

        const x = d.data();

        return {
          id: x.doctorId,
          uid: d.id,
          name: x.name,
          spec: x.spec || "",
          loc: x.loc || "",
          days: x.days,
          slots: x.slots || []
        };
      });

      // the built-in doctor is only used if she has not saved her own profile
      const extra = builtIn.filter(b =>
        !fromFirestore.some(f => f.uid === b.uid)
      );

      // only doctors with a doctor ID (a whole number) can be booked
      S.doctors = [...fromFirestore, ...extra].filter(d => Number.isInteger(d.id));

    } catch (error) {

      console.error("Could not load doctors:", error);

      S.doctors = builtIn;

      toast("Could not load all doctors. Check the Firestore rules.");
    }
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
      (d.loc || "").toLowerCase().includes(lo) &&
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

                const unavailable =
                  !d.uid || alreadyBooked || !isWorkingDay(d, date);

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

            ${!d.slots.length
              ? "<small>No time slots added yet</small>"
              : !isWorkingDay(d, date)
                ? `<small>Not available on ${fmt(date)}</small>`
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
    const vs = S.visits
      .filter(v => v.patient === name)
      .reverse();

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

      </article>

    `).join("")

      || '<p class="empty">Your diagnosis and prescription will show here after a visit.</p>';

    // MEDICAL RECORDS WITH PDF LINKS
    $("#rec-body").innerHTML = S.records
      .filter(r => r.patient === name)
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
      if (D.t) {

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
          console.log("Booking:", selectedDoctor.uid, selectedDoctor.id, typeof selectedDoctor.id);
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

        const newRecord = {

          id: Date.now(),
          patient: name,
          patientUid: user.uid,

          name: f.name,

          url: result.secure_url,
          publicId: result.public_id,

          date: new Date().toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short"
          })

        };

        S.records.push(newRecord);

        commit();
        draw();

        console.log("Saved medical record:", newRecord);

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
      .filter(v => v.patient === name && v.time === n)
      .forEach(v => {
        toast("Time to take " + v.med);
      });

  }, 15000);

  common(draw);

  setupSymptomHelper();

  try {

    await loadDoctors();
    await loadAppointments();
    draw();

  } catch (error) {

    console.error("Appointment loading error:", error);

    alert(
      "Could not load appointments from Firebase. Check your Firestore rules."
    );
  }
}

// ==========================================
// DOCTOR PROFILE AND SCHEDULE
// ==========================================

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SPECIALTIES = ["Cardiology", "Dermatology", "General medicine", "Pediatrics"];

// Adds "Dr." in front of a name if it is not already there
const withDr = name => /^dr\.?\s/i.test(name) ? name : "Dr. " + name;

// Does this doctor work on the chosen date? (no days saved = every day)
const isWorkingDay = (d, date) =>
  !d.days || d.days.includes(new Date(date + "T00:00").getDay());

// 08:00, 08:30 ... 19:30
function timeOptions() {
  const times = [];

  for (let h = 8; h <= 19; h++) {
    for (const m of ["00", "30"]) {
      times.push(String(h).padStart(2, "0") + ":" + m);
    }
  }

  return times;
}

// Adds the "My profile and availability" section to the doctor page.
// The details are saved in the "doctors" collection, which patients can search.
async function setupDoctorProfile(user, profile, doctorId, doctorName) {

  const docRef = doc(db, "doctors", user.uid);
  const isVerified = profile.verified === true;

  let saved = {};

  try {
    const snap = await getDoc(docRef);

    if (snap.exists()) {
      saved = snap.data();

      // keep the public copy of "verified" and "doctorId" in step with the real ones
      if (saved.verified !== isVerified || (saved.doctorId ?? null) !== doctorId) {
        await setDoc(docRef, { verified: isVerified, doctorId }, { merge: true });
      }
    }
  } catch (error) {
    console.error("Could not load doctor profile:", error);
  }

  // the built-in doctor starts with the details from the seed list
  const builtIn = seed().doctors.find(d => d.uid === user.uid) || {};

  const spec = saved.spec || builtIn.spec || "";
  const loc = saved.loc || builtIn.loc || "";
  const days = saved.days || [1, 2, 3, 4, 5];
  const slots = saved.slots || builtIn.slots || [];

  const html = `
    <section id="profile">

      <h2>My profile and availability</h2>

      <form class="panel" id="profileform">

        <p class="muted">
          ${!isVerified
            ? "Your account is awaiting verification. Patients will see you in search once it is approved."
            : doctorId === null
              ? "Your account is verified. Patients will see you once the administrator gives you a doctor ID."
              : "Patients can find you using these details."}
        </p>

        <div class="two">

          <label class="field">
            Specialty
            <select id="p-spec" required>
              <option value="">Choose specialty</option>
              ${SPECIALTIES.map(s =>
                `<option ${s === spec ? "selected" : ""}>${s}</option>`
              ).join("")}
            </select>
          </label>

          <label class="field">
            Clinic location
            <input id="p-loc" type="text" value="${esc(loc)}"
              placeholder="e.g. Adyar, Chennai" required>
          </label>

        </div>

        <p class="field">Working days</p>

        <div class="chips">
          ${WEEKDAYS.map((name, i) => `
            <label class="slot">
              <input type="checkbox" name="p-day" value="${i}"
                ${days.includes(i) ? "checked" : ""}> ${name}
            </label>
          `).join("")}
        </div>

        <p class="field">Time slots (the same on every working day)</p>

        <div class="chips">
          ${timeOptions().map(t => `
            <label class="slot">
              <input type="checkbox" name="p-slot" value="${t}"
                ${slots.includes(t) ? "checked" : ""}> ${t}
            </label>
          `).join("")}
        </div>

        <button class="btn" type="submit">Save profile</button>

      </form>

    </section>
  `;

  // put the section after "My schedule" and add a link in the sidebar
  const anchor = $("#schedule");

  if (anchor) {
    anchor.insertAdjacentHTML("afterend", html);
  } else {
    $("main").insertAdjacentHTML("afterbegin", html);
  }

  const firstLink = document.querySelector(".side a");

  if (firstLink) {
    firstLink.insertAdjacentHTML("afterend", '<a href="#profile">My profile</a>');
  }

  $("#profileform").addEventListener("submit", async e => {

    e.preventDefault();

    const chosenDays = [...document.querySelectorAll('input[name="p-day"]:checked')]
      .map(box => Number(box.value));

    const chosenSlots = [...document.querySelectorAll('input[name="p-slot"]:checked')]
      .map(box => box.value);

    if (!chosenDays.length || !chosenSlots.length) {
      alert("Choose at least one working day and one time slot.");
      return;
    }

    try {

      await setDoc(docRef, {
        uid: user.uid,
        doctorId,
        name: doctorName,
        spec: $("#p-spec").value,
        loc: $("#p-loc").value.trim(),
        days: chosenDays,
        slots: chosenSlots,
        verified: isVerified,
        updatedAt: serverTimestamp()
      });

      toast("Profile saved.");

    } catch (error) {

      console.error("Profile save error:", error);

      if (error.code === "permission-denied") {
        alert("Could not save. Check the Firestore rules for the doctors collection.");
      } else {
        alert("Could not save your profile. Please try again.");
      }
    }
  });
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

  // doctor ids are whole numbers that the administrator adds to the users document
  const savedId = profile.doctorId ?? (user.uid === MEERA_UID ? 1 : null);
  const doctorId = Number.isInteger(savedId) ? savedId : null;
  const doctorName = withDr(profile.name || user.displayName || DOC.name);

  // show the logged-in doctor's name at the top
  const nameInHeader = $("#who") || document.querySelector(".top nav span");

  if (nameInHeader) {
    nameInHeader.textContent = doctorName;
  }

  await setupDoctorProfile(user, profile, doctorId, doctorName);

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

  if (doctorId === null) {

    $("#sched").innerHTML = `
      <tr>
        <td colspan="3" class="empty">
          Your account is verified, but the administrator has not given you
          a doctor ID yet. Please contact the administrator.
        </td>
      </tr>
    `;

    common(() => {});
    return;
  }

  console.log("Logged-in UID:", user.uid);
  console.log("Firestore Profile:", profile);
  console.log("Doctor ID:", doctorId);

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

  // PATIENT LIST
  const sel = () => {

    const patients = new Set(
      doctorAppointments.map(a => a.patientName)
    );

    S.records.forEach(r => patients.add(r.patient));

    return [...patients].filter(Boolean);
  };

  function fill(id) {

    const s = $(id);

    const cur = s.value;

    s.innerHTML = sel()
      .map(p => `<option value="${esc(p)}">${esc(p)}</option>`)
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
            data-p="${esc(a.patientName || "")}"
          >
            Add diagnosis
          </button>
        </td>

      </tr>

    `).join("")

      || '<tr><td colspan="3" class="empty">No appointments booked with you yet.</td></tr>';

    fill("#pt");
    fill("#hp");

    const p = $("#hp").value;

    const vs = S.visits
      .filter(v => v.patient === p)
      .reverse();

    const rs = S.records
      .filter(r => r.patient === p);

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
  $("#hp").addEventListener("change", draw);

  // SUBMIT DIAGNOSIS AND PRESCRIPTION
  $("#rxform").addEventListener("submit", e => {

    e.preventDefault();

    if (!$("#pt").value) {
      alert("Select a patient first.");
      return;
    }

    S.visits.push({

      id: Date.now(),

      patient: $("#pt").value,

      doctor: doctorName,

      date: iso(new Date()),

      dx: $("#dx").value,

      med: $("#med").value,

      note: $("#note").value,

      time: $("#mt").value

    });

    commit();

    e.target.reset();

    draw();

    toast("Saved in the local demo data.");
  });

  common(draw);

  try {

    await loadDoctorAppointments();
    draw();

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
