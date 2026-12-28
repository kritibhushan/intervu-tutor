const { buildSystemPrompt, LEVELS, MODES } = require("./prompts");

// Any OpenAI-compatible provider works. Default: Groq (free tier, no card).
const MODEL = process.env.MODEL || "openai/gpt-oss-120b";
const LLM_URL = process.env.LLM_URL || "https://api.groq.com/openai/v1/chat/completions";
const MAX_MESSAGES = 40;
const MAX_CHARS = 4000;

// naive per-instance rate limit: 30 requests / minute / IP
const hits = new Map();
function clientIp(req) {
  return String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
}
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > 30;
}

async function handleChat(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
  if (rateLimited(clientIp(req))) return res.status(429).json({ error: "Too many requests. Please wait a minute." });
  if (!process.env.LLM_API_KEY) return res.status(500).json({ error: "Server is missing LLM_API_KEY." });

  const { messages, profile, mode, topic, level } = req.body || {};
  if (!Array.isArray(messages) || !messages.length || messages.length > MAX_MESSAGES)
    return res.status(400).json({ error: "Invalid messages." });
  const safe = messages.map((m) => ({
    role: m.role === "assistant" ? "assistant" : "user",
    content: String(m.content || "").slice(0, MAX_CHARS)
  }));
  if (safe[0].role !== "user" || safe[safe.length - 1].role !== "user")
    return res.status(400).json({ error: "Conversation must start and end with a user message." });

  const system = buildSystemPrompt({
    profile,
    mode: MODES[mode] ? mode : "Learn",
    topic,
    level: LEVELS[level] ? level : "Beginner"
  });

  try {
    const r = await fetch(LLM_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.LLM_API_KEY}`
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2048,
        messages: [{ role: "system", content: system }, ...safe]
      })
    });
    const data = await r.json();
    if (!r.ok) {
      console.error("LLM provider error:", data);
      return res.status(502).json({ error: "The AI service returned an error. Please try again." });
    }
    const text = data.choices?.[0]?.message?.content || "";
    res.json({ reply: text });
  } catch (e) {
    console.error(e);
    res.status(502).json({ error: "Could not reach the AI service." });
  }
}

module.exports = handleChat;
