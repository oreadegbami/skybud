# Spec 02: Frozen 3-Intent LivingScene Contract & Deterministic Solvers

- **REQ-2.1:** WHEN `parseLivingScene()` receives arbitrary or malformed AI JSON, IT SHALL NEVER throw and SHALL always return a Zod-valid `LivingScene` across `character | explainer | story_scene`.
- **REQ-2.2:** WHEN an `explainer` scene uses `simulation: 'rlc_mna'`, `solveSeriesRlcMna()` SHALL conserve KCL/KVL to `< 1e-10` with zero `NaN`s across random valid R, L, C, V parameters.
- **REQ-2.3:** WHEN an offline math expression is passed to `trySolveMathOffline()`, IT SHALL compile into an `explainer` `LivingScene` using `mathStep` ops without calling `eval()` or `new Function()`.
- **REQ-2.4:** WHEN `resolveNextScene()` receives `visualAction: 'clear'`, IT SHALL return `null` so previous scenes never stick across unrelated turns.
