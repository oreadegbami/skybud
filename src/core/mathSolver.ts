import type { ChoreographyStep, LivingScene, Point2D } from './schema';

export interface SolvedMathResult {
  scene: LivingScene;
  answerText: string;
}

function fmt(n: number): string {
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return Number(n.toFixed(4)).toString();
}

function sampleCurve(
  fn: (x: number) => number,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  steps = 20,
): Point2D[] {
  const pts: Point2D[] = [];
  const ox = 0.16;
  const oy = 0.78;
  const w = 0.68;
  const h = 0.5;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = xMin + t * (xMax - xMin);
    const y = fn(x);
    const nx = ox + ((x - xMin) / (xMax - xMin)) * w;
    const ny = oy - ((y - yMin) / (yMax - yMin)) * h;
    pts.push([
      Math.max(0.05, Math.min(0.95, Number(nx.toFixed(4)))),
      Math.max(0.12, Math.min(0.86, Number(ny.toFixed(4)))),
    ]);
  }
  return pts;
}

interface PolyTerm {
  coeff: number;
  power: number;
}

function parsePolynomial(raw: string, variable = 'x'): PolyTerm[] | null {
  const s = raw
    .replace(/\s+/g, '')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/-/g, '+-')
    .replace(/^\+/, '');
  if (!s) return null;
  const parts = s.split('+').filter(Boolean);
  const terms: PolyTerm[] = [];

  for (const part of parts) {
    if (part.includes(variable)) {
      const m = part.match(new RegExp(`^(-?\\d*(?:\\.\\d+)?)\\*?${variable}(?:\\^(-?\\d+))?$`));
      if (!m) return null;
      const coeff = m[1] === '' ? 1 : m[1] === '-' ? -1 : Number(m[1]);
      const power = m[2] !== undefined ? Number(m[2]) : 1;
      if (!Number.isFinite(coeff) || !Number.isFinite(power)) return null;
      terms.push({ coeff, power });
    } else {
      const n = Number(part);
      if (!Number.isFinite(n)) return null;
      terms.push({ coeff: n, power: 0 });
    }
  }
  return terms.length > 0 ? terms : null;
}

function formatPoly(terms: PolyTerm[], variable = 'x'): string {
  const nonZero = terms.filter((t) => Math.abs(t.coeff) > 1e-9);
  if (nonZero.length === 0) return '0';
  return nonZero
    .map((t, idx) => {
      const sign = t.coeff < 0 ? (idx === 0 ? '-' : ' - ') : idx === 0 ? '' : ' + ';
      const absC = Math.abs(t.coeff);
      if (t.power === 0) return `${sign}${fmt(absC)}`;
      const cStr = Math.abs(absC - 1) < 1e-9 ? '' : fmt(absC);
      const pStr = t.power === 1 ? variable : `${variable}^${t.power}`;
      return `${sign}${cStr}${pStr}`;
    })
    .join('');
}

