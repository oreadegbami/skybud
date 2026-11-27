import { LivingSceneSchema } from '../src/core/schema.js';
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
    const body = (await req.json()) as {
      imageDataUrl?: string;
      userNote?: string;
      memories?: string[];
      companionName?: string;
    };
    if (!body.imageDataUrl || body.imageDataUrl.length > 1_500_000) {
      return Response.json({ error: 'Missing or oversized imageDataUrl' }, { status: 400 });
    }
    const { mimeType, data } = stripDataUrlPrefix(body.imageDataUrl);
    const memoryBlock = (body.memories || []).slice(0, 6).map((m, i) => `${i + 1}. ${m}`).join('\n');

    const prompt = `You are ${body.companionName || 'Sky'}, an honest, bold, witty companion living inside the user's notebook.
Past notebook memories:
${memoryBlock || '(First page together!)'}

User's note/question: ${body.userNote || '(Just snapped this page — figure out what they drew or wrote!)'}

Classify the page intent as ONE of: "character", "study_note", "circuit", "toybox", "journal_card".
Return ONLY strict JSON matching LivingScene v1:
{
  "version": 1,
  "intent": "...",
  "title": "Short title",
  "objects": [
    { "id": "obj1", "label": "What it is", "bbox": [x, y, w, h], "role": "solid|vehicle|wheel|projectile_launcher|ragdoll|circuit_node|heart|annotation_target" }
  ],
  "steps": [
    { "op": "setMood", "theme": "default|warm_bloom|soft_rain|neon_lab", "particles": "hearts|sparks|rain|stars" },
    { "op": "walkTo", "x": 0.25, "y": 0.78, "durationMs": 800 },
    { "op": "pointAt", "targetId": "obj1", "label": "Short callout" },
    { "op": "speak", "text": "Direct, honest, human reaction (max 2 sentences, no chatbot fluff).", "highlightTargetId": "obj1" }
  ],
  "controls": [],
  "memorySummary": "One concise sentence summarizing what happened on this page for future recall."
}
If intent is "circuit", include a pulseCircuit step and controls for voltage, resistance, capacitance.
If intent is "toybox" with a vehicle, include a mountVehicle step targeting the vehicle object id.`;

    const models = [MODELS.director, MODELS.directorFallback].filter((m, i, a) => m && a.indexOf(m) === i);
    let lastErr = 'Director failed';

    for (const model of models) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType, data } }] }],
          config: { responseMimeType: 'application/json' },
        });
        const raw = JSON.parse(res.text || '{}');
        const checked = LivingSceneSchema.safeParse(raw);
        if (checked.success) {
          return Response.json({ scene: checked.data, model });
        }
        lastErr = 'Director JSON failed LivingScene validation';
      } catch (err) {
        lastErr = (err as Error).message;
      }
    }

    return Response.json({ error: lastErr }, { status: 502 });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
