import { GoogleGenAI } from '@google/genai';

const hits = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(req: Request, maxPerHour = 40): boolean {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || now > entry.resetAt) {
    hits.set(ip, { count: 1, resetAt: now + 3600_000 });
    return true;
  }
  if (entry.count >= maxPerHour) return false;
  entry.count += 1;
  return true;
}

export function getGeminiClient(apiVersion?: 'v1' | 'v1beta'): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return apiVersion ? new GoogleGenAI({ apiKey, apiVersion }) : new GoogleGenAI({ apiKey });
}

export function stripDataUrlPrefix(dataUrl: string): { mimeType: string; data: string } {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return { mimeType: 'image/jpeg', data: dataUrl };
  return { mimeType: m[1], data: m[2] };
}

export const MODELS = {
  // Primary smart multimodal & reasoning model
  smart: process.env.GEMINI_SMART_MODEL || 'gemini-3.8-flash',
  // Heavy coding / deep engineering reasoning model
  deep: process.env.GEMINI_DEEP_MODEL || 'gemini-4-hydrogen',
  // Ultra-fast fallback / simple chatter
  fast: process.env.GEMINI_CHAT_MODEL || 'gemini-3.5-flash-lite',
  // Legacy alias
  director: process.env.GEMINI_DIRECTOR_MODEL || 'gemini-3.8-flash',
  directorFallback: process.env.GEMINI_CHAT_MODEL || 'gemini-3.5-flash-lite',
  chat: process.env.GEMINI_CHAT_MODEL || 'gemini-3.5-flash-lite',
  tts: process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-lite-tts',
  ttsFallback: 'gemini-3.8-flash-tts',
};

const HARD_PROMPT_RE =
  /```|\b(function|class|async|await|typescript|python|rust|c\+\+|react|sql|bug|debug|refactor|architecture|algorithm|complexity|big-o|derivative|integral|laplace|fourier|maxwell|kirchhoff|thevenin|norton|matrix|eigen|proof|prove|derive|differential|circuit|rlc|mosfet|op-amp|transistor|animate|draw|sketch|story|diagram|simulate)\b/i;

export type ReasoningMode = 'auto' | 'fast' | 'deep';

/**
 * Selects an ordered fallback chain of models so simple banter stays instant,
 * while coding, engineering, math, vision, and custom animations get real brainpower.
 */
export function selectModelChain(opts: {
  message: string;
  hasImage: boolean;
  reasoningMode?: ReasoningMode;
}): string[] {
  const mode = opts.reasoningMode || 'auto';
  const isHard = opts.hasImage || opts.message.length > 140 || HARD_PROMPT_RE.test(opts.message);

  let raw: string[];
  if (mode === 'deep') {
    raw = [MODELS.deep, MODELS.smart, MODELS.fast];
  } else if (mode === 'fast' && !opts.hasImage) {
    raw = [MODELS.fast, MODELS.smart];
  } else if (isHard) {
    raw = [MODELS.smart, MODELS.deep, MODELS.fast];
  } else {
    // Even everyday chat uses smart first so the companion actually feels sharp & human,
    // falling back to fast if smart is busy.
    raw = [MODELS.smart, MODELS.fast];
  }

  return raw.filter((m, i, arr) => Boolean(m) && arr.indexOf(m) === i);
}
