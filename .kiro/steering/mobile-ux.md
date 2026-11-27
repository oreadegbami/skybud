# SkyMate Mobile-First UX Steering (v1.0)

- **Stage-First Layout:** The living animated canvas is the hero (~80% of the screen), not a dark-mode chatbot thread.
- **Expandable Notebook Pad:** `src/vision/notebookCanvas.ts` supports vertical growth up to `3200px` and tight ink-crop export (`<= 1024px` JPEG) so handwriting stays sharp for Gemini Vision.
- **Synchronous Audio Priming:** Role 2/3 must unlock `AudioContext` synchronously inside user tap handlers before awaiting `/api/*`.
