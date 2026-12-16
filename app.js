// ==========================================
// MEDICAIDE - MAIN JAVASCRIPT
// Login and data come from the Java backend (see api.js)
// Cloudinary PDF Upload
// Patient and Doctor Dashboards
// ==========================================

import { api, getToken, setToken, clearToken } from "./api.js";
import { suggestSpecialty, warmUp } from "./symptom-ai.js";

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

// Ask the server who is logged in (returns null if nobody is)
async function waitForUser() {

  if (!getToken()) {
    return null;
  }

  try {
    return await api("/me");
  } catch (error) {
    clearToken();
    return null;
  }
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
        clearToken();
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

        let licence;

        if (isDoctor) {

          licence = $("#licence").value.trim();

          if (!licence) {
            throw new Error("Please enter your medical licence number.");
          }
        }

        const result = await api("/auth/register", {
          method: "POST",
          body: {
            name,
            email,
            password,
            role: isDoctor ? "doctor" : "patient",
            licence
          }
        });

        setToken(result.token);

        put(U, {
          uid: result.user.uid,
          name,
          role: result.user.role
        });

        alert("Registration successful!");

        location.href = isDoctor
          ? "doctor.html"
          : "patient.html";
      }

      // LOGIN
      else {

        const result = await api("/auth/login", {
          method: "POST",
          body: { email, password }
        });

        setToken(result.token);

        const userData = result.user;

        put(U, {
          uid: userData.uid,
          name: userData.name,
          role: userData.role
        });

        alert("Login successful!");

        location.href = userData.role === "doctor"
          ? "doctor.html"
          : userData.role === "admin"
            ? "admin.html"
            : "patient.html";
      }

    } catch (error) {

      console.error("Login error:", error);
      alert(error.message || "Authentication failed. Please try again.");

    } finally {

      button.disabled = false;
      button.textContent = "Continue";

    }

  });
}

// ==========================================
// 5. PATIENT DASHBOARD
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

  const heading = document.querySelector("#find h2");

  if (heading) {
    heading.insertAdjacentHTML("afterend", html);
  } else {
    $("main").insertAdjacentHTML("afterbegin", html);
  }

  const button = $("#ai-go");
  const result = $("#ai-result");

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

  const profile = user;

  if (profile.role !== "patient") {
    alert("Patient account required.");
    clearToken();
    location.href = "login.html";
    return;
  }
  const name = profile.name || me().name;

  let move = null;

  $("#who").textContent = "Hi, " + name;

  const dt = $("#date");
  dt.value = dt.min = tomorrow();

  async function loadAppointments() {
    S.appts = await api("/appointments");
  }

  async function loadDoctors() {

    try {

      S.doctors = await api("/doctors");

    } catch (error) {

      console.error("Could not load doctors:", error);

      S.doctors = [];

      toast("Could not load doctors. " + error.message);
    }
  }

  const mine = () =>
    S.appts
      .filter(a => a.patientUid === user.uid)
      .sort(byTime);

  const isSlotBooked = (doctor, date, time, ignoreApptId = null) =>
    S.appts.some(a =>
      a.id !== ignoreApptId &&
      a.date === date &&
      a.time === time &&
      (a.doctorUid === doctor.uid || (doctor.id != null && a.doctorId === doctor.id))
    );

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
      (!move || d.uid === m?.doctorUid || d.id === m?.doctorId)
    );

    $("#docs").innerHTML = list.length
      ? list.map(d => `

          <article class="panel doc">

            <h3>${esc(d.name)}</h3>

            <small>
              ${esc(d.spec)} · ${esc(d.loc)}
            </small>

            <div class="slots">

              ${(d.slots || []).map(t => {

                const alreadyBooked = isSlotBooked(d, date, t, move);
                const unavailable = !d.uid || alreadyBooked || !isWorkingDay(d, date);

                return `
                  <button
                    class="slot"
                    data-d="${esc(d.uid || d.id)}"
                    data-t="${esc(t)}"
                    ${unavailable ? "disabled" : ""}
                  >
                    ${esc(t)}
                  </button>
                `;

              }).join("")}

            </div>

            ${!(d.slots || []).length
              ? "<small>No time slots added yet</small>"
              : !isWorkingDay(d, date)
                ? `<small>Not available on ${fmt(date)}</small>`
                : `<small>Showing ${fmt(date)}</small>`
            }

          </article>

        `).join("")

      : '<p class="empty">No doctors match. Try another specialty or location.</p>';

    $("#appt-body").innerHTML = mine().map(a => `
      <tr>

        <td>${esc(a.doctorName || a.doctor)}</td>

        <td>${fmt(a.date)}, ${esc(a.time)}</td>

        <td class="row-actions">

          <button class="btn alt sm" data-move="${esc(a.id)}">
            Reschedule
          </button>

          <button class="btn alt sm" data-cancel="${esc(a.id)}">
            Cancel
          </button>

        </td>

      </tr>

    `).join("")

      || '<tr><td colspan="3" class="empty">No appointments yet. Pick a time above to book.</td></tr>';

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

  document.addEventListener("click", async e => {

    const b = e.target.closest("button");

    if (!b) return;

    const D = b.dataset;

    try {

      if (D.t) {

        const selectedDoctor = S.doctors.find(x => String(x.uid ?? x.id) === String(D.d));
        const date = dt.value;

        if (!selectedDoctor) return;

        if (!selectedDoctor.uid) {
          alert("This doctor is not available for booking yet.");
          return;
        }

        if (isSlotBooked(selectedDoctor, date, D.t, move)) {
          alert("This time slot is already booked.");
          return;
        }

        if (move) {

          await api("/appointments/" + move, {
            method: "PATCH",
            body: { date, time: D.t }
          });

          move = null;

          toast("Appointment rescheduled successfully!");
        }

        else {

          await api("/appointments", {
            method: "POST",
            body: { doctorUid: selectedDoctor.uid, date, time: D.t }
          });

          toast("Appointment booked successfully!");
        }

        await loadAppointments();
        draw();
      }

      else if (D.move) {

        move = D.move;
        draw();

        $("#find").scrollIntoView();
      }

      else if (D.cancel) {

        if (!confirm("Cancel this appointment?")) return;

        await api("/appointments/" + D.cancel, { method: "DELETE" });

        await loadAppointments();
        draw();

        toast("Appointment cancelled successfully!");
      }

      else if ("stop" in D) {

        move = null;
        draw();
      }

      else if (D.test) {

        toast("Time to take " + D.test);
      }

    } catch (error) {

      console.error("Appointment error:", error);
      alert(error.message);
    }

  });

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
      "Could not load appointments. " + error.message
    );
  }
}

