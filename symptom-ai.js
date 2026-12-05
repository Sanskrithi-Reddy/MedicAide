// symptom-ai.js
// Suggests a medical specialty from a description of symptoms.
//
// It runs entirely in the browser, so it is free, needs no API key, and the
// symptoms are never sent to a server. A small AI model turns the text into
// numbers (an "embedding") and we pick the specialty whose example symptoms
// are closest in meaning. If the model cannot load, simple keyword matching
// is used instead, so the helper still works.

// The model is downloaded once (about 25 MB) and then kept in the browser cache
const LIBRARY_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.0";
const MODEL_NAME = "Xenova/all-MiniLM-L6-v2";

// If the best match is weaker than this, we suggest General medicine.
// Open the browser console (F12) after a suggestion to see the scores and tune it.
const MIN_SCORE = 0.3;

const SPECIALTY_INFO = {

  "Cardiology": {
    reason: "Heart and blood pressure symptoms are usually assessed by a heart specialist.",
    keywords: ["heart", "palpitation", "blood pressure", "chest", "cholesterol", "irregular heartbeat", "racing heart"],
    examples: [
      "chest pain or tightness",
      "palpitations or a racing heartbeat",
      "high blood pressure readings",
      "shortness of breath when walking or climbing stairs",
      "swollen ankles and feeling tired with heart problems",
      "dizziness or fainting with an irregular heartbeat",
      "pain spreading to the left arm or jaw",
      "high cholesterol and heart disease in the family"
    ]
  },

  "Dermatology": {
    reason: "Skin, hair and nail problems are usually assessed by a skin specialist.",
    keywords: ["rash", "itch", "acne", "pimple", "skin", "eczema", "psoriasis", "mole", "hair loss", "dandruff", "hives", "nail", "wart"],
    examples: [
      "itchy red rash on the skin",
      "acne and pimples on the face",
      "dry flaky patches of skin",
      "hair loss or thinning hair",
      "a mole that has changed shape or colour",
      "eczema or psoriasis flare up",
      "fungal infection between the toes",
      "hives or an allergic skin reaction",
      "nail changes or discolouration"
    ]
  },

  "Pediatrics": {
    reason: "Health problems in babies and children are usually assessed by a children's doctor.",
    keywords: ["baby", "infant", "toddler", "newborn", "child", "kid", "my son", "my daughter", "vaccination", "teething"],
    examples: [
      "my baby has a fever",
      "my child has a cough and a runny nose",
      "toddler is not eating or drinking",
      "newborn feeding and crying problems",
      "child with ear pain or a sore throat",
      "vaccinations and growth checks for my child",
      "my son has a stomach ache and is vomiting",
      "my daughter has a rash and a fever"
    ]
  },

  "General medicine": {
    reason: "Everyday or unclear symptoms are a good place to start with a general doctor, who can refer you on if needed.",
    keywords: ["fever", "cough", "cold", "headache", "tired", "fatigue", "stomach", "vomit", "diarrhea", "diarrhoea", "check-up", "checkup", "diabetes", "sugar"],
    examples: [
      "fever and body aches",
      "cough, cold and sore throat",
      "headache for several days",
      "feeling tired all the time",
      "stomach pain, nausea or diarrhea",
      "back pain or joint pain",
      "losing weight without trying",
      "diabetes check and general health check-up",
      "burning when passing urine",
      "poor sleep and low energy"
    ]
  }
};

// Words that suggest the patient is a child
const CHILD_WORDS = /\b(baby|babies|infant|toddler|newborn|child|children|kid|kids|my son|my daughter|\d+[- ]months?[- ]old)\b/i;

// Obvious emergencies always show the red warning
const EMERGENCY = new RegExp(
  [
    "chest pain", "pain (spreading|radiating)", "left arm",
    "can'?t breathe", "cannot breathe", "difficulty breathing", "trouble breathing",
    "severe bleeding", "won'?t stop bleeding", "unconscious", "passed out",
    "seizure", "face droop", "slurred speech", "paralys", "coughing (up )?blood",
    "suicid", "kill myself", "end my life", "overdose", "choking"
  ].join("|"),
  "i"
);


