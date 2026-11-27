import { checkRateLimit, getGeminiClient, MODELS } from './_lib/gemini.js';

export async function POST(req: Request): Promise<Response> {
  if (!checkRateLimit(req, 60)) {
    return Response.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }
  const ai = getGeminiClient();
  if (!ai) {
    return Response.json({ error: 'GEMINI_API_KEY not configured' }, { status: 503 });
  }

  try {
    const body = (await req.json()) as {
      message?: string;
      sceneTitle?: string;
      sceneIntent?: string;
      memories?: string[];
      companionName?: string;
    };
    const msg = (body.message || '').trim().slice(0, 600);
    if (!msg) return Response.json({ error: 'Empty message' }, { status: 400 });

    const prompt = `You are ${body.companionName || 'Sky'}, a loyal, sharp hand-drawn friend living on the user's notebook page "${body.sceneTitle || 'Notebook'}" (${body.sceneIntent || 'study_note'}).
Recent memories: ${(body.memories || []).slice(0, 5).join(' | ') || 'none'}
User says: "${msg}"
Reply ONLY in valid JSON:
{
  "reply": "1-3 natural, conversational sentences (sound like a real smart friend, never a corporate bot).",
  "mood": "happy|curious|hype|calm|comfort"
}`;

    const res = await ai.models.generateContent({
      model: MODELS.chat,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: { responseMimeType: 'application/json' },
    });
    return Response.json(JSON.parse(res.text || '{}'));
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