function buildCalculusIntroScene(): SolvedMathResult {
  const parabola = sampleCurve((x) => x * x, 0, 3, 0, 9.5, 22);
  // Tangent to y = x^2 at x = 1.5 -> y = 2.25, slope = 3 -> y_t(x) = 3(x - 1.5) + 2.25 = 3x - 2.25
  const tangent = sampleCurve((x) => 3 * x - 2.25, 0.8, 2.5, 0, 9.5, 10);
  const answerText =
    'Calculus boils down to two visual ideas: derivatives measure the exact slope of a curve at one point, and integrals measure the total area accumulated underneath it. For f(x) = x², the power rule drops the exponent down to give f′(x) = 2x.';

  const steps: ChoreographyStep[] = [
    { op: 'setMood', theme: 'default', particles: 'none' },
    {
      op: 'drawDiagram',
      title: 'f(x) = x²  —  Instantaneous Slope',
      clearPrevious: true,
      elements: [
        { kind: 'axes', xLabel: 'x', yLabel: 'f(x)', origin: [0.16, 0.78], width: 0.68, height: 0.5 },
        { kind: 'curve', points: parabola, color: '#60a5fa', label: 'f(x) = x²' },
      ],
    },
    {
      op: 'mathStep',
      label: 'Curve',
      expression: 'f(x) = x²',
      focusX: 0.5,
      note: 'A curve changes steepness at every x.',
    },
    { op: 'walkTo', x: 0.5, y: 0.64, durationMs: 650 },
    { op: 'interact', action: 'tap', x: 0.5, y: 0.64, durationMs: 550 },
    {
      op: 'drawDiagram',
      title: 'Tangent Line = Derivative f′(x)',
      elements: [
        { kind: 'curve', points: tangent, color: '#d97757', label: 'slope = 2x', dashed: true },
        { kind: 'node', x: 0.5, y: 0.66, w: 0.22, h: 0.08, shape: 'pill', label: 'At x=1.5, slope=3', color: '#d97757' },
      ],
    },
    { op: 'camera', zoom: 1.18, panX: 0.02, panY: 0.04, durationMs: 750 },
    {
      op: 'mathStep',
      label: 'Power Rule',
      expression: 'd/dx (x^n) = n · x^(n-1)',
      morphFrom: 'x²',
      morphTo: '2 · x^(2-1)',
      focusX: 0.54,
      note: 'Bring the exponent in front, then subtract 1 from it.',
    },
    { op: 'interact', action: 'push', x: 0.54, y: 0.56, durationMs: 600 },
    { op: 'camera', zoom: 1.0, panX: 0, panY: 0, durationMs: 700 },
    {
      op: 'mathStep',
      label: 'Derivative',
      expression: "f'(x) = 2x",
      morphFrom: '2 · x^(2-1)',
      morphTo: '2x',
      focusX: 0.5,
      highlight: "f'(x) = 2x",
      note: 'Plug in any x to get the exact tangent slope right there.',
      isFinal: true,
    },
    { op: 'interact', action: 'celebrate', x: 0.5, y: 0.6, durationMs: 850 },
    { op: 'speak', text: answerText },
  ];

  return {
    scene: {
      version: 1,
      intent: 'explainer',
      visualAction: 'replace',
      title: 'Visual Intro to Calculus',
      objects: [{ id: 'calc_curve', label: 'f(x) = x²', bbox: [0.16, 0.24, 0.68, 0.54], role: 'equation' }],
      steps,
      simulation: 'none',
      memorySummary: 'Visual calculus walkthrough showing tangent slope and power rule on f(x) = x².',
    },
    answerText,
  };
}

