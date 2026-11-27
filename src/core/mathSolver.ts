import type { ChoreographyStep, LivingScene } from './schema';

export interface SolvedMathResult {
  scene: LivingScene;
  answerText: string;
}

function fmt(n: number): string {
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return Number(n.toFixed(4)).toString();
}

/**
 * Offline zero-eval algebra & arithmetic explainer that compiles directly into
 * a frozen v1.0 `LivingScene` (`intent: 'explainer'`) using `mathStep` + `speak`.
 */
export function trySolveMathOffline(input: string): SolvedMathResult | null {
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
        const steps: ChoreographyStep[] = [
          { op: 'setMood', theme: 'default', particles: 'none' },
          {
            op: 'mathStep',
            label: 'Start',
            expression: `${eqMatch[1].trim()} = ${eqMatch[2].trim()}`,
            note: `Goal: isolate ${v} cleanly.`,
          },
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
            isFinal: true,
          });
          steps.push({ op: 'speak', text: msg });
          return {
            scene: {
              version: 1,
              intent: 'explainer',
              visualAction: 'replace',
              title: `Equation Check (${v})`,
              objects: [{ id: 'eq_main', label: cleaned.slice(0, 60), bbox: [0.1, 0.2, 0.8, 0.6], role: 'equation' }],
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
          steps.push({
            op: 'mathStep',
            label: `Collect ${v}`,
            expression: `${leftStr} = ${fmt(c)}`,
            note: `Apply ${moveSign} to both sides.`,
          });
        }

        const rhsAfterMove = c - b;
        if (Math.abs(b) > 1e-10) {
          const op = b > 0 ? `- ${fmt(b)}` : `+ ${fmt(-b)}`;
          steps.push({
            op: 'mathStep',
            label: 'Move constant',
            expression: `${fmt(a)}${v} = ${fmt(c)} ${op}`,
            strike: b > 0 ? `+ ${fmt(b)}` : `- ${fmt(-b)}`,
            note: `Apply ${op} to both sides.`,
          });
          steps.push({
            op: 'mathStep',
            label: 'Simplify',
            expression: `${fmt(a)}${v} = ${fmt(rhsAfterMove)}`,
          });
        }

        const sol = rhsAfterMove / a;
        if (Math.abs(a - 1) > 1e-10) {
          steps.push({
            op: 'mathStep',
            label: `Divide by ${fmt(a)}`,
            expression: `${v} = ${fmt(rhsAfterMove)} / ${fmt(a)}`,
            highlight: `${fmt(a)}`,
            note: `Divide both sides by ${fmt(a)}.`,
          });
        }

        steps.push({
          op: 'mathStep',
          label: 'Answer',
          expression: `${v} = ${fmt(sol)}`,
          highlight: `${v} = ${fmt(sol)}`,
          note: `Check: plug ${fmt(sol)} back in and both sides balance.`,
          isFinal: true,
        });

        const answerText = `Move the constant over, divide by ${fmt(a)}, and you get ${v} = ${fmt(sol)}.`;
        steps.push({ op: 'speak', text: answerText, highlightTargetId: 'eq_main' });

        return {
          scene: {
            version: 1,
            intent: 'explainer',
            visualAction: 'replace',
            title: `Solving for ${v}`,
            objects: [{ id: 'eq_main', label: cleaned.slice(0, 60), bbox: [0.1, 0.2, 0.8, 0.6], role: 'equation' }],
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
          objects: [{ id: 'eq_main', label: cleaned.slice(0, 60), bbox: [0.1, 0.25, 0.8, 0.5], role: 'equation' }],
          steps: [
            { op: 'mathStep', label: 'Expression', expression: cleaned },
            { op: 'mathStep', label: 'Result', expression: `= ${fmt(val)}`, highlight: fmt(val), isFinal: true },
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
