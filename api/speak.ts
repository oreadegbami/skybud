import { ALLOWED_VOICE_NAMES } from '../src/core/personas.js';
import { checkRateLimit, getGeminiClient, MODELS } from './_lib/gemini.js';
import { ensureWav } from './_lib/wav.js';

/**
 * Gemini TTS proxy. Default model gemini-3.8-flash-lite-tts (override with GEMINI_TTS_MODEL),
 * falls back to gemini-3.8-flash-tts once. Always returns playable audio/wav (RIFF header added
 * when Gemini returns headerless 24 kHz 16-bit mono PCM). 503 when unconfigured so the client
 * falls back to the Web Speech API.
 */
export async function POST(req: Request): Promise<Response> {
  if (!checkRateLimit(req, 60)) {
    return Response.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }
  const ai = getGeminiClient('v1beta'); // speech generation is v1beta-only
  if (!ai) {
    return Response.json({ error: 'GEMINI_API_KEY not configured' }, { status: 503 });
  }
  let body: { text?: string; voiceName?: string };
  try {
    body = (await req.json()) as { text?: string; voiceName?: string };
  } catch {
    return Response.json({ error: 'Bad JSON' }, { status: 400 });
  }
  const text = (body.text || '').trim().slice(0, 420);
  if (!text) return Response.json({ error: 'Empty text' }, { status: 400 });
  const voiceName = body.voiceName && ALLOWED_VOICE_NAMES.has(body.voiceName) ? body.voiceName : 'Puck';

  const models = [MODELS.tts, MODELS.ttsFallback].filter((m, i, a) => m && a.indexOf(m) === i);
  let lastErr = 'No audio returned';
  for (const model of models) {
    try {
      const res = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts: [{ text }] }],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
        },
      });
      const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!part?.inlineData?.data) continue;
      const wav = ensureWav(new Uint8Array(Buffer.from(part.inlineData.data, 'base64')), part.inlineData.mimeType);
      return Response.json({ mimeType: 'audio/wav', model, voiceName, audioBase64: Buffer.from(wav).toString('base64') });
    } catch (err) {
      lastErr = (err as Error).message;
    }
  }
  return Response.json({ error: lastErr }, { status: 502 });
}
