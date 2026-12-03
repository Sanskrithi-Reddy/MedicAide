# MedicAide (hybrid: Firebase + MERN + AI)

frontend/  static site (HTML/CSS/JS + a React panel) - serve on http://localhost:5500
backend/   Node + Express + MongoDB API with Claude AI endpoints

## Run
1. MongoDB running locally (or an Atlas URI).
2. cd backend && npm install
3. Copy .env.example to .env and fill it in. Put the Firebase service account JSON next to it as serviceAccountKey.json.
4. npm run dev        (API on http://localhost:5000)
5. Open frontend/ with VS Code Live Server (port 5500) and log in as before.

## Firestore rules (important)
Appointments stay in Firestore. Make sure your rules only let a user read/write
appointments where patientUid or doctorUid equals their own uid.
