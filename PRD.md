# SkyMate — Product Requirements Document (v1.0 Clean Reset)

**Tagline:** Draw it. Snap it. Watch your notebook come alive.  
**Target:** Kiroween 2026 (Frankenstein Category — Dec 4 deadline) & Mobile-First PWA Launch on Vercel.

## 1. Core Product Vision
SkyMate is a **visual-first living notebook**, not a chatbot. When a user sketches on the expandable pad or snaps a real lined-paper notebook page, the animated stage owns the screen (~80%) and brings *their actual lifted ink* to life in under 2 seconds using deterministic, unbreakable choreography primitives directed by Gemini.

### Non-Negotiable Anti-Drift Rules
1. **Stage First, Not Chat First:** No "Deep coding mode", no walls of roleplay text, no generic chatbot clutter.
2. **Zero Raw SVG/Code Generation:** Gemini NEVER writes raw JS, HTML, or fragile SVG paths. Gemini only emits strict, Zod-validated `LivingScene` JSON (`src/core/schema.ts`) directing the user's lifted ink and deterministic stage effects.
3. **No `matter-js` / Pedal Mini-Games:** Dropped rigid-body truck physics and `Gas`/`Reverse` buttons to keep the mobile bundle fast and focused on expressive animation.
4. **Anti-Sticky Stage:** Every turn carries an explicit `visualAction: 'replace' | 'clear' | 'keep'` so stale animations never loop onto unrelated prompts.
5. **Honest Companion Voice:** Distinct character voices (Gemini TTS with 44-byte WAV header) that admit when handwriting or slang is unreadable instead of hallucinating.

## 2. The Three Locked Product Loops (`SceneIntent`)
| Intent | User Action | What Happens on Stage |
| :--- | :--- | :--- |
| **`character`** | Draw or snap a character/stickman | Lifts ink off lined paper, auto-rigs joints (`CharacterRig`), wakes up with breathing/sway motion and character voice. |
| **`explainer`** | Snap or draw notes, math, circuits, or diagrams | YouTube-style visual walkthrough using `spotlight`, `flow` pulses/arrows, `mathStep`, and `drawCallout` synced to voice. Automatically attaches the deterministic MNA transient solver (`circuitMna.ts`) + V/R/C sliders when the page is an RLC circuit. |
| **`story_scene`** | Draw any expressive doodle (two friends holding hands, a car, a heart) or write a short story prompt | Compiles into a 3–5 beat animated vignette using `animateObject` (glide, bounce, sway, pulse, spin), `camera` (pan/zoom), `setMood` (warm bloom, rain, stars, hearts, sparks), and short spoken narration. |

## 3. Strict 3-Person Team Ownership (Zero Merge Conflicts)
| Role | Owner | Owned Folders | Responsibility |
| :--- | :--- | :--- | :--- |
| **Role 1: Vision, Core, Sim & DB** | Founder | `PRD.md`, `.kiro/`, `src/core/`, `src/vision/`, `src/sim/`, `src/db/`, `tests/` | Frozen Zod contracts (`schema.ts`), lined-paper ink extraction, expandable pad crop math, MNA circuit solver, offline math/story builders, personas, IndexedDB store, offline fixtures, PBT test suite. |
| **Role 2: Living Stage & Mobile UI** | Frontend Engineer | `src/stage/`, `src/ui/`, `src/styles.css`, `src/App.tsx` | Canvas 2D Living Stage implementing `LivingScene` choreography steps, clean dark mobile UI, full-screen expandable notebook pad, capture sheet, and clip export. |
| **Role 3: Gemini Director & API** | AI / Backend Engineer | `api/`, `src/ai/` | Vercel Functions (`/api/direct-scene`, `/api/rig-character`, `/api/speak`, `/api/health`), Gemini multimodal prompting against `LivingSceneSchema`, WAV wrapping, and single-channel TTS client. |

## 4. Technical Guardrails
- **Payload Cap:** All uploaded notebook images are tight-cropped around ink and downscaled to `<= 1024px` JPEG (< 300 KB, well under Vercel's 4.5 MB limit).
- **Offline-First Resilience:** Built-in sample fixtures, offline algebra/arithmetic solver (zero `eval()`), offline MNA RLC solver, and offline story vignette builder guarantee the demo never dies on spotty Wi-Fi.
- **Kiro Compliance:** `.kiro/steering/`, `.kiro/specs/`, and `.kiro/hooks/` stay committed at repo root and aligned with `src/core/schema.ts`.
