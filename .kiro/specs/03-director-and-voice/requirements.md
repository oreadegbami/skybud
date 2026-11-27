# Spec 03: Persona Casting & Director Handoff (Role 3 Interface)

- **REQ-3.1:** `src/core/personas.ts` SHALL provide distinct validated Gemini TTS voices (`ALLOWED_VOICE_NAMES`) for all built-in personas and deterministic auto-voice inference (`inferPersonaDefaults()`) for any custom cast character.
- **REQ-3.2:** Role 3's `/api/direct-scene` SHALL validate Gemini output against `LivingSceneSchema` and instruct the model to admit unreadable handwriting or unknown terms rather than hallucinating objects.
