# SkyMate (v0.1 Foundation)

**Draw your friend into existence. Bring any notebook page to life.**

Phone-first Living Notebook PWA built for **Kiroween 2026 (Frankenstein Category)** and commercial launch on **Vercel**.

## Quick Start (Local)
```bash
npm install
cp .env.example .env.local   # Add your GEMINI_API_KEY (optional — Offline + Sample Mode works without it!)
npm test                     # Runs Vitest + fast-check Property-Based Tests
npm run dev                  # Opens on http://localhost:5173 (use --host URL on your phone!)
```

## Deploy to Vercel
1. Push this repo to GitHub (keep `.kiro/` committed at the root!).
2. Import the repo in Vercel (Framework: **Vite**, Build: `npm run build`, Output: `dist`).
3. Add `GEMINI_API_KEY` in Vercel Project Settings → Environment Variables.
4. Open the Vercel HTTPS URL on your phone and tap **Snap Page** or **Try Samples**.

## 3-Person Sprint Folder Ownership (Zero Merge Conflicts)
| Role | Owner | Folders |
| :--- | :--- | :--- |
| **Role 1: Vision, Core & Offline Sim** | Founder | `.kiro/`, `src/core/`, `src/vision/`, `src/sim/`, `src/db/` |
| **Role 2: Living Stage & Mobile UI** | Frontend Engineer | `src/stage/`, `src/ui/`, `src/styles.css` |
| **Role 3: Gemini Director & Vercel API** | AI / Backend Engineer | `api/`, `src/ai/` |
