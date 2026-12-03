import { adminAuth, adminDb } from "../config/firebase.js";

// 1. Verifies the Firebase ID token sent by the browser
// 2. Loads the user's role from Firestore (users/{uid}) so it can't be faked
export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) return res.status(401).json({ error: "Missing login token." });

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const snap = await adminDb.doc(`users/${decoded.uid}`).get();

    if (!snap.exists) return res.status(403).json({ error: "User profile not found." });

    const profile = snap.data();
    req.user = {
      uid: decoded.uid,
      name: profile.name,
      role: profile.role,
      verified: profile.verified === true
    };
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired login token." });
  }
}

export const requireRole = role => (req, res, next) => {
  if (req.user.role !== role) {
    return res.status(403).json({ error: `Only ${role} accounts can do this.` });
  }
  if (role === "doctor" && !req.user.verified) {
    return res.status(403).json({ error: "Doctor account is not verified yet." });
  }
  next();
};

// A doctor may only see patients who have an appointment with them
export async function doctorHasPatient(doctorUid, patientUid) {
  const snap = await adminDb
    .collection("appointments")
    .where("doctorUid", "==", doctorUid)
    .where("patientUid", "==", patientUid)
    .limit(1)
    .get();
  return !snap.empty;
}
