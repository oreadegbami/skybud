# SkyMate Mobile-First UX Steering

- **Phone-First Ergonomics:** Primary interactions (Snap Page, Crop, Clean Lines slider, Pedals, Push-to-Talk, Record Clip) must stay within comfortable thumb reach with `>= 44px` tap targets.
- **Synchronous Audio Priming:** Always unlock `AudioContext` synchronously inside click/tap handlers BEFORE any `await fetch('/api/...')` call so mobile Chrome and iOS Safari never block companion voice playback.
- **60 FPS Mid-Range Android Budget:** Keep CV extraction under 250 ms per crop on mid-range ARM CPUs (use O(N) separable box blur, never giant OpenCV WASM bundles).
- **Zero-Friction Samples:** Keep 4 instant Sample Notebook fixtures accessible from the Home screen so judges on laptops can verify every loop in one tap without grabbing a pen.
