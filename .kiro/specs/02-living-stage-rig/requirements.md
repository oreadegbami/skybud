# Spec 02: Borderless Split-Screen Visual Stage & Deterministic Solvers

## EARS Requirements
- **REQ-2.1:** WHEN a chat turn returns `visualAction === 'replace'` with a `motion_scene`, THE SYSTEM SHALL animate curved SVG elements at 60 FPS with `drawOn` reveals and zero harsh white box borders.
- **REQ-2.2:** WHEN a user asks an algebraic or arithmetic math question, THE SYSTEM SHALL render step-by-step animated equations on `math_board` (online via Gemini or offline via zero-`eval` `trySolveMathOffline`).
- **REQ-2.3:** WHEN a visual has `kind === 'circuit_lab'`, THE SYSTEM SHALL run the deterministic MNA transient solver (`src/sim/circuitMna.ts`) and render live current pulses + oscilloscope waveform responding to sliders.
- **REQ-2.4:** WHEN a chat turn returns `visualAction === 'clear'`, THE SYSTEM SHALL clear any stale visual so previous animations never repeat on unrelated prompts.
