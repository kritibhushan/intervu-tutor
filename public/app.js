const $ = (id) => document.getElementById(id);
const HIST_KEY = "intervu_history_v1";
const PROFILE_KEY = "intervu_profile_v1";
const GREEN = "#2f8d46", AMBER = "#d99a1e", RED = "#c0392b";

const freshStats = () => ({ attempted: 0, correct: 0, scores: [], skills: {}, streak: 0, bestStreak: 0, starGood: 0, quizDone: false });
const state = {
  profile: { name: "", role: "" },
  mode: "Learn", topic: "", level: "Beginner",
  messages: [],
  busy: false,
  sessionId: Date.now(),
  topics: [],
  stats: freshStats()
};

// ---------- helpers ----------
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  setTimeout(() => (t.hidden = true), 4000);
}
function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function render(text) {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/^\s*[-*] /gm, "• ");
}
function addMsg(role, text, cls = "") {
  const d = document.createElement("div");
  d.className = `msg ${role} ${cls}`;
  d.innerHTML = render(text);
  $("chat").appendChild(d);
  $("chat").scrollTop = $("chat").scrollHeight;
  return d;
}
function setBusy(b) {
  state.busy = b;
  ["send", "hintBtn", "nextBtn", "endBtn"].forEach((id) => ($(id).disabled = b));
}
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

// ---------- persistence ----------
function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HIST_KEY)) || []; } catch { return []; }
}
function saveHistory(h) {
  try { localStorage.setItem(HIST_KEY, JSON.stringify(h.slice(-100))); } catch {}
}
function saveSession() { // upsert current session (only once it has answers)
  const s = state.stats;
  if (!s.attempted) return;
  const h = loadHistory();
  const rec = {
    id: state.sessionId, date: new Date(state.sessionId).toISOString(),
    topics: state.topics, level: state.level,
    attempted: s.attempted, correct: s.correct, scores: s.scores, skills: s.skills
  };
  const i = h.findIndex((x) => x.id === rec.id);
  if (i >= 0) h[i] = rec; else h.push(rec);
  saveHistory(h);
}

// ---------- API ----------
async function ask(userText, { hidden = false, mode = state.mode } = {}) {
  if (state.busy) return;
  if (!hidden) addMsg("user", userText);
  state.messages.push({ role: "user", content: userText });
  setBusy(true);
  const typing = addMsg("tutor", "Thinking…", "typing");
  try {
    const r = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: state.messages, profile: state.profile, mode, topic: state.topic, level: state.level
      })
    });
    const data = await r.json();
    typing.remove();
    if (!r.ok) throw new Error(data.error || "Request failed");
    const { text, result } = splitResult(data.reply);
    state.messages.push({ role: "assistant", content: data.reply });
    addMsg("tutor", text);
    if (result) recordResult(result);
    if (mode === "Quiz" && /quiz complete/i.test(text)) { state.stats.quizDone = true; updateSidebar(); saveSession(); }
  } catch (e) {
    typing.remove();
    state.messages.pop();
    toast(e.message || "Something went wrong");
  } finally {
    setBusy(false);
  }
}

function splitResult(reply) {
  const m = reply.match(/<result>\s*(\{[\s\S]*?\})\s*<\/result>/);
  let result = null;
  if (m) { try { result = JSON.parse(m[1]); } catch {} }
  const text = reply.replace(/<result>[\s\S]*?<\/result>/g, "").replace(/<result>[\s\S]*$/, "").trim();
  return { text, result };
}

// ---------- profile tracking ----------
function recordResult(r) {
  const s = state.stats;
  const score = Math.max(0, Math.min(10, Number(r.score) || 0));
  const ok = r.verdict === "correct" || score >= 7;
  s.attempted++; if (ok) s.correct++;
  s.scores.push(score);
  s.streak = ok ? s.streak + 1 : 0;
  s.bestStreak = Math.max(s.bestStreak, s.streak);
  const skill = String(r.skill || "general").slice(0, 40).toLowerCase();
  s.skills[skill] = s.skills[skill] || { ok: 0, total: 0 };
  s.skills[skill].total++; if (ok) s.skills[skill].ok++;
  if (ok && /star/i.test(skill + state.topic)) s.starGood++;
  if (!state.topics.includes(state.topic)) state.topics.push(state.topic);
  updateSidebar();
  saveSession();
}

function badges() {
  const s = state.stats, b = [];
  if (s.attempted >= 1) b.push("First Answer");
  if (s.starGood >= 3) b.push("STAR Star");
  if (s.bestStreak >= 5) b.push("5-Streak");
  if (s.quizDone) b.push("Quiz Finisher");
  return b;
}

