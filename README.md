# Intervu – AI Interview Tutor

**Learner:** final-year students / freshers (age ~20–25) preparing for software & IT job interviews.
**Problem:** they know the material but ramble, skip structure (STAR), and have nobody to practice with.
**How the tutor helps:** explains what interviewers look for, asks questions, scores answers, gives hints before answers, tracks strengths/weaknesses and recommends the next lesson.

## Features
- Setup: name, target role, level (Beginner/Intermediate/Advanced), topic (8 topics)
- Modes: Learn, Practice, Quiz (5 Qs), Mock Interview
- Answer evaluation with verdict, hints and model answers
- Live progress sidebar: attempted/correct/avg, strong areas, needs practice, score chart, badges
- "End session" → Today's Performance report + recommended next lesson

## Run locally
```
npm install
copy .env.example .env     # then put your free Groq key (console.groq.com/keys) in .env
npm start                  # http://localhost:3000
```
The token stays on the server (`server.js`); the browser never sees it. It uses any OpenAI-compatible API; default is Groq's free tier (`openai/gpt-oss-120b`). Change provider/model with `LLM_URL` and `MODEL`.

## Deploy (Vercel, free, no card)
1. Push this repo to GitHub (`.env` is gitignored).
2. vercel.com → sign in with GitHub → **Add New → Project** → import the repo. Framework preset: **Other**; leave build settings empty.
3. Under **Environment Variables** add `LLM_API_KEY` (your Groq key), then **Deploy**.

`public/` is served as static files and `api/chat.js` runs as a serverless function (shared logic in `chat-handler.js`). `server.js` is only for local development.

## Test checklist
Correct / weak / rambling answers · off-topic ("write a poem") · typos · "just give me the answer" · very easy/hard levels · prompt injection · missing API key (clean error) · `<result>` tag never visible.
