import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { connectDB } from "./config/db.js";
import visitRoutes from "./routes/visits.js";
import recordRoutes from "./routes/records.js";
import aiRoutes from "./routes/ai.js";

const app = express();

app.use(helmet());
app.use(cors({
  origin: (process.env.CLIENT_ORIGINS || "http://localhost:5500").split(",")
}));
app.use(express.json({ limit: "100kb" }));
app.use("/api", rateLimit({ windowMs: 60_000, limit: 120 }));

app.get("/api/health", (req, res) => res.json({ ok: true }));
app.use("/api/visits", visitRoutes);
app.use("/api/records", recordRoutes);
app.use("/api/ai", aiRoutes);

// one place for all errors
app.use((err, req, res, next) => {
  console.error(err);
  if (err.name === "ValidationError") return res.status(400).json({ error: err.message });
  res.status(500).json({ error: "Something went wrong on the server." });
});

await connectDB();
app.listen(process.env.PORT || 5000, () =>
  console.log(`MedicAide API running on port ${process.env.PORT || 5000}`)
);
