import { checkRateLimit, getGeminiClient, MODELS, stripDataUrlPrefix } from './_lib/gemini.js';
import { sanitizeScene } from './_lib/sanitizeScene.js';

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
      history?: string[];
      memories?: string[];
      companionName?: string;
      persona?: { name?: string; directive?: string; speakingStyle?: string };
      activeSceneTitle?: string;
    };
    if (!body.imageDataUrl || body.imageDataUrl.length > 1_500_000) {
      return Response.json({ error: 'Missing or oversized imageDataUrl' }, { status: 400 });
    }
    const { mimeType, data } = stripDataUrlPrefix(body.imageDataUrl);
    const memoryBlock = (body.memories || []).slice(0, 6).map((m, i) => `${i + 1}. ${m}`).join('\n');
    const historyBlock = (body.history || [])
      .slice(-4)
      .map((h) => String(h).slice(0, 400))
      .join('\n');
    const activeName = body.persona?.name || body.companionName || 'Sky';
    const personaContext = body.persona?.directive
      ? `\nPersona directive: ${String(body.persona.directive).slice(0, 400)}`
      : '';

    const prompt = `You are ${activeName}, a warm, sharp hand-drawn companion living inside the user's paper notebook.${personaContext}
Past notebook memories:
${memoryBlock || '(First page together!)'}
${historyBlock ? `\nRecent turns:\n${historyBlock}` : ''}
${body.activeSceneTitle ? `\nActive stage title (reference only if the user explicitly asks to continue, zoom, or modify it): "${body.activeSceneTitle}"` : ''}

User's note/question: ${body.userNote || '(Just snapped this page — figure out what they drew or wrote!)'}

HANDWRITING-FIRST & HONESTY RULES:
- Inspect the uploaded image for handwritten text, words, or equations BEFORE assuming a pictorial drawing.
- If ink is illegible or user slang is ambiguous, state this plainly inside "speak" instead of fabricating objects.
- Unrelated turns must use "visualAction": "replace" (or "clear" if no stage visual is needed).
- Never output raw SVG, HTML, or executable code.

Classify the page intent as ONE of: "character", "explainer", "story_scene".
- "character": hand-drawn character / stickman figure.
- "explainer": equations, class notes, technical diagrams, or RLC circuit schematics. For math derivations, use mathStep with optional morphFrom, morphTo, focusX, plus walkTo and interact. For RLC circuits, set "simulation": "rlc_mna", include pulseCircuit (with active, voltage, resistance, inductance, capacitance) and controls for voltage, resistance, capacitance.
- "story_scene": expressive doodles (e.g. two figures, a heart, a vehicle) or a short 3-5 beat story vignette using animateObject, camera, setMood, and speak.

Return ONLY strict JSON matching LivingScene v1 (max 36 steps):
{
  "version": 1,
  "intent": "character|explainer|story_scene",
  "visualAction": "replace|clear|keep",
  "title": "Short title",
  "objects": [
    { "id": "obj1", "label": "What it is", "bbox": [x, y, w, h], "role": "subject|character|diagram_part|circuit_node|equation|prop|heart" }
  ],
  "steps": [
    { "op": "setMood", "theme": "default|warm_bloom|soft_rain|neon_lab|twilight|starlight", "particles": "none|hearts|sparks|rain|stars|fireflies" },
    { "op": "camera", "zoom": 1.1, "panX": 0, "panY": 0, "durationMs": 1200 },
    { "op": "walkTo", "x": 0.25, "y": 0.78, "durationMs": 800 },
    { "op": "interact", "action": "tap|push|sit|pull|celebrate", "x": 0.5, "y": 0.5, "targetId": "obj1", "durationMs": 900 },
    { "op": "emote", "mood": "happy|curious|hype|calm|comfort|blunt", "durationMs": 1200 },
    { "op": "animateObject", "targetId": "obj1", "motion": "breathe|bounce|sway|glide|pulse|spin|float", "intensity": 1, "durationMs": 1800 },
    { "op": "spotlight", "targetId": "obj1", "label": "Key focus", "dimBackdrop": 0.55 },
    { "op": "flow", "path": [[0.2, 0.3], [0.8, 0.3]], "color": "#34d399", "speed": 1 },
    { "op": "mathStep", "expression": "2x + 4 = 8", "morphFrom": "2x + 4 = 8", "morphTo": "2x = 4", "focusX": 0.5 },
    { "op": "drawCallout", "targetId": "obj1", "text": "Short callout", "color": "#38bdf8" },
    { "op": "pulseCircuit", "active": true, "voltage": 9, "resistance": 2.5, "inductance": 0.65, "capacitance": 1.2 },
    { "op": "speak", "text": "Warm, direct, human-sounding explanation or reaction (max 2 sentences).", "highlightTargetId": "obj1" }
  ],
  "controls": [],
  "simulation": "none|rlc_mna",
  "memorySummary": "One concise sentence summarizing what happened on this page for future recall."
}
Use ONLY the 12 operations listed above. All coordinates must be in [0, 1] and bbox width/height in [0.01, 1].`;

    const models = [MODELS.director, MODELS.chat].filter((m, i, a) => m && a.indexOf(m) === i);
    let lastErr = 'Director returned non-JSON';
    for (const model of models) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [
            { role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType, data } }] },
          ],
          config: { responseMimeType: 'application/json' },
        });

        let raw: unknown;
        try {
          raw = JSON.parse(res.text || '{}');
        } catch {
          lastErr = 'Director returned non-JSON';
          continue;
        }
        const sanitized = sanitizeScene(raw, 'explainer');
        if (sanitized.usedFallback && model !== models[models.length - 1]) {
          lastErr = 'Director output failed validation';
          continue;
        }
        return Response.json({ scene: sanitized.scene, model, usedFallback: sanitized.usedFallback });
      } catch (err) {
        lastErr = (err as Error).message;
      }
    }
    return Response.json({ error: lastErr }, { status: 502 });
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
