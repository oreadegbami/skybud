# SkyMate Mobile-First UX Steering (v0.4)

- **Gemini / Hark 50/50 Split Ergonomics:** Clean borderless dark obsidian (`#0b0d12`) shell with a draggable horizontal split divider (28%–68%) between the live top visual stage and bottom multi-turn chat stream.
- **Full-Screen Expandable Notebook:** `SketchPad.tsx` opens at `100dvh` with vertical page expansion (+ Add More Writing Space up to 3200px) and explicit Draw vs. Pan mode so single-finger drawing never fights scrolling.
- **WebView-Resilient Media Capture:** Never hide `<input type="file">` with `display: none`; use a label-wrapped transparent overlay plus `getUserMedia` camera capture with graceful in-app browser hints.
- **Synchronous Audio Priming:** Always unlock `AudioContext` synchronously inside click/tap handlers BEFORE any `await fetch('/api/...')` call so mobile Chrome and iOS Safari play character voices reliably.