function trySolveCalculusOffline(input: string): SolvedMathResult | null {
  const lower = input.toLowerCase().trim();

  // General "teach me calculus" / "explain derivatives" / "explain integrals"
  if (
    /\b(teach|explain|learn|intro|what is|show me)\b.*\b(calculus|derivative|derivatives|differentiation)\b/.test(lower) &&
    !/[=^]|\bx\b/.test(lower.replace(/explain/g, ''))
  ) {
    return buildCalculusIntroScene();
  }

  // Explicit derivative request: d/dx(...), differentiate ..., derivative of ...
  const derivMatch = input.match(
    /(?:d\/d([a-zA-Z])\s*\(?([^)]+)\)?|(?:differentiate|derivative\s+of|find\s+the\s+derivative\s+of)\s+([^?.!]+))/i,
  );
  if (derivMatch) {
    const v = (derivMatch[1] || 'x').toLowerCase();
    const exprRaw = (derivMatch[2] || derivMatch[3] || '').trim();
    const poly = parsePolynomial(exprRaw, v);
    if (poly) {
      const derived: PolyTerm[] = poly
        .filter((t) => t.power !== 0)
        .map((t) => ({ coeff: t.coeff * t.power, power: t.power - 1 }));
      const origStr = formatPoly(poly, v);
      const derivStr = formatPoly(derived, v);
      const evalOrig = (x: number) => poly.reduce((acc, t) => acc + t.coeff * Math.pow(x, t.power), 0);
      const evalDeriv = (x: number) => derived.reduce((acc, t) => acc + t.coeff * Math.pow(x, t.power), 0);
      const ys = [0, 0.5, 1, 1.5, 2, 2.5].flatMap((x) => [evalOrig(x), evalDeriv(x)]);
      const yMin = Math.min(0, ...ys) - 0.5;
      const yMax = Math.max(2, ...ys) + 0.5;
      const curveOrig = sampleCurve(evalOrig, 0, 2.5, yMin, yMax, 20);
      const curveDeriv = sampleCurve(evalDeriv, 0, 2.5, yMin, yMax, 20);
      const answerText = `Applying the power rule term-by-term to ${origStr} gives d/d${v} = ${derivStr}.`;

      return {
        scene: {
          version: 1,
          intent: 'explainer',
          visualAction: 'replace',
          title: `Derivative of ${origStr}`,
          objects: [{ id: 'eq_main', label: origStr, bbox: [0.14, 0.24, 0.72, 0.54], role: 'equation' }],
          steps: [
            {
              op: 'drawDiagram',
              title: `f(${v}) vs f′(${v})`,
              clearPrevious: true,
              elements: [
                { kind: 'axes', xLabel: v, yLabel: 'y', origin: [0.16, 0.78], width: 0.68, height: 0.5 },
                { kind: 'curve', points: curveOrig, color: '#60a5fa', label: `f(${v}) = ${origStr}` },
              ],
            },
            {
              op: 'mathStep',
              label: 'Original',
              expression: `d/d${v} (${origStr})`,
              focusX: 0.5,
              note: 'Apply power rule: bring each exponent down and reduce power by 1.',
            },
            { op: 'walkTo', x: 0.48, y: 0.58, durationMs: 550 },
            { op: 'interact', action: 'push', x: 0.48, y: 0.58, durationMs: 600 },
            {
              op: 'drawDiagram',
              elements: [
                { kind: 'curve', points: curveDeriv, color: '#d97757', label: `f′(${v}) = ${derivStr}`, dashed: true },
              ],
            },
            {
              op: 'mathStep',
              label: 'Derivative',
              expression: `f′(${v}) = ${derivStr}`,
              morphFrom: origStr,
              morphTo: derivStr,
              focusX: 0.5,
              highlight: derivStr,
              note: 'Orange dashed curve shows the slope of the blue curve at every point.',
              isFinal: true,
            },
            { op: 'interact', action: 'celebrate', x: 0.52, y: 0.58, durationMs: 800 },
            { op: 'speak', text: answerText },
          ],
          simulation: 'none',
          memorySummary: `Differentiated ${origStr} -> ${derivStr} with curve and slope plot.`,
        },
        answerText,
      };
    }
  }

  // Explicit integral request: integrate ..., integral of ...
  const intMatch = input.match(/(?:integrate|integral\s+of|antiderivative\s+of)\s+([^?.!]+)/i);
  if (intMatch) {
    const exprRaw = intMatch[1].replace(/\s*dx$/i, '').trim();
    const poly = parsePolynomial(exprRaw, 'x');
    if (poly && poly.every((t) => t.power !== -1)) {
      const integrated: PolyTerm[] = poly.map((t) => ({
        coeff: t.coeff / (t.power + 1),
        power: t.power + 1,
      }));
      const origStr = formatPoly(poly, 'x');
      const intStr = `${formatPoly(integrated, 'x')} + C`;
      const evalOrig = (x: number) => poly.reduce((acc, t) => acc + t.coeff * Math.pow(x, t.power), 0);
      const ys = [0, 0.5, 1, 1.5, 2].map(evalOrig);
      const yMin = Math.min(0, ...ys) - 0.5;
      const yMax = Math.max(2, ...ys) + 0.5;
      const areaCurve = sampleCurve(evalOrig, 0, 2, yMin, yMax, 20);
      const answerText = `Raise each power by 1 and divide by the new exponent: the integral of ${origStr} dx is ${intStr}.`;

      return {
        scene: {
          version: 1,
          intent: 'explainer',
          visualAction: 'replace',
          title: `Integral of ${origStr}`,
          objects: [{ id: 'eq_main', label: origStr, bbox: [0.14, 0.24, 0.72, 0.54], role: 'equation' }],
          steps: [
            {
              op: 'drawDiagram',
              title: `Area Under ${origStr}`,
              clearPrevious: true,
              elements: [
                { kind: 'axes', xLabel: 'x', yLabel: 'f(x)', origin: [0.16, 0.78], width: 0.68, height: 0.5 },
                { kind: 'curve', points: areaCurve, color: '#34d399', label: `∫ (${origStr}) dx`, fillUnder: true },
              ],
            },
            {
              op: 'mathStep',
              label: 'Integral',
              expression: `∫ (${origStr}) dx`,
              focusX: 0.5,
              note: 'Reverse the power rule: add 1 to each exponent and divide by it.',
            },
            { op: 'walkTo', x: 0.5, y: 0.6, durationMs: 550 },
            { op: 'interact', action: 'pull', x: 0.5, y: 0.6, durationMs: 600 },
            {
              op: 'mathStep',
              label: 'Antiderivative',
              expression: `F(x) = ${intStr}`,
              morphFrom: origStr,
              morphTo: intStr,
              focusX: 0.5,
              highlight: intStr,
              note: 'Shaded region represents accumulated area; + C covers any vertical shift.',
              isFinal: true,
            },
            { op: 'interact', action: 'celebrate', x: 0.5, y: 0.6, durationMs: 800 },
            { op: 'speak', text: answerText },
          ],
          simulation: 'none',
          memorySummary: `Integrated ${origStr} dx -> ${intStr} with shaded area curve.`,
        },
        answerText,
      };
    }
  }

  return null;
}

