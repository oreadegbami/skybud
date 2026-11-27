# Design 02: Living Stage (`src/stage/LivingStage.tsx`)
- Renders snapped notebook page backdrop + individual lifted ink overlays + companion rig.
- Consumes `LivingScene.steps` via a deterministic timeline player with Next/Prev scrubbing for Study Notes.
- Role 2 (Frontend Engineer) keeps the Canvas 2D renderer (PixiJS dropped in v0.2) and drives Toybox vehicles with `matter-js` rigid bodies + axle-spring suspension without changing `src/core/schema.ts`.
