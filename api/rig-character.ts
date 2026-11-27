import { CharacterRigSchema } from '../src/core/schema.js';
import { checkRateLimit, getGeminiClient, MODELS, stripDataUrlPrefix } from './_lib/gemini.js';

export async function POST(req: Request): Promise<Response> {
  if (!checkRateLimit(req)) {
    return Response.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }
  const ai = getGeminiClient();
  if (!ai) {
    return Response.json({ error: 'GEMINI_API_KEY not configured' }, { status: 503 });
  }

  try {
    const body = (await req.json()) as { imageDataUrl?: string; name?: string };
    if (!body.imageDataUrl || body.imageDataUrl.length > 1_500_000) {
      return Response.json({ error: 'Missing or oversized imageDataUrl (must be < 1.5MB)' }, { status: 400 });
    }
    const { mimeType, data } = stripDataUrlPrefix(body.imageDataUrl);
    const charName = (body.name || 'Sky').slice(0, 24);

    const prompt = `You are rigging a user's hand-drawn notebook companion named "${charName}".
Look at the cropped drawing and return ONLY valid JSON matching this structure:
{
  "id": "rig_ai",
  "name": "${charName}",
  "rigType": "biped_10pt" or "squash_blob",
  "joints": {
    "head": [x,y], "neck": [x,y], "hip": [x,y],
    "leftShoulder": [x,y], "leftHand": [x,y],
    "rightShoulder": [x,y], "rightHand": [x,y],
    "leftFoot": [x,y], "rightFoot": [x,y]
  },
  "personality": {
    "voiceStyle": "short description",
    "greeting": "One warm, witty 1-sentence greeting reacting specifically to how they drew you!",
    "traits": ["trait1", "trait2", "trait3"]
  }
}
All coordinates must be normalized floats in [0, 1] relative to the image bounds.`;

    const res = await ai.models.generateContent({
      model: MODELS.director,
      contents: [
        { role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType, data } }] },
      ],
      config: { responseMimeType: 'application/json' },
    });

    let raw: unknown;
    try {
      raw = JSON.parse(res.text || '{}');
    } catch {
      return Response.json({ error: 'Rigger returned non-JSON' }, { status: 502 });
    }
    // Validate server-side; the client attaches its own id + texture afterwards.
    const checked = CharacterRigSchema.safeParse({
      ...(typeof raw === 'object' && raw ? raw : {}),
      id: 'rig_ai',
      name: charName,
      textureDataUrl: '',
    });
    if (!checked.success) {
      return Response.json(
        { error: 'Rig JSON failed CharacterRig validation', issues: checked.error.issues.slice(0, 5) },
        { status: 502 },
      );
    }
    const { id: _id, textureDataUrl: _tex, ...rig } = checked.data;
    return Response.json({ rig });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
