import { Router } from "express";
import Visit from "../models/Visit.js";
import { requireAuth, requireRole, doctorHasPatient } from "../middleware/auth.js";

const router = Router();
const isText = v => typeof v === "string" && v.trim().length > 0;

// Doctor saves diagnosis + prescription
router.post("/", requireAuth, requireRole("doctor"), async (req, res, next) => {
  try {
    const { patientUid, patientName, dx, med, note = "", time } = req.body;

    if (![patientUid, patientName, dx, med, time].every(isText) || typeof note !== "string") {
      return res.status(400).json({ error: "Patient, diagnosis, medicine and time are required." });
    }
    if (!(await doctorHasPatient(req.user.uid, patientUid))) {
      return res.status(403).json({ error: "This patient has no appointment with you." });
    }

    const visit = await Visit.create({
      patientUid,
      patient: patientName.trim(),
      doctorUid: req.user.uid,
      doctor: req.user.name,
      date: new Date().toISOString().slice(0, 10),
      dx: dx.trim(), med: med.trim(), note: note.trim(), time
    });

    res.status(201).json(visit);
  } catch (err) { next(err); }
});

// Patient reads own prescriptions (oldest first, the UI reverses them)
router.get("/mine", requireAuth, requireRole("patient"), async (req, res, next) => {
  try {
    res.json(await Visit.find({ patientUid: req.user.uid }).sort({ createdAt: 1 }).lean());
  } catch (err) { next(err); }
});

// Doctor reads history of one of their patients
router.get("/patient/:uid", requireAuth, requireRole("doctor"), async (req, res, next) => {
  try {
    if (!(await doctorHasPatient(req.user.uid, req.params.uid))) {
      return res.status(403).json({ error: "This patient has no appointment with you." });
    }
    res.json(await Visit.find({ patientUid: req.params.uid }).sort({ createdAt: 1 }).lean());
  } catch (err) { next(err); }
});

export default router;
