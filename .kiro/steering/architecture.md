# SkyMate Architecture Steering (v1.0 Clean Reset)

## Strict 3-Role Partitioning
- **Role 1 (Vision, Core, Sim, DB, Specs):** `PRD.md`, `.kiro/`, `src/core/`, `src/vision/`, `src/sim/`, `src/db/`, `tests/`.
- **Role 2 (Living Stage & Mobile UI):** `src/stage/`, `src/ui/`, `src/styles.css`, `src/App.tsx`.
- **Role 3 (Gemini Director & Vercel API):** `api/`, `src/ai/`.

## Non-Negotiable Invariants
1. **Frozen 3-Intent Contract (`src/core/schema.ts`):** Every scene is one of `character`, `explainer`, or `story_scene`. No `toybox` vehicle mini-game and no `matter-js` physics bloat.
2. **Zero Raw SVG/Code Generation:** Gemini NEVER emits raw JS/HTML/SVG paths. It only outputs Zod-validated `LivingScene` choreography steps (`setMood`, `camera`, `animateObject`, `spotlight`, `flow`, `mathStep`, `drawCallout`, `pulseCircuit`, `speak`).
3. **Anti-Sticky Stage:** Every turn resolves via `resolveNextScene(current, incoming, visualAction)` so stale visuals never repeat on unrelated prompts.
4. **Vercel Payload Guard:** All cropped photos and expandable notebook exports (`notebookCanvas.ts`) are downscaled to `<= 1024px` JPEG before upload.
5. **Deterministic Offline Fallbacks:** Algebra (`mathSolver.ts`, zero `eval()`), RLC circuits (`circuitMna.ts`, KCL residual `< 1e-10`), story vignettes (`storyBuilder.ts`), and sample fixtures (`sampleFixtures.ts`) work 100% offline.
