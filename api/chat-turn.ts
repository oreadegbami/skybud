import { ChatTurnResponseSchema } from '../src/core/visualSchema.js';
import type { PersonaProfile } from '../src/core/personas.js';
import { checkRateLimit, getGeminiClient, MODELS, stripDataUrlPrefix } from './_lib/gemini.js';
import { buildHonestCompanionPrompt, VISUAL_STAGE_SCHEMA_GUIDE } from './_lib/personaPrompt.js';

interface HistoryItem {
  role: 'user' | 'companion';
  text: string;
}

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
      history?: HistoryItem[];
      notebookTitle?: string;
      activeVisualTitle?: string;
      activeVisualKind?: string;
      memories?: string[];
      persona?: Partial<PersonaProfile>;
      imageDataUrl?: string;
      imageMode?: 'doodle' | 'photo';
      // Legacy v0.2 field compatibility
      sceneTitle?: string;
      sceneIntent?: string;
      companionName?: string;
    };

    const msg = (body.message || '').trim().slice(0, 1500);
    const hasImage = Boolean(body.imageDataUrl && body.imageDataUrl.length <= 1_500_000);
    if (!msg && !hasImage) {
      return Response.json({ error: 'Empty message and no image' }, { status: 400 });
    }

    const persona: Partial<PersonaProfile> = body.persona ?? {
      name: body.companionName || 'Sky',
    };
    const historyBlock = (body.history || [])
      .slice(-8)
      .map((h) => `${h.role === 'user' ? 'User' : persona.name || 'Companion'}: ${h.text.slice(0, 260)}`)
      .join('\n');

    const memoryBlock = (body.memories || []).slice(0, 6).join(' | ') || 'none yet';
    const stageCtx = body.activeVisualTitle
      ? `Currently showing on top stage: "${body.activeVisualTitle}" (${body.activeVisualKind || 'visual'}).`
      : body.sceneTitle
        ? `Current notebook page: "${body.sceneTitle}" (${body.sceneIntent || 'general'}).`
        : 'Top visual stage is currently empty.';

    const imageHint = hasImage
      ? body.imageMode === 'doodle'
        ? 'The user just drew a sketch/doodle. Identify what they drew and AUTO-REDRAW it cleanly in the "visual" payload (e.g. if it is a car/truck, return kind "vector_vehicle" so it redraws cleanly and drives automatically; if it is a circuit, return "circuit_lab"; if it is math, return "math_board" with step-by-step solution).'
        : 'The user just uploaded/snapped a real photo (notebook page, equation, diagram, or scene). Read it accurately and generate a crisp live animated "visual" payload for the top stage.'
      : '';

    const prompt = `${buildHonestCompanionPrompt(persona)}

CONTEXT:
- Notebook title: "${body.notebookTitle || 'Untitled Notebook'}"
- ${stageCtx}
- Past notebook memories: ${memoryBlock}
${historyBlock ? `- Recent conversation:\n${historyBlock}` : ''}
${imageHint ? `- Attachment instruction: ${imageHint}` : ''}

USER MESSAGE: "${msg || '(Sent an image — react honestly to what you see and bring it to life on the top stage!)'}"

${VISUAL_STAGE_SCHEMA_GUIDE}

Return ONLY strict JSON matching:
{
  "reply": "The actual answer to the user's request, in character. Short for chat; full content (the whole story, all steps) when they asked for it.",
  "feeling": "2-4 words describing how you genuinely feel right now",
  "mood": "confident|curious|amused|skeptical|hype|calm|blunt|comfort",
  "visual": { ... } or null,
  "notebookTitle": "Short 2-5 word title for this notebook thread if untitled",
  "memorySummary": "One concise sentence to remember later (optional)"
}`;

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [{ text: prompt }];
    if (hasImage && body.imageDataUrl) {
      const { mimeType, data } = stripDataUrlPrefix(body.imageDataUrl);
      parts.push({ inlineData: { mimeType, data } });
    }

    // Use flash-lite for ultra-fast text turns, director + fallback for image turns
    const modelOrder = hasImage ? [MODELS.director, MODELS.directorFallback] : [MODELS.chat, MODELS.director];
    let lastErr = 'Model returned invalid response';

    for (const model of modelOrder) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts }],
          config: { responseMimeType: 'application/json' },
        });
        const raw = JSON.parse(res.text || '{}');
        const checked = ChatTurnResponseSchema.safeParse(raw);
        if (checked.success) {
          return Response.json(checked.data);
        }
        // Salvage valid reply even if visual had a minor schema glitch
        if (raw && typeof raw.reply === 'string' && raw.reply.trim()) {
          return Response.json({
            reply: raw.reply.trim().slice(0, 2400),
            feeling: typeof raw.feeling === 'string' ? raw.feeling.slice(0, 80) : 'locked in',
            mood: 'confident',
            visual: null,
            notebookTitle: typeof raw.notebookTitle === 'string' ? raw.notebookTitle.slice(0, 60) : undefined,
          });
        }
      } catch (err) {
        lastErr = (err as Error).message;
      }
    }

    return Response.json({ error: lastErr }, { status: 502 });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
