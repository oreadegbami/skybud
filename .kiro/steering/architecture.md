# SkyMate Architecture Steering

## Core Invariants (Non-Negotiable)
1. **No `eval()` or Raw Generated Code:** Gemini NEVER outputs raw JS/HTML. All AI responses and offline presets MUST compile to the Zod-validated `LivingScene` or `CharacterRig` JSON contracts in `src/core/schema.ts`.
2. **Vercel 4.5 MB Payload Guard:** All cropped notebook images MUST be downscaled client-side to `<= 1024px` max edge and JPEG-compressed (`< 300 KB`) inside `src/vision/extractInk.ts` before hitting `/api/*`.
3. **Offline-First Graceful Degradation:** If `/api/*` fails, times out, or returns `429`, `src/ai/client.ts` MUST fall back cleanly to deterministic local scene compilation so the app never dead-ends during judging or mobile data drops.
4. **Preserve Real Ink:** Never replace the user's hand-drawn character or sketch with generic stock sprites; always render and deform the user's actual lifted RGBA ink cutout.
5. **Parallel Folder Ownership:**
   - Core/Vision/Sim/DB: `src/core/`, `src/vision/`, `src/sim/`, `src/db/`
   - Canvas/Rigging/UI: `src/stage/`, `src/ui/`
   - Gemini/Vercel Functions: `api/`, `src/ai/`
