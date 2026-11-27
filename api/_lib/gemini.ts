import { GoogleGenAI } from '@google/genai';

const hits = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(req: Request, maxPerHour = 30): boolean {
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
  director: process.env.GEMINI_DIRECTOR_MODEL || 'gemini-3.8-flash',
  directorFallback: process.env.GEMINI_CHAT_MODEL || 'gemini-3.5-flash-lite',
  chat: process.env.GEMINI_CHAT_MODEL || 'gemini-3.5-flash-lite',
  tts: process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-lite-tts',
  ttsFallback: 'gemini-3.8-flash-tts',
};
