import { ChatTurnResponseSchema } from '../src/core/visualSchema.js';
import type { PersonaProfile } from '../src/core/personas.js';
import {
  checkRateLimit,
  getGeminiClient,
  selectModelChain,
  stripDataUrlPrefix,
  type ReasoningMode,
} from './_lib/gemini.js';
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
      reasoningMode?: ReasoningMode;
      // Legacy v0.2 fields
      sceneTitle?: string;
      sceneIntent?: string;
      companionName?: string;
    };

    const msg = (body.message || '').trim().slice(0, 1400);
    const hasImage = Boolean(body.imageDataUrl && body.imageDataUrl.length <= 1_800_000);
    if (!msg && !hasImage) {
      return Response.json({ error: 'Empty message and no image' }, { status: 400 });
    }

    const persona: Partial<PersonaProfile> = body.persona ?? {
      name: body.companionName || 'Sky',
    };
    const historyBlock = (body.history || [])
      .slice(-8)
      .map((h) => `${h.role === 'user' ? 'User' : persona.name || 'Companion'}: ${h.text.slice(0, 320)}`)
      .join('\n');

    const memoryBlock = (body.memories || []).slice(0, 6).join(' | ') || 'none yet';

    // Only mention current visual as passive reference — explicitly warn NOT to recycle it on new topics!
    const stageCtx = body.activeVisualTitle
      ? `Previous stage visual (DO NOT repeat or recycle this unless the user explicitly refers to it): "${body.activeVisualTitle}" (${body.activeVisualKind || 'visual'}).`
      : 'Top visual stage is currently empty.';

    const imageHint = hasImage
      ? body.imageMode === 'doodle'
        ? 'The user attached a hand-drawn scribble from their notebook pad. FIRST check if it is handwritten text/words or an equation. If it is handwritten words (e.g., "I like it", a note, or a question), read what they wrote and answer naturally (set visualAction="clear" unless an animation clearly fits). If it is a math problem, return kind="math_board". If it is an actual drawing (car, rocket, heart, creature, diagram), redraw it cleanly with curved SVG paths and smooth motion inside kind="motion_scene" (visualAction="replace"). If it is too messy to tell, be honest and ask what they drew!'
        : 'The user attached a real photo. Read all handwriting, equations, code, or diagrams carefully. If anything is blurry or unreadable, say so honestly instead of guessing. Generate a crisp visual ("math_board", "circuit_lab", or "motion_scene") with visualAction="replace" if visual explanation helps.'
      : '';

    const prompt = `${buildHonestCompanionPrompt(persona)}

CONTEXT:
- Notebook title: "${body.notebookTitle || 'Untitled Notebook'}"
- ${stageCtx}
- Past notebook memories: ${memoryBlock}
${historyBlock ? `- Recent conversation:\n${historyBlock}` : ''}
${imageHint ? `- Attachment instruction: ${imageHint}` : ''}

USER MESSAGE: "${msg || '(Sent an image/scribble with no text — inspect carefully and respond honestly!)'}"

${VISUAL_STAGE_SCHEMA_GUIDE}

Return ONLY strict JSON matching:
{
  "reply": "Your honest, sharp, in-character response. Keep spoken parts crisp; if answering a technical/engineering/coding question, be thorough and precise.",
  "feeling": "2-4 words describing how you genuinely feel right now",
  "mood": "confident|curious|amused|skeptical|hype|calm|blunt|comfort",
  "visualAction": "replace|clear|keep",
  "visual": { ... } or null,
  "notebookTitle": "Short 2-5 word title if notebook is still Untitled/New",
  "memorySummary": "One concise sentence to remember later (optional)"
}`;

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [{ text: prompt }];
    if (hasImage && body.imageDataUrl) {
      const { mimeType, data } = stripDataUrlPrefix(body.imageDataUrl);
      parts.push({ inlineData: { mimeType, data } });
    }

    const modelChain = selectModelChain({
      message: msg,
      hasImage,
      reasoningMode: body.reasoningMode,
    });
    let lastErr = 'Model returned invalid response';

    for (const model of modelChain) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts }],
          config: { responseMimeType: 'application/json' },
        });
        const raw = JSON.parse(res.text || '{}');
        const checked = ChatTurnResponseSchema.safeParse({ ...raw, modelUsed: model });
        if (checked.success) {
          // Enforce anti-sticky invariant: if visual is null and action wasn't 'keep', action is 'clear'
          const data = checked.data;
          if (!data.visual && data.visualAction !== 'keep') {
            data.visualAction = 'clear';
          }
          if (data.visual && !data.visualAction) {
            data.visualAction = 'replace';
          }
          return Response.json(data);
        }
        // Salvage valid text reply even if a visual element missed a schema field
        if (raw && typeof raw.reply === 'string' && raw.reply.trim()) {
          return Response.json({
            reply: raw.reply.trim().slice(0, 1800),
            feeling: typeof raw.feeling === 'string' ? raw.feeling.slice(0, 60) : 'locked in',
            mood: 'confident',
            visualAction: 'clear',
            visual: null,
            notebookTitle: typeof raw.notebookTitle === 'string' ? raw.notebookTitle.slice(0, 60) : undefined,
            modelUsed: model,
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
