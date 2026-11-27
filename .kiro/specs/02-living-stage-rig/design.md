# Design 02: Living Stage (`src/stage/LivingStage.tsx`)
- Renders snapped notebook page backdrop + individual lifted ink overlays + companion rig.
- Consumes `LivingScene.steps` via a deterministic timeline player with Next/Prev scrubbing for Study Notes.
- Role 2 (Frontend Engineer) upgrades the starter 2D Canvas rig to PixiJS v8 `MeshPlane` 10-joint bone deformation and `matter-js` vehicle suspension without changing `src/core/schema.ts`.
