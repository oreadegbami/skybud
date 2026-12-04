/**
 * Robust parsing for model JSON output.
 *
 * Free-tier Gemini models often return LaTeX inside JSON strings with single
 * backslashes (e.g. "\frac", "\int", "\(x\)"). Invalid escapes like "\i" make
 * JSON.parse throw ("Bad escaped character"), and valid-but-wrong escapes like
 * "\f" + "rac" silently corrupt the text. This helper:
 *   1. strips ```json fences and leading/trailing prose,
 *   2. doubles any backslash that does not start a valid JSON escape,
 *   3. restores LaTeX commands that were eaten as \b \f \t \r control chars.
 */

const VALID_ESCAPE = /["\\/bfnrtu]/;

export function extractJsonObject(raw: string): string {
  let text = String(raw ?? '').trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first >= 0 && last > first) text = text.slice(first, last + 1);
  return text;
}

/** Double every backslash inside JSON strings that is not a valid JSON escape. */
export function repairInvalidEscapes(json: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < json.length; i++) {
    const ch = json[i];
    if (!inString) {
      if (ch === '"') inString = true;
      out += ch;
      continue;
    }
    if (ch === '\\') {
      const next = json[i + 1] ?? '';
      if (next === 'u') {
        const hex = json.slice(i + 2, i + 6);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += json.slice(i, i + 6);
          i += 5;
          continue;
        }
        out += '\\\\';
        continue;
      }
      if (VALID_ESCAPE.test(next) && next !== '') {
        // \b \f \r \t \n directly followed by letters is almost always LaTeX
        // (\beta, \frac, \rho, \theta, \nabla). Keep \n alone: "\nThe" is a real newline.
        const rest = json.slice(i + 2, i + 10);
        const latexAfterN =
          next === 'n' && /^(abla|u\b|u[^a-z]|eq|e\b|e[^a-z]|ot|eg|i\b|mid|leq|geq|parallel|subseteq|exists|cong)/.test(rest);
        if ((('bfrt'.includes(next) && /[a-zA-Z]/.test(json[i + 2] ?? '')) || latexAfterN)) {
          out += '\\\\' + next;
          i += 1;
          continue;
        }
        out += ch + next;
        i += 1;
        continue;
      }
      out += '\\\\';
      continue;
    }
    if (ch === '"') inString = false;
    out += ch;
  }
  return out;
}

export function parseModelJson<T = Record<string, unknown>>(raw: string): T {
  const candidate = extractJsonObject(raw);
  try {
    // Repair first: valid-but-wrong escapes (\frac -> form feed) never throw.
    return JSON.parse(repairInvalidEscapes(candidate)) as T;
  } catch {
    return JSON.parse(candidate) as T;
  }
}

/** Error categories so the client can show an honest message. */
export type DirectorFailure = 'busy' | 'parse' | 'not_found' | 'timeout' | 'empty' | 'unknown';

export function classifyModelError(message: string): DirectorFailure {
  const m = message.toLowerCase();
  if (/\b(503|429)\b|unavailable|overloaded|resource_exhausted|quota|rate/.test(m)) return 'busy';
  if (/\b404\b|not_found|not found/.test(m)) return 'not_found';
  if (/abort|timeout|timed out/.test(m)) return 'timeout';
  if (/json|unexpected token|escaped character|unterminated/.test(m)) return 'parse';
  if (/empty/.test(m)) return 'empty';
  return 'unknown';
}

export function isRetryable(failure: DirectorFailure): boolean {
  return failure === 'busy';
}
