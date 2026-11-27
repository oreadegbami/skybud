import type { MathStep, VisualStagePayload } from './visualSchema';

export interface SolvedMathResult {
  visual: VisualStagePayload;
  answerText: string;
}

function fmt(n: number): string {
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return Number(n.toFixed(4)).toString();
}

/**
 * Parses and solves single-variable linear equations like:
 *   "solve 2x + 4 = 8", "3x - 5 = 10", "-2x + 6 = 14", "4x + 2 = 2x + 10", "x/2 + 3 = 7"
 * and simple arithmetic expressions like "25 * 4 + 12".
 * Guarantees animated step-by-step math works even in Offline Mode!
 */
export function trySolveMathOffline(input: string): SolvedMathResult | null {
  const cleaned = input
    .replace(/^(please\s+)?(can you\s+)?(solve|calculate|compute|evaluate|find|what is|what's)\s+/i, '')
    .replace(/\?+$/, '')
    .trim();

  // 1. Linear equation with one letter variable: LHS = RHS
  const eqMatch = cleaned.match(/^([^=]+)=([^=]+)$/);
  if (eqMatch) {
    const lhsRaw = eqMatch[1].replace(/\s+/g, '');
    const rhsRaw = eqMatch[2].replace(/\s+/g, '');
    const varMatch = (lhsRaw + rhsRaw).match(/[a-zA-Z]/);
    if (varMatch) {
      const v = varMatch[0];
      const parseSide = (side: string): { coeff: number; constant: number } | null => {
        // Split into signed terms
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
        const steps: MathStep[] = [
          {
            label: 'Start',
            expression: `${eqMatch[1].trim()} = ${eqMatch[2].trim()}`,
            note: `Goal: isolate ${v} cleanly.`,
          },
        ];

        if (Math.abs(a) < 1e-10) {
          const same = Math.abs(b - c) < 1e-10;
          steps.push({
            label: 'Result',
            expression: same ? 'Infinite solutions (identity)' : 'No solution (contradiction)',
            isFinal: true,
          });
          return {
            visual: { kind: 'math_board', title: `Equation Check (${v})`, mood: 'blunt', mathSteps: steps },
            answerText: same
              ? `The ${v} terms cancel out completely and both sides match — literally any number works.`
              : `Hold up — the ${v} terms cancel out leaving ${fmt(b)} = ${fmt(c)}, which is impossible. No solution exists.`,
          };
        }

        if (Math.abs(R.coeff) > 1e-10) {
          const moveSign = R.coeff > 0 ? `- ${fmt(R.coeff)}${v}` : `+ ${fmt(-R.coeff)}${v}`;
          const leftStr = `${fmt(a)}${v}${b !== 0 ? (b > 0 ? ` + ${fmt(b)}` : ` - ${fmt(-b)}`) : ''}`;
          steps.push({
            label: `Collect ${v}`,
            expression: `${leftStr} = ${fmt(c)}`,
            note: `Apply ${moveSign} to both sides.`,
          });
        }

        const rhsAfterMove = c - b;
        if (Math.abs(b) > 1e-10) {
          const op = b > 0 ? `- ${fmt(b)}` : `+ ${fmt(-b)}`;
          steps.push({
            label: 'Move constant',
            expression: `${fmt(a)}${v} = ${fmt(c)} ${op}`,
            strike: b > 0 ? `+ ${fmt(b)}` : `- ${fmt(-b)}`,
            note: `Cancel the constant on the left by doing ${op} on both sides.`,
          });
          steps.push({
            label: 'Simplify',
            expression: `${fmt(a)}${v} = ${fmt(rhsAfterMove)}`,
          });
        }

        const sol = rhsAfterMove / a;
        if (Math.abs(a - 1) > 1e-10) {
          steps.push({
            label: `Divide by ${fmt(a)}`,
            expression: `${v} = ${fmt(rhsAfterMove)} / ${fmt(a)}`,
            highlight: `${fmt(a)}`,
            note: `Divide both sides by ${fmt(a)} to isolate ${v}.`,
          });
        }

        steps.push({
          label: 'Answer',
          expression: `${v} = ${fmt(sol)}`,
          highlight: `${v} = ${fmt(sol)}`,
          note: `Check: plug ${fmt(sol)} back in and both sides balance.`,
          isFinal: true,
        });

        return {
          visual: {
            kind: 'math_board',
            title: `Solving for ${v}`,
            mood: 'confident',
            mathSteps: steps,
          },
          answerText: `Clean and quick: move the constant over, divide by ${fmt(a)}, and you get ${v} = ${fmt(sol)}. Watch the steps draw out on top.`,
        };
      }
    }
  }

  // 2. Pure safe arithmetic (digits, +, -, *, /, ^, parentheses, spaces)
  const arith = cleaned.replace(/×/g, '*').replace(/÷/g, '/');
  if (/^[\d\s+\-*/().]+$/.test(arith) && /[+\-*/]/.test(arith) && arith.length <= 48) {
    try {
      // Safe recursive-descent evaluator (NO eval / Function!)
      const val = evalSafeArithmetic(arith);
      if (val !== null && Number.isFinite(val)) {
        const steps: MathStep[] = [
          { label: 'Expression', expression: cleaned },
          { label: 'Result', expression: `= ${fmt(val)}`, highlight: fmt(val), isFinal: true },
        ];
        return {
          visual: { kind: 'math_board', title: 'Quick Calculation', mood: 'confident', mathSteps: steps },
          answerText: `${cleaned} comes out to ${fmt(val)}.`,
        };
      }
    } catch {
      return null;
    }
  }

  return null;
}

/** Tiny zero-eval recursive-descent arithmetic parser (+ - * / parentheses). */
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
