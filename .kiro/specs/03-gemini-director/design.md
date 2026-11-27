# Design 03: Vercel Serverless Proxy (`api/*.ts`) & Client (`src/ai/client.ts`)
- Uses `@google/genai` v3.6+ with `responseMimeType: 'application/json'`.
- `api/rig-character.ts` → `gemini-3.8-flash`
- `api/direct-scene.ts` → `gemini-3.8-flash`
- `api/chat-turn.ts` → `gemini-3.5-flash-lite`
- `api/speak.ts` → `gemini-3.8-flash-tts`
- Memory persisted in IndexedDB (`src/db/notebookStore.ts`) and injected into scene/chat context.
