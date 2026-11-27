# Spec 03: Smart Model Routing, Open-Ended Personas & Character Voice

## EARS Requirements
- **REQ-3.1:** WHEN a user submits a prompt or image to `/api/chat-turn`, THE SERVER SHALL select an ordered model chain (`gemini-3.8-flash`, `gemini-4-hydrogen`, `gemini-3.5-flash-lite`) based on complexity and the user's `Deep` toggle.
- **REQ-3.2:** WHEN a user casts any custom character or role in `PersonaPickerSheet`, THE SYSTEM SHALL auto-infer a fitting Gemini TTS voice and accent color, persist the persona to IndexedDB (`customPersonas`), and inject radical honesty + unknown-term admission rules into the system prompt.
- **REQ-3.3:** WHEN speaking a reply via `/api/speak`, THE SERVER SHALL synthesize audio using the active persona's `voiceName` and wrap headerless 24 kHz PCM in a canonical 44-byte RIFF/WAV header.
