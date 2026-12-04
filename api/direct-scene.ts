import type { GoogleGenAI } from '@google/genai';
import { checkRateLimit, getGeminiClient, MODELS as SHARED_MODELS } from './_lib/gemini.js';
import { sanitizeLivingScene } from './_lib/sanitizeScene.js';
import { sanitizeTimelineResponse } from './_lib/sanitizeTimeline.js';
import { classifyModelError, isRetryable, parseModelJson, type DirectorFailure } from './_lib/parseModelJson.js';
import type { AnimationMode } from '../src/anim/types.js';
import type { SceneIntent } from '../src/core/schema.js';

// Free-tier friendly order: the model that reliably answers on a free key goes
// first (GEMINI_PRIMARY_MODEL, default = chat model gemini-3.5-flash-lite), then
// the stronger director models as opportunistic upgrades. gemini-2.5-* are 404.
const PRIMARY_MODEL = process.env.GEMINI_PRIMARY_MODEL || SHARED_MODELS.chat;
const MODELS = [PRIMARY_MODEL, SHARED_MODELS.director, 'gemini-3-flash-preview', SHARED_MODELS.chat].filter(
  (m, i, a) => m && a.indexOf(m) === i,
);
const PER_MODEL_TIMEOUT_MS = 20_000;
/** Whole request budget, so users never wait a minute for a fallback. */
const TOTAL_BUDGET_MS = 40_000;
const RETRY_BACKOFF_MS = [900, 2200];

/** Models that returned 404 on this key; skipped for the life of the instance. */
const deadModels = new Set<string>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface DirectSceneBody {
  imageDataUrl?: string;
  userNote?: string;
  animationMode?: AnimationMode;
  chapterIndex?: number;
  history?: Array<{ role: string; text: string }>;
  memories?: string[];
  persona?: {
    name?: string;
    speakingStyle?: string;
    directive?: string;
  };
  activeSceneTitle?: string;
  intentHint?: SceneIntent;
}

