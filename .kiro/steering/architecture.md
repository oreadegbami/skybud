# SkyMate Architecture Steering (v0.4)

## Core Invariants (Non-Negotiable)
1. **No `eval()` or Raw Generated Code:** Gemini NEVER outputs raw JS/HTML. All AI responses compile to Zod-validated `ChatTurnResponse` / `VisualStagePayload` (`src/core/visualSchema.ts`) or legacy `LivingScene` (`src/core/schema.ts`) contracts.
2. **Anti-Sticky Stage Contract:** Every chat turn resolves the top stage via `resolveNextStageVisual()` using explicit `visualAction: 'replace' | 'clear' | 'keep'`, ensuring stale visuals never repeat on unrelated prompts.
3. **Vercel 4.5 MB Payload Guard:** All cropped notebook images and expandable SketchPad exports MUST be tight-cropped around ink and downscaled client-side to `<= 1024px` max edge JPEG before hitting `/api/*`.
4. **Offline-First Graceful Degradation:** If `/api/*` fails, times out, or returns `429`, `src/ai/client.ts` falls back cleanly to deterministic offline solvers (algebra/arithmetic, MNA RLC circuits, storyboards, honest blunt replies) without misclassifying handwriting as drawings.
5. **Smart Complexity Routing:** `api/_lib/gemini.ts` routes coding, math, vision, and Deep-mode prompts across `gemini-3.8-flash` and `gemini-4-hydrogen` with `gemini-3.5-flash-lite` fallback.
6. **Borderless Declarative Motion Engine:** `src/stage/SplitVisualStage.tsx` renders `motion_scene` via retina SVG (`src/stage/motionEngine.ts`) with `drawOn` stroke reveals and automatic white-border softening; `circuit_lab` runs deterministic MNA (`src/sim/circuitMna.ts`).
7. **Single-Channel Character Voice:** `api/speak.ts` wraps raw 24 kHz 16-bit mono PCM in a 44-byte RIFF/WAV header and maps every built-in or custom persona to a validated Gemini prebuilt voice; `src/ai/client.ts` enforces abortable single-channel playback.
8. **Server-Side Contract Validation:** All `/api/*` endpoints validate Gemini JSON through Zod schemas and use explicit `.js` ESM relative import extensions for Vercel Node runtime compatibility.