// ---------------------------------------------------------
// LOADING THE MODEL
// ---------------------------------------------------------

let modelPromise = null;

async function embed(extractor, text) {
  const output = await extractor(text, { pooling: "mean", normalize: true });
  return Array.from(output.data);
}

// both vectors are normalised, so the dot product is the cosine similarity
function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((resolve, reject) =>
      setTimeout(() => reject(new Error("Model took too long to load")), ms)
    )
  ]);
}

// Downloads the model the first time, then reuses it
function loadModel() {

  if (modelPromise === null) {

    modelPromise = withTimeout((async () => {

      const { pipeline } = await import(LIBRARY_URL);
      const extractor = await pipeline("feature-extraction", MODEL_NAME);

      // turn every example sentence into numbers, once
      const vectors = {};

      for (const name of Object.keys(SPECIALTY_INFO)) {
        vectors[name] = [];

        for (const example of SPECIALTY_INFO[name].examples) {
          vectors[name].push(await embed(extractor, example));
        }
      }

      return { extractor, vectors };

    })(), 90000);

    // if it fails, allow another try next time
    modelPromise.catch(() => {
      modelPromise = null;
    });
  }

  return modelPromise;
}

// Start downloading early (for example when the patient clicks the text box)
export function warmUp() {
  loadModel().catch(() => {});
}


// ---------------------------------------------------------
// CHOOSING A SPECIALTY
// ---------------------------------------------------------

async function pickWithModel(text) {

  const { extractor, vectors } = await loadModel();
  const textVector = await embed(extractor, text);

  let best = "General medicine";
  let bestScore = -1;
  const scores = {};

  for (const name of Object.keys(vectors)) {

    // score = the closest example sentence for this specialty
    let score = -1;

    for (const exampleVector of vectors[name]) {
      score = Math.max(score, dot(textVector, exampleVector));
    }

    scores[name] = Number(score.toFixed(3));

    if (score > bestScore) {
      best = name;
      bestScore = score;
    }
  }

  console.log("Symptom helper scores:", scores);

  if (bestScore < MIN_SCORE) {
    return "General medicine";
  }

  return best;
}

// Backup when the model cannot load: count matching keywords
function pickWithKeywords(text) {

  const lower = text.toLowerCase();
  let best = "General medicine";
  let bestHits = 0;

  for (const name of Object.keys(SPECIALTY_INFO)) {

    let hits = 0;

    for (const word of SPECIALTY_INFO[name].keywords) {
      if (lower.includes(word)) {
        hits++;
      }
    }

    if (hits > bestHits) {
      best = name;
      bestHits = hits;
    }
  }

  return best;
}


// ---------------------------------------------------------
// MAIN FUNCTION
// ---------------------------------------------------------

// Returns { urgent, specialty, reason, method }
// method is "rules", "ai" or "keywords" (keywords = the model could not load)
export async function suggestSpecialty(text, onStatus = () => {}) {

  const clean = String(text).trim();
  const urgent = EMERGENCY.test(clean);

  let specialty = "General medicine";
  let method = "keywords";

  if (CHILD_WORDS.test(clean)) {

    specialty = "Pediatrics";
    method = "rules";

  } else {

    try {

      onStatus("Loading the AI model (first time only, about 25 MB)...");
      await loadModel();

      onStatus("Thinking...");
      specialty = await pickWithModel(clean);
      method = "ai";

    } catch (error) {

      console.warn("AI model not available, using keywords instead:", error);

      specialty = pickWithKeywords(clean);
      method = "keywords";
    }
  }

  return {
    urgent,
    specialty,
    reason: SPECIALTY_INFO[specialty].reason,
    method
  };
}