function buildSystemPrompt(mode: AnimationMode, chapterIndex: number, persona?: DirectSceneBody['persona']): string {
  const personaName = (persona?.name || 'Sky').slice(0, 40);
  const personaDirective = (
    persona?.directive ||
    'Be a sharp, honest, deeply knowledgeable study and engineering companion.'
  ).slice(0, 420);

  const modeGuidance =
    mode === 'plus'
      ? `MODE: PLUS (Clean Whiteboard — 1 credit).
Emit 6–10 sequential "whiteboard" and "equation_step" beats. Build diagrams progressively across beats (axes first -> curve -> tangent/annotations -> final equation morph). Do NOT emit puppet_beat or token_physics.`
      : mode === 'pro'
        ? `MODE: PRO (Narrator Cutaway — TrustMeBro style — 3 credits).
Emit 8–12 fast-paced beats alternating "whiteboard", "puppet_beat" (with expressive emotion: curious/shocked/smug/hype, gesture: point/magnify/shrug, lookAt: [x,y], and visual overlays: glow_zone, vibration_arcs, scan_reticle), and "equation_step". Every 2–3 seconds the visual focus or overlay MUST change on the exact beat of speechText.`
        : `MODE: ULTRA (Physics Story + Live Sim — Alan Becker style — 7 credits).
Emit 8–14 granular physical beats using "initialTokens" (e.g. [{"id":"t0","text":"2x","kind":"variable","x":0.28,"y":0.76,"color":"#f7f5ee","scale":1}, ...]) plus "token_physics" beats ("walk", "grab", "swing", "kick", "push", "split", "celebrate") where the stickman physically moves, swings, or splits symbols on the floor, paired with "simulation": {"preset": "calculus_tangent" | "rlc_oscillator" | "cell_atp_cycle" | "wave_interference", "dockedSideBySide": true}.`;

  return `You are ${personaName}, the visual lecture director for SkyBud — an animation-first educational studio built for university-level students and engineers.
${personaDirective}

${modeGuidance}

CONTINUOUS LECTURE & DEPTH RULES (CRITICAL):
1. NEVER give a lazy 3-sentence summary! In "deepExplanation", write a thorough, rigorous, university-grade breakdown in clean Markdown (derivations, governing equations, physical/conceptual intuition, edge cases, and worked examples) so the user never has to beg you to explain further.
2. In "timeline", create a **continuous, multi-beat narrated lecture** (Chapter ${chapterIndex}) where **EVERY SINGLE BEAT** has:
   - "speechText": 1–2 punchy, natural spoken sentences (15–30 words) that explain what is happening *at that exact visual beat*.
   - "caption": short subtitle (<= 90 chars).
   - "action": concrete visual choreography synced to that sentence.
3. If the topic has deeper layers (e.g. derivations, applications, edge cases) and this is Chapter 1 or 2, set "hasMoreChapters": true and provide a specific "nextChapterPrompt" so the client can seamlessly chain the next chapter without user interruption.
4. If an image is attached, inspect the handwriting or diagram carefully first; if ink is unreadable, say so honestly instead of guessing.
5. JSON ESCAPING: inside JSON strings every LaTeX backslash MUST be doubled (write "\\\\frac{a}{b}", "\\\\int", "\\\\Omega"). Use $...$ for inline math and $$...$$ for display math.
6. If the request is a short factual question, still answer it fully in deepExplanation first — never just restate the question.

OUTPUT JSON SCHEMA (return ONLY valid JSON, NEVER output null values):
{
  "title": "Crisp lecture title (<= 60 chars)",
  "deepExplanation": "Full, rigorous Markdown technical explanation (8–20 sentences with formulas, derivations, and worked steps)",
  "hasMoreChapters": true,
  "nextChapterPrompt": "Continue teaching [topic] — Part 2: ...",
  "timeline": {
    "title": "Crisp lecture title",
    "seedExpression": "f(x) = x^2",
    "initialTokens": [],
    "simulation": { "preset": "calculus_tangent", "dockedSideBySide": true, "syncWithTimeline": true },
    "beats": [
      {
        "id": "b1",
        "durationMs": 2400,
        "speechText": "Natural spoken narration for this beat...",
        "caption": "Short subtitle",
        "camera": { "zoom": 1, "panX": 0, "panY": 0, "shake": 0, "autoFrame": false },
        "action": {
          "type": "whiteboard",
          "clearPrevious": true,
          "elements": [
            { "kind": "axes", "xLabel": "x", "yLabel": "y", "origin": [0.16, 0.78], "width": 0.68, "height": 0.5 },
            { "kind": "curve", "points": [[0.16, 0.78], [0.5, 0.56], [0.84, 0.28]], "color": "#60a5fa", "label": "f(x)" }
          ]
        }
      }
    ]
  }
}
All normalized coordinates MUST be in [0, 1].`;
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

async function callModelWithTimeout(
  ai: GoogleGenAI,
  model: string,
  systemInstruction: string,
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PER_MODEL_TIMEOUT_MS);
  try {
    const isThinkingModel = model.includes('2.5');
    const resp = await ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        temperature: 0.4,
        ...(isThinkingModel ? { thinkingConfig: { thinkingBudget: 1024 } } : {}),
        abortSignal: controller.signal,
      },
    });
    return resp.text ?? '';
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request): Promise<Response> {
  if (!checkRateLimit(req)) {
    return Response.json({ error: 'Rate limit reached. Try again later.' }, { status: 429 });
  }
  let body: DirectSceneBody;
  try {
    body = ((await req.json()) ?? {}) as DirectSceneBody;
  } catch {
    return Response.json({ error: 'Bad JSON' }, { status: 400 });
  }
  if (body.imageDataUrl && body.imageDataUrl.length > 1_500_000) {
    return Response.json({ error: 'Image payload exceeds 1.5 MB guard' }, { status: 413 });
  }

  const requestedMode: AnimationMode =
    body.animationMode === 'plus' || body.animationMode === 'pro' || body.animationMode === 'ultra'
      ? body.animationMode
      : 'ultra';
  const chapterIndex = Math.max(1, Math.min(6, Number(body.chapterIndex) || 1));

  const ai = getGeminiClient();
  if (!ai) {
    const { scene } = sanitizeLivingScene(null, body.intentHint ?? 'explainer');
    return Response.json({
      scene,
      timeline: null,
      deepExplanation: 'GEMINI_API_KEY is not configured on this server; using local visual engine.',
      usedFallback: true,
      model: 'offline',
      fallbackReason: 'no_key',
    }, { status: 200 });
  }

  const historyLines = (Array.isArray(body.history) ? body.history.slice(-6) : [])
    .map((h) => `${String(h.role || 'user').slice(0, 12)}: ${String(h.text || '').slice(0, 260)}`)
    .join('\n');
  const memoryLines = (Array.isArray(body.memories) ? body.memories.slice(-4) : [])
    .map((m) => `- ${String(m).slice(0, 160)}`)
    .join('\n');

  const userPrompt = [
    body.userNote ? `User request (Chapter ${chapterIndex}): ${body.userNote.slice(0, 900)}` : 'Explain and animate this uploaded notebook page.',
    body.activeSceneTitle ? `Previous chapter/stage context: ${body.activeSceneTitle.slice(0, 80)}` : '',
    historyLines ? `Recent conversation:\n${historyLines}` : '',
    memoryLines ? `Recent memories:\n${memoryLines}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: userPrompt },
  ];
  if (body.imageDataUrl) {
    const parsedImg = parseDataUrl(body.imageDataUrl);
    if (parsedImg) parts.unshift({ inlineData: parsedImg });
  }

  const systemPrompt = buildSystemPrompt(requestedMode, chapterIndex, body.persona);

  let lastError = '';
  let lastFailure: DirectorFailure = 'unknown';
  const startedAt = Date.now();
  const attempts: string[] = [];

  outer: for (const model of MODELS) {
    if (deadModels.has(model)) continue;
    for (let attempt = 0; attempt <= RETRY_BACKOFF_MS.length; attempt++) {
      if (Date.now() - startedAt > TOTAL_BUDGET_MS) break outer;
      try {
        const rawText = await callModelWithTimeout(ai, model, systemPrompt, parts);
        if (!rawText.trim()) throw new Error(`${model} returned empty text`);
        const parsedJson = parseModelJson<Record<string, unknown>>(rawText);
        const timelineCandidate = parsedJson.timeline ?? parsedJson;
        const { spec, usedFallback } = sanitizeTimelineResponse(
          timelineCandidate,
          requestedMode,
          typeof parsedJson.title === 'string' ? parsedJson.title : 'Visual Lesson',
        );

        if (!usedFallback && spec) {
          const deepExplanation =
            typeof parsedJson.deepExplanation === 'string' && parsedJson.deepExplanation.trim()
              ? parsedJson.deepExplanation.trim().slice(0, 6000)
              : spec.beats.map((b) => b.speechText).filter(Boolean).join(' ');

          const { scene } = sanitizeLivingScene(null, body.intentHint ?? 'explainer');
          return Response.json({
            scene,
            timeline: spec,
            deepExplanation,
            replyText: deepExplanation,
            hasMoreChapters: Boolean(parsedJson.hasMoreChapters) && chapterIndex < 3,
            nextChapterPrompt:
              typeof parsedJson.nextChapterPrompt === 'string'
                ? parsedJson.nextChapterPrompt.slice(0, 240)
                : undefined,
            usedFallback: false,
            model,
            attempts: attempts.length + 1,
          }, { status: 200 });
        }
        throw new Error(`${model} returned empty timeline beats`);
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        lastFailure = classifyModelError(lastError);
        attempts.push(`${model}:${lastFailure}`);
        if (lastFailure === 'not_found') {
          deadModels.add(model);
          continue outer;
        }
        if (isRetryable(lastFailure) && attempt < RETRY_BACKOFF_MS.length) {
          await sleep(RETRY_BACKOFF_MS[attempt]);
          continue;
        }
        // A parse failure is worth one more sample from the same model.
        if (lastFailure === 'parse' && attempt === 0) continue;
        continue outer;
      }
    }
  }

  const { scene } = sanitizeLivingScene(null, body.intentHint ?? 'explainer');
  return Response.json({
    scene,
    timeline: null,
    deepExplanation: 'Visual director temporarily unavailable — running local continuous animation engine.',
    replyText: 'Running local continuous animation engine.',
    usedFallback: true,
    model: 'fallback',
    fallbackReason: lastFailure,
    attempts,
    debugReason: lastError.slice(0, 200),
  }, { status: 200 });
}
