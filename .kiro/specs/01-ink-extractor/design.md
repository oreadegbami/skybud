# Design 01: Pure TypeScript CV Pipeline (`src/vision/extractInk.ts`)

1. Downscale crop to working buffer (`<= 512px` max dimension for instant mobile CV, separate `<= 1024px` JPEG for Gemini vision).
2. Separable `O(W*H)` running-sum box blur (`radius = 20px`) per R, G, B channel → reflectance `refl = pixel / bg`.
3. Weighted absorbance score: `score = 0.45 * absB + 0.35 * absG + 0.20 * absR` (maximizes separation between dark blue/black biro and pale cyan notebook lines).
4. Tilt estimation across `-12°..+12°` maximizing row 30th-percentile variance; rotate buffer to align rules horizontally.
5. Subtract `min(rowP25, 0.22) * ruleStrength` per row; run two-threshold hysteresis connected components (seed + grow) and drop dust `< 8 px`.
6. Emit transparent RGBA cutout canvas, neon preview, bounding box, and candidate circular features (wheels/joints).
