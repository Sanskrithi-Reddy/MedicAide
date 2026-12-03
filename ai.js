import { Router } from "express";
import mongoose from "mongoose";
import rateLimit from "express-rate-limit";
import Visit from "../models/Visit.js";
import Record from "../models/Record.js";
import { requireAuth, requireRole, doctorHasPatient } from "../middleware/auth.js";
import { triage, explainVisit, summariseHistory } from "../services/ai.js";

const router = Router();

// AI calls cost money, so limit them harder than normal routes
router.use(rateLimit({ windowMs: 60_000, limit: 10, message: { error: "Too many AI requests. Wait a minute." } }));
router.use(requireAuth);

router.post("/triage", requireRole("patient"), async (req, res, next) => {
  try {
    const symptoms = String(req.body.symptoms || "").trim();
    if (symptoms.length < 5 || symptoms.length > 1000) {
      return res.status(400).json({ error: "Describe your symptoms in 5 to 1000 characters." });
    }
    res.json(await triage(symptoms));
  } catch (err) { next(err); }
});

router.post("/explain", requireRole("patient"), async (req, res, next) => {
  try {
    const { visitId } = req.body;
    if (!mongoose.isValidObjectId(visitId)) return res.status(400).json({ error: "Invalid prescription id." });

    // patientUid in the query means patients can only explain their own prescriptions
    const visit = await Visit.findOne({ _id: visitId, patientUid: req.user.uid }).lean();
    if (!visit) return res.status(404).json({ error: "Prescription not found." });

    res.json({ explanation: await explainVisit(visit) });
  } catch (err) { next(err); }
});

router.post("/summary", requireRole("doctor"), async (req, res, next) => {
  try {
    const { patientUid } = req.body;
    if (typeof patientUid !== "string" || !patientUid) return res.status(400).json({ error: "Select a patient." });
    if (!(await doctorHasPatient(req.user.uid, patientUid))) {
      return res.status(403).json({ error: "This patient has no appointment with you." });
    }

    const [visits, records] = await Promise.all([
      Visit.find({ patientUid }).sort({ createdAt: 1 }).lean(),
      Record.find({ patientUid }).sort({ createdAt: 1 }).lean()
    ]);

    // patient name / ID are NOT sent to the AI provider
    res.json({ summary: await summariseHistory(visits, records) });
  } catch (err) { next(err); }
});

export default router;
