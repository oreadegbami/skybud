# Spec 03: Gemini Multimodal Director & Episodic Memory

## EARS Requirements
- **REQ-3.1:** WHEN a compressed sketch is posted to `/api/rig-character`, THE SERVER SHALL call `gemini-3.8-flash` with structured JSON output and return a Zod-validated `CharacterRig`.
- **REQ-3.2:** WHEN a notebook page crop + optional user prompt + last 5 episodic memories are posted to `/api/direct-scene`, THE SERVER SHALL return a Zod-validated `LivingScene`.
- **REQ-3.3:** IF the Gemini API returns malformed JSON, times out, or exceeds rate limits, THE CLIENT SHALL fall back to deterministic offline scene compilation with zero unhandled exceptions.
- **REQ-3.4:** THE SERVER SHALL never expose `GEMINI_API_KEY` to browser bundles and SHALL enforce per-IP rate limiting.
