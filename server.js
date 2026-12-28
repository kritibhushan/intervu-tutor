const fs = require("fs");
const path = require("path");
const express = require("express");
const handleChat = require("./chat-handler");

// Minimal .env loader for local dev (no extra dependency)
try {
  fs.readFileSync(path.join(__dirname, ".env"), "utf8").split(/\r?\n/).forEach((l) => {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  });
} catch {}

const app = express();
const PORT = process.env.PORT || 3000;
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));
app.post("/api/chat", handleChat);
app.listen(PORT, () => console.log(`Interview Tutor running at http://localhost:${PORT}`));
