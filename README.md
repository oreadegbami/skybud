# SkyMate (v0.4)

**Honest living notebook companion with live vector animations, math whiteboards, RLC circuit simulation, storyboards, and open-ended character voices.**

Phone-first PWA built for **Kiroween 2026 (Frankenstein Category)** and commercial launch on **Vercel**.

## What's New in v0.4
- **Clean 50/50 Split-Screen UI:** Borderless Gemini/Hark-inspired dark workspace with a draggable horizontal divider, slide-out Notebooks sidebar, and floating pill composer.
- **Declarative Vector Motion Engine (`motion_scene`):** Borderless 60 FPS SVG animation engine supporting curved bezier paths, stroke-by-stroke `drawOn` reveals, and smooth keyframes — zero `eval()`, zero harsh white box borders.
- **Anti-Sticky Visual Stage:** Explicit `visualAction: 'replace' | 'clear' | 'keep'` prevents old animations from repeating on unrelated follow-up prompts, and handwritten scribbles are read as text first instead of being misclassified as drawings.
- **Full-Screen Expandable Notebook Pad (`SketchPad.tsx`):** `100dvh` writing/drawing canvas with **+ Add More Writing Space** (up to 3200px tall), Pan/Draw toggle, light paper / dark board switch, and tight ink-crop export for sharp Gemini Vision reading.
- **Smart Complexity Routing + Deep Mode:** Routes everyday and hard engineering/coding prompts to `gemini-3.8-flash` and `gemini-4-hydrogen` (with `gemini-3.5-flash-lite` fallback) plus a manual **Deep** toggle in the composer.
- **Open-Ended Persona Casting & Voice Sync:** Cast any character or role with auto-matched Gemini TTS voices, one-tap voice preview, and an unlimited persistent IndexedDB roster (`customPersonas`).

## Quick Start (Local)
```bash
npm install
cp .env.example .env.local   # Add your GEMINI_API_KEY (optional — Offline Mode works without it!)
npm test                     # Runs Vitest + fast-check Property-Based Tests
npm run build                # TypeScript check + Vite production bundle
npm run dev                  # Opens on http://localhost:5173
```

## Deploy to Vercel
1. Push this repo to GitHub (keep `.kiro/` committed at the root).
2. Import in Vercel (Framework: **Vite**, Build: `npm run build`, Output: `dist`).
3. Set `GEMINI_API_KEY` in Vercel Project Settings → Environment Variables.

## License
MIT. See `LICENSE`.
