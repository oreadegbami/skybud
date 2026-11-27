import { checkRateLimit, getGeminiClient, MODELS } from './_lib/gemini.js';

/**
 * TTS proxy for gemini-3.8-flash-tts (Role 3 expands audio encoding/voice tuning).
 * Returns 503 cleanly when offline or unconfigured so client falls back to Web Speech API.
 */
export async function POST(req: Request): Promise<Response> {
  if (!checkRateLimit(req, 60)) {
    return Response.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }
  const ai = getGeminiClient();
  if (!ai) {
    return Response.json({ error: 'GEMINI_API_KEY not configured' }, { status: 503 });
  }
  try {
    const body = (await req.json()) as { text?: string; voiceName?: string };
    const text = (body.text || '').trim().slice(0, 350);
    if (!text) return Response.json({ error: 'Empty text' }, { status: 400 });

    const res = await ai.models.generateContent({
      model: MODELS.tts,
      contents: [{ role: 'user', parts: [{ text }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: body.voiceName || 'Puck' } },
        },
      },
    });
    const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (!part?.inlineData?.data) {
      return Response.json({ error: 'No audio returned' }, { status: 502 });
    }
    return Response.json({
      mimeType: part.inlineData.mimeType || 'audio/wav',
      audioBase64: part.inlineData.data,
    });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