function splitSkills(skills) {
  const strong = [], weak = [];
  Object.entries(skills).forEach(([k, v]) => {
    const p = v.ok / v.total;
    if (p >= 0.7) strong.push(k); else if (p < 0.5) weak.push(k);
  });
  return { strong, weak };
}
function fillList(id, arr) {
  const ul = $(id);
  ul.innerHTML = arr.length ? arr.map((x) => `<li>${escapeHtml(x)}</li>`).join("") : '<li class="muted">Not enough data yet</li>';
}

function updateSidebar() {
  const s = state.stats;
  $("sAtt").textContent = s.attempted;
  $("sOk").textContent = s.correct;
  $("sAvg").textContent = s.scores.length ? avg(s.scores).toFixed(1) : "–";
  const { strong, weak } = splitSkills(s.skills);
  fillList("strong", strong); fillList("weak", weak);
  drawChart();
  const bd = badges();
  $("badges").innerHTML = bd.length ? bd.map((x) => `<span class="badge">${escapeHtml(x)}</span>`).join("") : '<span class="muted">None yet</span>';
}

const scoreColor = (v) => (v >= 7 ? GREEN : v >= 4 ? AMBER : RED);

function drawChart() {
  const svg = $("chart"), sc = state.stats.scores, W = 240, H = 90, pad = 8;
  if (!sc.length) { svg.innerHTML = '<text x="120" y="50" text-anchor="middle" fill="#6b7a82" font-size="11">No answers yet</text>'; return; }
  const slot = (W - pad * 2) / sc.length, bw = Math.min(24, slot - 3);
  svg.innerHTML = sc.map((v, i) => {
    const h = (v / 10) * (H - 2 * pad);
    return `<rect x="${pad + i * slot}" y="${H - pad - h}" width="${bw}" height="${Math.max(h, 1)}" rx="2" fill="${scoreColor(v)}"><title>Answer ${i + 1}: ${v}/10</title></rect>`;
  }).join("");
}

// ---------- progress view ----------
function drawTrend(h) {
  const svg = $("trend"), W = 520, H = 220, L = 34, R = 14, T = 14, B = 30;
  const pts = h.slice(-12).map((x) => avg(x.scores));
  let g = "";
  for (let v = 0; v <= 10; v += 5) {
    const y = T + (1 - v / 10) * (H - T - B);
    g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#cfe5d5" stroke-dasharray="3 3"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="#6b7a82">${v}</text>`;
  }
  if (!pts.length) {
    svg.innerHTML = g + `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#6b7a82" font-size="13">No sessions yet</text>`;
    return;
  }
  const xs = (i) => (pts.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (pts.length - 1));
  const ys = (v) => T + (1 - v / 10) * (H - T - B);
  const line = pts.map((v, i) => `${xs(i)},${ys(v)}`).join(" ");
  g += `<polyline points="${line}" fill="none" stroke="${GREEN}" stroke-width="2.5"/>`;
  g += pts.map((v, i) => `<circle cx="${xs(i)}" cy="${ys(v)}" r="4.5" fill="#fff" stroke="${GREEN}" stroke-width="2"><title>Session ${i + 1}: ${v.toFixed(1)}/10</title></circle><text x="${xs(i)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#6b7a82">${i + 1}</text>`).join("");
  svg.innerHTML = g;
}

function renderProgress() {
  const h = loadHistory();
  const answers = h.reduce((a, x) => a + x.attempted, 0);
  const correct = h.reduce((a, x) => a + x.correct, 0);
  const all = h.flatMap((x) => x.scores);
  $("kSessions").textContent = h.length;
  $("kAnswers").textContent = answers;
  $("kAcc").textContent = answers ? Math.round((correct / answers) * 100) + "%" : "–";
  $("kAvg").textContent = all.length ? avg(all).toFixed(1) : "–";
  drawTrend(h);

  const merged = {};
  h.forEach((x) => Object.entries(x.skills || {}).forEach(([k, v]) => {
    merged[k] = merged[k] || { ok: 0, total: 0 };
    merged[k].ok += v.ok; merged[k].total += v.total;
  }));
  const { strong, weak } = splitSkills(merged);
  fillList("hStrong", strong); fillList("hWeak", weak);

  const tb = document.querySelector("#histTable tbody");
  tb.innerHTML = h.slice().reverse().map((x) => {
    const d = new Date(x.date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    return `<tr><td>${escapeHtml(d)}</td><td>${escapeHtml((x.topics || []).join(", ") || "–")}</td><td>${escapeHtml(x.level)}</td><td>${x.correct}/${x.attempted}</td><td>${avg(x.scores).toFixed(1)}</td></tr>`;
  }).join("");
  $("histEmpty").hidden = h.length > 0;
  $("histTable").hidden = h.length === 0;
}

// ---------- views ----------
function showView(v) {
  document.querySelectorAll("#views button").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
  $("app").hidden = v !== "tutor" || $("setup").dataset.started !== "1";
  $("setup").hidden = v !== "tutor" || $("setup").dataset.started === "1";
  $("progress").hidden = v !== "progress";
  if (v === "progress") renderProgress();
}
$("views").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) showView(b.dataset.view); });

