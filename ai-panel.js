// React part of MedicAide (loaded straight from a CDN, so no build step is needed).
// Patient page: AI symptom checker.  Doctor page: AI history summary.
import React, { useState } from "https://esm.sh/react@18.3.1";
import { createRoot } from "https://esm.sh/react-dom@18.3.1/client?deps=react@18.3.1";
import htm from "https://esm.sh/htm@3.1.1";
import { api } from "./api.js";

const html = htm.bind(React.createElement);

const DISCLAIMER = "AI suggestions are not a medical diagnosis. In an emergency call 112.";

// ---------- Patient: symptom checker ----------
function SymptomChecker({ onSpecialty }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  async function run(e) {
    e.preventDefault();
    setBusy(true); setError(""); setResult(null);
    try {
      setResult(await api.post("/ai/triage", { symptoms: text }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return html`
    <div class="panel ai">
      <form onSubmit=${run}>
        <label class="field">
          Describe your symptoms
          <textarea rows="3" value=${text} maxLength="1000"
            placeholder="e.g. mild chest tightness when I climb stairs, for 3 days"
            onInput=${e => setText(e.target.value)} required></textarea>
        </label>
        <button class="btn" type="submit" disabled=${busy}>
          ${busy ? "Thinking..." : "Suggest a specialist"}
        </button>
      </form>

      ${error && html`<p class="ai-error">${error}</p>`}

      ${result && html`
        <div class="ai-out">
          ${result.urgency === "emergency" && html`
            <div class="banner"><strong>This may be an emergency. Call 112 or go to the nearest hospital now.</strong></div>`}
          <p>
            <span class=${"tag " + (result.urgency === "routine" ? "" : "warn")}>${result.urgency}</span>
            ${" "}Suggested: <strong>${result.specialty}</strong>
          </p>
          <p>${result.reason}</p>
          ${result.selfCare.length > 0 && html`<p><strong>Meanwhile:</strong></p>
            <ul>${result.selfCare.map(t => html`<li>${t}</li>`)}</ul>`}
          ${result.redFlags.length > 0 && html`<p><strong>Get urgent help if:</strong></p>
            <ul>${result.redFlags.map(t => html`<li>${t}</li>`)}</ul>`}
          <button class="btn alt sm" type="button" onClick=${() => onSpecialty(result.specialty)}>
            Show ${result.specialty} doctors
          </button>
        </div>`}

      <small class="muted">${DISCLAIMER}</small>
    </div>`;
}

// ---------- Doctor: history summary ----------
function HistorySummary({ getPatientUid }) {
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState("");
  const [error, setError] = useState("");

  async function run() {
    const patientUid = getPatientUid();
    if (!patientUid) { setError("Select a patient first."); return; }
    setBusy(true); setError(""); setSummary("");
    try {
      setSummary((await api.post("/ai/summary", { patientUid })).summary);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return html`
    <div class="ai">
      <button class="btn alt sm" type="button" onClick=${run} disabled=${busy}>
        ${busy ? "Summarising..." : "AI summary of this patient"}
      </button>
      ${error && html`<p class="ai-error">${error}</p>`}
      ${summary && html`<div class="ai-out" style=${{ whiteSpace: "pre-wrap" }}>${summary}</div>`}
      ${summary && html`<small class="muted">AI-generated from stored records only. Verify before clinical use.</small>`}
    </div>`;
}

export function mountAI(role, props) {
  const root = document.getElementById("ai-root");
  if (!root) return;
  createRoot(root).render(
    role === "patient"
      ? html`<${SymptomChecker} ...${props} />`
      : html`<${HistorySummary} ...${props} />`
  );
}
