# Spec 02: Living Stage, Character Rig & Deterministic Simulation

## EARS Requirements
- **REQ-2.1:** WHEN a valid `CharacterRig` is loaded, THE SYSTEM SHALL animate the user's actual transparent ink cutout (breathing, walking, waving, pointing, mood shifts) at `>= 30 FPS` on mobile browsers.
- **REQ-2.2:** WHEN a `LivingScene` has `intent === 'circuit'`, THE SYSTEM SHALL run the deterministic MNA transient solver (`src/sim/circuitMna.ts`) and render live current pulses + voltage/current waveforms responding to user sliders.
- **REQ-2.3:** WHEN a `LivingScene` has `intent === 'toybox'`, THE SYSTEM SHALL attach rigid-body physics (`matter-js`) to vehicle/prop cutouts and provide on-screen drive pedals.
- **REQ-2.4:** WHEN a user taps "Record 15s Clip", THE SYSTEM SHALL capture the canvas stream via `MediaRecorder` and download a shareable video clip.