// ---------- flow ----------
function startMode() {
  state.messages = [];
  $("chat").innerHTML = "";
  const kick = {
    Learn: `Teach me about: ${state.topic}.`,
    Practice: `Start practice on: ${state.topic}. Ask me the first question.`,
    Quiz: `Start the 5-question quiz on: ${state.topic}.`,
    Mock: `Start the mock interview. Focus: ${state.topic}.`
  }[state.mode];
  ask(kick, { hidden: true });
}

function showSetupNote() {
  const h = loadHistory(), n = $("setupHistory");
  if (!h.length) { n.hidden = true; return; }
  const answers = h.reduce((a, x) => a + x.attempted, 0);
  n.textContent = `Welcome back! You have ${h.length} saved session${h.length > 1 ? "s" : ""} and ${answers} answers on record. See "My Progress" after you start.`;
  n.hidden = false;
}

$("setupForm").addEventListener("submit", (e) => {
  e.preventDefault();
  state.profile = { name: $("name").value.trim(), role: $("role").value };
  state.level = $("level").value;
  state.topic = $("topic").value;
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify({ name: state.profile.name, role: state.profile.role, level: state.level })); } catch {}
  $("topicSwitch").innerHTML = $("topic").innerHTML;
  $("topicSwitch").value = state.topic;
  $("levelSwitch").value = state.level;
  state.sessionId = Date.now(); state.topics = []; state.stats = freshStats();
  state.mode = "Learn";
  document.querySelectorAll("#modes button").forEach((x) => x.classList.toggle("active", x.dataset.mode === "Learn"));
  $("setup").dataset.started = "1";
  $("views").hidden = false;
  showView("tutor");
  updateSidebar();
  startMode();
});

$("modes").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b || state.busy) return;
  document.querySelectorAll("#modes button").forEach((x) => x.classList.toggle("active", x === b));
  state.mode = b.dataset.mode;
  startMode();
});
$("topicSwitch").addEventListener("change", (e) => { if (state.busy) return; state.topic = e.target.value; startMode(); });
$("levelSwitch").addEventListener("change", (e) => { if (state.busy) return; state.level = e.target.value; startMode(); });

$("chatForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const t = $("input").value.trim(); if (!t) return;
  $("input").value = "";
  ask(t);
});
$("input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("chatForm").requestSubmit(); }
});
$("hintBtn").addEventListener("click", () => ask("Can I get a hint? (Please don't give the full answer yet.)"));
$("nextBtn").addEventListener("click", () => ask("Next question please."));
$("endBtn").addEventListener("click", () => {
  const s = state.stats;
  saveSession();
  const skills = Object.entries(s.skills).map(([k, v]) => `${k}: ${v.ok}/${v.total}`).join("; ") || "none";
  ask(
    `END SESSION. Please give me a "Today's Performance" report using these tracked stats: questions attempted ${s.attempted}, correct ${s.correct}, scores ${JSON.stringify(s.scores)}, skills (correct/total): ${skills}. Include: attempted/correct, strengths, needs improvement, and one recommended next lesson. This is a request, not an answer, so no result tag.`,
    { mode: "Learn" }
  );
});
$("newBtn").addEventListener("click", () => {
  if (state.busy) return;
  saveSession();
  $("setup").dataset.started = "0";
  $("name").value = state.profile.name;
  showSetupNote();
  showView("tutor");
});
$("clearHist").addEventListener("click", () => {
  if (confirm("Delete all saved session history from this browser?")) {
    try { localStorage.removeItem(HIST_KEY); } catch {}
    renderProgress();
  }
});

// ---------- init ----------
(function init() {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY));
    if (p) { $("name").value = p.name || ""; if (p.role) $("role").value = p.role; if (p.level) $("level").value = p.level; }
  } catch {}
  showSetupNote();
  drawChart();
})();