/**
 * Offline zero-eval calculus, linear algebra & arithmetic explainer that compiles
 * directly into a `LivingScene` (`intent: 'explainer'`) with Animation-vs-Math
 * physical stickman `walkTo` + `interact` + `drawDiagram` + in-place `mathStep` morphs.
 */
export function trySolveMathOffline(input: string): SolvedMathResult | null {
  const calc = trySolveCalculusOffline(input);
  if (calc) return calc;

  const cleaned = input
    .replace(/^(please\s+)?(can you\s+)?(solve|calculate|compute|evaluate|find|what is|what's)\s+/i, '')
    .replace(/\?+$/, '')
    .trim();

  // 1. Linear equation with one variable: LHS = RHS
  const eqMatch = cleaned.match(/^([^=]+)=([^=]+)$/);
  if (eqMatch) {
    const lhsRaw = eqMatch[1].replace(/\s+/g, '');
    const rhsRaw = eqMatch[2].replace(/\s+/g, '');
    const varMatch = (lhsRaw + rhsRaw).match(/[a-zA-Z]/);
    if (varMatch) {
      const v = varMatch[0];
      const parseSide = (side: string): { coeff: number; constant: number } | null => {
        const norm = side.replace(/-/g, '+-').replace(/^\+/, '');
        const terms = norm.split('+').filter(Boolean);
        let coeff = 0;
        let constant = 0;
        for (const t of terms) {
          if (t.includes(v)) {
            const divMatch = t.match(new RegExp(`^(-?\\d*(?:\\.\\d+)?)${v}/(-?\\d+(?:\\.\\d+)?)$`));
            if (divMatch) {
              const num = divMatch[1] === '' ? 1 : divMatch[1] === '-' ? -1 : Number(divMatch[1]);
              const den = Number(divMatch[2]);
              if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null;
              coeff += num / den;
              continue;
            }
            const mulMatch = t.match(new RegExp(`^(-?\\d*(?:\\.\\d+)?)\\*?${v}$`));
            if (!mulMatch) return null;
            const c = mulMatch[1] === '' ? 1 : mulMatch[1] === '-' ? -1 : Number(mulMatch[1]);
            if (!Number.isFinite(c)) return null;
            coeff += c;
          } else {
            const n = Number(t);
            if (!Number.isFinite(n)) return null;
            constant += n;
          }
        }
        return { coeff, constant };
      };

      const L = parseSide(lhsRaw);
      const R = parseSide(rhsRaw);
      if (L && R) {
        const a = L.coeff - R.coeff;
        const b = L.constant;
        const c = R.constant;
        const startExpr = `${eqMatch[1].trim()} = ${eqMatch[2].trim()}`;
        const steps: ChoreographyStep[] = [
          { op: 'setMood', theme: 'default', particles: 'none' },
          {
            op: 'mathStep',
            label: 'Start',
            expression: startExpr,
            focusX: 0.5,
            note: `Goal: isolate ${v} cleanly.`,
          },
          { op: 'walkTo', x: 0.52, y: 0.56, durationMs: 650 },
          { op: 'interact', action: 'sit', x: 0.52, y: 0.56, targetId: 'eq_main', durationMs: 550 },
        ];

        if (Math.abs(a) < 1e-10) {
          const same = Math.abs(b - c) < 1e-10;
          const msg = same
            ? `The ${v} terms cancel out and both sides match — any value of ${v} works.`
            : `The ${v} terms cancel out leaving ${fmt(b)} = ${fmt(c)}, which is a contradiction — no solution exists.`;
          steps.push({
            op: 'mathStep',
            label: 'Result',
            expression: same ? 'Infinite solutions' : 'No solution',
            focusX: 0.5,
            isFinal: true,
          });
          steps.push({ op: 'speak', text: msg });
          return {
            scene: {
              version: 1,
              intent: 'explainer',
              visualAction: 'replace',
              title: `Equation Check (${v})`,
              objects: [{ id: 'eq_main', label: cleaned.slice(0, 60), bbox: [0.1, 0.35, 0.8, 0.3], role: 'equation' }],
              steps,
              simulation: 'none',
              memorySummary: `Checked equation "${cleaned}" (${same ? 'identity' : 'no solution'}).`,
            },
            answerText: msg,
          };
        }

        if (Math.abs(R.coeff) > 1e-10) {
          const moveSign = R.coeff > 0 ? `- ${fmt(R.coeff)}${v}` : `+ ${fmt(-R.coeff)}${v}`;
          const leftStr = `${fmt(a)}${v}${b !== 0 ? (b > 0 ? ` + ${fmt(b)}` : ` - ${fmt(-b)}`) : ''}`;
          steps.push({ op: 'walkTo', x: 0.68, y: 0.56, durationMs: 550 });
          steps.push({ op: 'interact', action: 'pull', x: 0.68, y: 0.56, targetId: 'eq_main', durationMs: 600 });
          steps.push({
            op: 'mathStep',
            label: `Collect ${v}`,
            expression: `${leftStr} = ${fmt(c)}`,
            morphFrom: `${fmt(R.coeff)}${v}`,
            morphTo: `${fmt(a)}${v}`,
            focusX: 0.42,
            note: `Apply ${moveSign} to both sides.`,
          });
        }

        const rhsAfterMove = c - b;
        if (Math.abs(b) > 1e-10) {
          const op = b > 0 ? `- ${fmt(b)}` : `+ ${fmt(-b)}`;
          const termStr = b > 0 ? `+ ${fmt(b)}` : `- ${fmt(-b)}`;
          steps.push({ op: 'camera', zoom: 1.22, panX: -0.04, panY: 0, durationMs: 700 });
          steps.push({ op: 'walkTo', x: 0.42, y: 0.56, durationMs: 500 });
          steps.push({ op: 'interact', action: 'push', x: 0.42, y: 0.56, targetId: 'eq_main', durationMs: 650 });
          steps.push({
            op: 'mathStep',
            label: 'Move constant',
            expression: `${fmt(a)}${v} = ${fmt(c)} ${op}`,
            morphFrom: termStr,
            morphTo: op,
            focusX: 0.64,
            strike: termStr,
            note: `Push ${termStr} across the equals sign.`,
          });
          steps.push({ op: 'interact', action: 'tap', x: 0.68, y: 0.56, targetId: 'eq_main', durationMs: 450 });
          steps.push({
            op: 'mathStep',
            label: 'Simplify',
            expression: `${fmt(a)}${v} = ${fmt(rhsAfterMove)}`,
            morphFrom: `${fmt(c)} ${op}`,
            morphTo: fmt(rhsAfterMove),
            focusX: 0.64,
          });
        }

        const sol = rhsAfterMove / a;
        if (Math.abs(a - 1) > 1e-10) {
          steps.push({ op: 'walkTo', x: 0.34, y: 0.56, durationMs: 500 });
          steps.push({ op: 'interact', action: 'tap', x: 0.34, y: 0.56, targetId: 'eq_main', durationMs: 500 });
          steps.push({
            op: 'mathStep',
            label: `Divide by ${fmt(a)}`,
            expression: `${v} = ${fmt(rhsAfterMove)} / ${fmt(a)}`,
            morphFrom: `${fmt(a)}${v}`,
            morphTo: v,
            focusX: 0.5,
            highlight: `${fmt(a)}`,
            note: `Divide both sides by ${fmt(a)}.`,
          });
        }

        steps.push({ op: 'camera', zoom: 1.0, panX: 0, panY: 0, durationMs: 700 });
        steps.push({
          op: 'mathStep',
          label: 'Answer',
          expression: `${v} = ${fmt(sol)}`,
          morphFrom: Math.abs(a - 1) > 1e-10 ? `${fmt(rhsAfterMove)} / ${fmt(a)}` : undefined,
          morphTo: fmt(sol),
          focusX: 0.5,
          highlight: `${v} = ${fmt(sol)}`,
          note: `Plug ${fmt(sol)} back in and both sides balance.`,
          isFinal: true,
        });
        steps.push({ op: 'interact', action: 'celebrate', x: 0.5, y: 0.56, targetId: 'eq_main', durationMs: 900 });

        const answerText = `Move the constant over, divide by ${fmt(a)}, and you get ${v} = ${fmt(sol)}.`;
        steps.push({ op: 'speak', text: answerText, highlightTargetId: 'eq_main' });

        return {
          scene: {
            version: 1,
            intent: 'explainer',
            visualAction: 'replace',
            title: `Solving for ${v}`,
            objects: [{ id: 'eq_main', label: cleaned.slice(0, 60), bbox: [0.1, 0.35, 0.8, 0.3], role: 'equation' }],
            steps,
            simulation: 'none',
            memorySummary: `Solved "${cleaned}" step-by-step (${v} = ${fmt(sol)}).`,
          },
          answerText,
        };
      }
    }
  }

  // 2. Pure safe arithmetic (zero eval / Function)
  const arith = cleaned.replace(/×/g, '*').replace(/÷/g, '/');
  if (/^[\d\s+\-*/().]+$/.test(arith) && /[+\-*/]/.test(arith) && arith.length <= 48) {
    const val = evalSafeArithmetic(arith);
    if (val !== null && Number.isFinite(val)) {
      const answerText = `${cleaned} equals ${fmt(val)}.`;
      return {
        scene: {
          version: 1,
          intent: 'explainer',
          visualAction: 'replace',
          title: 'Quick Calculation',
          objects: [{ id: 'eq_main', label: cleaned.slice(0, 60), bbox: [0.1, 0.35, 0.8, 0.3], role: 'equation' }],
          steps: [
            { op: 'mathStep', label: 'Expression', expression: cleaned, focusX: 0.5 },
            { op: 'walkTo', x: 0.5, y: 0.56, durationMs: 500 },
            { op: 'interact', action: 'tap', x: 0.5, y: 0.56, targetId: 'eq_main', durationMs: 550 },
            {
              op: 'mathStep',
              label: 'Result',
              expression: `= ${fmt(val)}`,
              morphFrom: cleaned,
              morphTo: fmt(val),
              focusX: 0.5,
              highlight: fmt(val),
              isFinal: true,
            },
            { op: 'interact', action: 'celebrate', x: 0.5, y: 0.56, targetId: 'eq_main', durationMs: 800 },
            { op: 'speak', text: answerText, highlightTargetId: 'eq_main' },
          ],
          simulation: 'none',
          memorySummary: `Computed ${cleaned} = ${fmt(val)}.`,
        },
        answerText,
      };
    }
  }

  return null;
}

function evalSafeArithmetic(expr: string): number | null {
  const s = expr.replace(/\s+/g, '');
  let pos = 0;

  function parseExpr(): number {
    let val = parseTerm();
    while (pos < s.length && (s[pos] === '+' || s[pos] === '-')) {
      const op = s[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parseFactor();
    while (pos < s.length && (s[pos] === '*' || s[pos] === '/')) {
      const op = s[pos++];
      const rhs = parseFactor();
      if (op === '/' && Math.abs(rhs) < 1e-12) return Number.NaN;
      val = op === '*' ? val * rhs : val / rhs;
    }
    return val;
  }

  function parseFactor(): number {
    if (s[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (s[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (s[pos] === '(') {
      pos++;
      const val = parseExpr();
      if (s[pos] !== ')') return Number.NaN;
      pos++;
      return val;
    }
    const start = pos;
    while (pos < s.length && /[\d.]/.test(s[pos])) pos++;
    if (start === pos) return Number.NaN;
    return Number(s.slice(start, pos));
  }

  const res = parseExpr();
  if (pos !== s.length || !Number.isFinite(res)) return null;
  return res;
}