// ==========================================
// DOCTOR PROFILE AND SCHEDULE
// ==========================================

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SPECIALTIES = ["Cardiology", "Dermatology", "General medicine", "Pediatrics"];

const withDr = name => /^dr\.?\s/i.test(name) ? name : "Dr. " + name;

const isWorkingDay = (d, date) =>
  !d.days || d.days.includes(new Date(date + "T00:00").getDay());

function timeOptions() {
  const times = [];

  for (let h = 8; h <= 19; h++) {
    for (const m of ["00", "30"]) {
      times.push(String(h).padStart(2, "0") + ":" + m);
    }
  }

  return times;
}

async function setupDoctorProfile(user, profile, doctorId, doctorName, onSaved = () => {}) {

  const isVerified = profile.verified === true;

  const spec = profile.spec || "";
  const loc = profile.loc || "";
  const days = profile.days || [1, 2, 3, 4, 5];
  const slots = profile.slots || [];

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

      await api("/doctors/me", {
        method: "PUT",
        body: {
          spec: $("#p-spec").value,
          loc: $("#p-loc").value.trim(),
          days: chosenDays,
          slots: chosenSlots
        }
      });

      onSaved();
      toast("Profile saved.");

    } catch (error) {

      console.error("Profile save error:", error);
      alert(error.message || "Could not save your profile. Please try again.");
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

  const profile = user;

  if (profile.role !== "doctor") {
    alert("This dashboard is only for doctor accounts.");
    location.href = "patient.html";
    return;
  }

  const savedId = profile.doctorId ?? null;
  const doctorId = Number.isInteger(savedId) ? savedId : null;
  const doctorName = withDr(profile.name || user.displayName || DOC.name);

  const nameInHeader = $("#who") || document.querySelector(".top nav span");

  if (nameInHeader) {
    nameInHeader.textContent = doctorName;
  }

  let doctorAppointments = [];

  async function loadDoctorAppointments() {

    doctorAppointments = await api("/appointments");
    doctorAppointments.sort(byTime);
  }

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

  await setupDoctorProfile(user, profile, doctorId, doctorName, draw);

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

  document.addEventListener("click", e => {

    const b = e.target.closest("[data-p]");

    if (b) {

      $("#pt").value = b.dataset.p;

      $("#upload").scrollIntoView();

      $("#dx").focus();
    }
  });

  $("#hp").addEventListener("change", draw);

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
      "Could not load doctor appointments. " + error.message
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