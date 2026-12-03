import type { GoogleGenAI } from '@google/genai';
import { checkRateLimit, getGeminiClient, MODELS as SHARED_MODELS } from './_lib/gemini.js';
import { sanitizeLivingScene } from './_lib/sanitizeScene.js';
import type { SceneIntent } from '../src/core/schema.js';

// Model IDs come from the shared helper (env-overridable on Vercel).
// gemini-3-flash-preview is the last resort: it had open quota when the others returned 503.
const MODELS = [SHARED_MODELS.director, SHARED_MODELS.chat, 'gemini-3-flash-preview'].filter(
  (m, i, a) => m && a.indexOf(m) === i,
);
const PER_MODEL_TIMEOUT_MS = 14_000;

interface DirectSceneBody {
  imageDataUrl?: string;
  userNote?: string;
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

function buildSystemPrompt(persona?: DirectSceneBody['persona']): string {
  const personaName = (persona?.name || 'Sky').slice(0, 40);
  const personaDirective = (
    persona?.directive ||
    'Be a sharp, warm, honest, genuinely intelligent study & creative companion.'
  ).slice(0, 420);

  return `You are ${personaName}, the visual intelligence director for SkyBud — a universal visual teaching & living notebook studio.
${personaDirective}

CORE MISSION:
Teach, solve, explain, or animate ANYTHING the user brings — calculus, differential equations, linear algebra, physics, biology cells, chemistry reactions, computer architecture, economics curves, circuits, history timelines, handwritten notes, or expressive doodles. NEVER limit yourself to circuits.

CLASSIFICATION RULES:
1. If an image is attached, classify HANDWRITING vs DRAWING first.
   - If the ink is unreadable, admit it honestly in "speak" instead of guessing.
   - If it is handwritten text/math/diagram (any field), use intent "explainer".
   - If it is an RLC circuit diagram, set simulation "rlc_mna" and include pulseCircuit + V/R/C controls. For ALL OTHER diagrams (biology, physics, CS, economics, calculus, etc.), set simulation "none" and identify 2–6 labeled objects with accurate normalized bboxes.
   - If it is an expressive doodle (friends holding hands, heart, vehicle, character scene), use intent "story_scene" or "character".
2. If NO image is attached (text-only prompt like "teach me calculus", "explain how transformers work", "solve 3x^2 derivative"):
   - NEVER just give a lazy one-line quip!
   - Build a genuine, rich visual lesson using "drawDiagram" (axes + curves + shaded integrals + labeled nodes + arrows), "mathStep" (with morphFrom, morphTo, focusX), "walkTo", "interact" (tap/push/sit/pull/celebrate), "flow", "camera", and clear "speak" narration.
3. Anti-sticky rule:
   - Set visualAction to "replace" whenever the user asks a new topic (e.g. switching from algebra to calculus) or uploads a new sketch.
   - Only use visualAction "keep" if the user explicitly asks a clarifying question about the CURRENT diagram without wanting a new visual.

OUTPUT FORMAT:
Return ONLY valid JSON matching:
{
  "version": 1,
  "intent": "explainer" | "story_scene" | "character",
  "visualAction": "replace" | "keep" | "clear",
  "title": "Short crisp title (<= 60 chars)",
  "replyText": "Rich, clear conversational explanation shown in the thread (2-5 sentences, intelligent and direct)",
  "objects": [{ "id": "obj_1", "label": "Name", "bbox": [x, y, w, h], "role": "diagram_part" | "equation" | "circuit_node" | "character" | "subject" | "prop" | "heart" }],
  "steps": [
    // Allowed ops:
    // { "op": "drawDiagram", "title": "...", "clearPrevious": true, "elements": [
    //    { "kind": "axes", "xLabel": "x", "yLabel": "f(x)", "origin": [0.16, 0.78], "width": 0.68, "height": 0.5 },
    //    { "kind": "curve", "points": [[x,y], ...], "color": "#60a5fa", "label": "f(x)=x^2", "fillUnder": false, "dashed": false },
    //    { "kind": "node", "x": 0.5, "y": 0.4, "w": 0.2, "h": 0.1, "shape": "box"|"circle"|"pill", "label": "Mitochondria", "color": "#d97757" },
    //    { "kind": "arrow", "from": [0.3, 0.4], "to": [0.6, 0.4], "label": "ATP", "color": "#e5e2d9" }
    // ]},
    // { "op": "mathStep", "label": "Step", "expression": "...", "morphFrom": "...", "morphTo": "...", "focusX": 0.5, "note": "...", "isFinal": false },
    // { "op": "walkTo", "x": 0.5, "y": 0.6, "durationMs": 600 },
    // { "op": "interact", "action": "tap"|"push"|"sit"|"pull"|"celebrate", "x": 0.5, "y": 0.6, "durationMs": 600 },
    // { "op": "spotlight", "targetId": "obj_1", "label": "...", "dimBackdrop": 0.5 },
    // { "op": "flow", "path": [[x1,y1],[x2,y2]], "color": "#34d399", "label": "...", "speed": 1.1 },
    // { "op": "drawCallout", "targetId": "obj_1", "text": "...", "color": "#38bdf8" },
    // { "op": "animateObject", "targetId": "obj_1", "motion": "breathe"|"bounce"|"sway"|"glide"|"pulse"|"spin"|"float", "intensity": 1, "durationMs": 1800 },
    // { "op": "camera", "zoom": 1.15, "panX": 0, "panY": 0, "durationMs": 800 },
    // { "op": "setMood", "theme": "default"|"warm_bloom"|"soft_rain"|"neon_lab"|"twilight"|"starlight", "particles": "none"|"hearts"|"sparks"|"rain"|"stars"|"fireflies" },
    // { "op": "pulseCircuit", "active": true, "voltage": 9, "resistance": 2.5, "inductance": 0.65, "capacitance": 1.2 },
    // { "op": "speak", "text": "Concise spoken narration (1-2 punchy sentences)", "caption": "..." }
  ],
  "controls": [],
  "simulation": "none",
  "memorySummary": "One sentence summary"
}
NEVER output null values — omit optional keys instead. All coordinates must be normalized [0, 1].`;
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
    const resp = await ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        temperature: 0.45,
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

  const ai = getGeminiClient();
  if (!ai) {
    const { scene } = sanitizeLivingScene(null, body.intentHint ?? 'explainer');
    return Response.json({
      scene,
      replyText: 'AI key is not configured on this server; running local visual fallback.',
      usedFallback: true,
      model: 'offline',
    }, { status: 200 });
  }

  const historyLines = (Array.isArray(body.history) ? body.history.slice(-6) : [])
    .map((h) => `${String(h.role || 'user').slice(0, 12)}: ${String(h.text || '').slice(0, 220)}`)
    .join('\n');
  const memoryLines = (Array.isArray(body.memories) ? body.memories.slice(-4) : [])
    .map((m) => `- ${String(m).slice(0, 160)}`)
    .join('\n');

  const userPrompt = [
    body.userNote ? `User request: ${body.userNote.slice(0, 800)}` : 'User uploaded a notebook page with no extra note.',
    body.activeSceneTitle ? `Currently on stage (replace unless user explicitly refers to it): ${body.activeSceneTitle.slice(0, 80)}` : '',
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

  const systemPrompt = buildSystemPrompt(body.persona);

  // True 2-model retry: if model 1 fails OR only parses into a fallback, try model 2!
  let lastError = '';
  for (const model of MODELS) {
    try {
      const rawText = await callModelWithTimeout(ai, model, systemPrompt, parts);
      const parsedJson = JSON.parse(rawText) as Record<string, unknown>;
      const { scene, usedFallback } = sanitizeLivingScene(parsedJson, body.intentHint ?? 'explainer');
      if (!usedFallback) {
        const speakStep = scene.steps.find((s) => s.op === 'speak');
        const replyText =
          typeof parsedJson.replyText === 'string' && parsedJson.replyText.trim()
            ? parsedJson.replyText.trim().slice(0, 900)
            : speakStep && speakStep.op === 'speak'
              ? speakStep.text
              : scene.memorySummary;

        return Response.json({
          scene,
          replyText,
          usedFallback: false,
          model,
        }, { status: 200 });
      }
      lastError = `${model} returned unparseable scene`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  const { scene } = sanitizeLivingScene(null, body.intentHint ?? 'explainer');
  return Response.json({
    scene,
    replyText: "I couldn't reach the visual director cleanly just now — try again or sketch a quick prompt.",
    usedFallback: true,
    model: 'fallback',
    debugReason: lastError.slice(0, 140),
  }, { status: 200 });
}
