import {
  CharacterRigSchema,
  defaultStickmanRig,
  parseLivingScene,
  type CharacterRig,
  type InkCutout,
  type LivingScene,
  type SceneIntent,
} from '../core/schema';
import type { PersonaProfile } from '../core/personas';
import {
  ChatTurnResponseSchema,
  type ChatTurnResponse,
  type VisualStagePayload,
} from '../core/visualSchema';
import { trySolveMathOffline } from '../core/mathSolver';
import { buildStoryFromPrompt } from '../core/storyBuilder';

let sharedAudioCtx: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;
let speakAbort: AbortController | null = null;
let speakSeq = 0;
let speakingListener: ((speaking: boolean) => void) | null = null;

export function onSpeakingStateChange(cb: ((speaking: boolean) => void) | null): void {
  speakingListener = cb;
}

function notifySpeaking(active: boolean): void {
  speakingListener?.(active);
}

/**
 * Call synchronously inside click/tap handlers BEFORE awaiting fetch('/api/...').
 * Keeps mobile Chrome & iOS Safari from locking audio playback after network latency.
 */
export function primeAudioContext(): void {
  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioContext();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }
  } catch {
    /* ignore */
  }
}

export function stopSpeaking(): void {
  speakSeq += 1;
  try {
    speakAbort?.abort();
  } catch {
    /* ignore */
  }
  speakAbort = null;
  try {
    currentSource?.stop();
  } catch {
    /* ignore */
  }
  currentSource = null;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  notifySpeaking(false);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

function speakWebSpeech(text: string, mySeq: number): void {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      notifySpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.04;
    u.pitch = 1.02;
    u.onstart = () => {
      if (mySeq === speakSeq) notifySpeaking(true);
    };
    u.onend = () => {
      if (mySeq === speakSeq) notifySpeaking(false);
    };
    u.onerror = () => {
      if (mySeq === speakSeq) notifySpeaking(false);
    };
    window.speechSynthesis.speak(u);
  } catch {
    notifySpeaking(false);
  }
}

/**
 * Single-channel character voice playback (prevents overlapping double-audio bugs!).
 * Online: calls /api/speak with the active persona's voiceName.
 * Offline or failure: Web Speech API fallback.
 */
export function speakCompanion(text: string, online = false, voiceName = 'Puck'): void {
  stopSpeaking();
  const clean = text.trim();
  if (!clean) return;
  const mySeq = ++speakSeq;

  if (!online) {
    speakWebSpeech(clean, mySeq);
    return;
  }

  const controller = new AbortController();
  speakAbort = controller;
  const timeout = window.setTimeout(() => controller.abort(), 12_000);

  void (async () => {
    try {
      const res = await fetch('/api/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: clean, voiceName }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (!res.ok) throw new Error(`speak ${res.status}`);
      const json = (await res.json()) as { audioBase64?: string };
      if (!json.audioBase64) throw new Error('no audio');
      if (mySeq !== speakSeq) return;
      primeAudioContext();
      const ctx = sharedAudioCtx;
      if (!ctx) throw new Error('no audio ctx');
      const buf = await ctx.decodeAudioData(base64ToArrayBuffer(json.audioBase64));
      if (mySeq !== speakSeq) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.onended = () => {
        if (currentSource === src) currentSource = null;
        if (mySeq === speakSeq) notifySpeaking(false);
      };
      currentSource = src;
      notifySpeaking(true);
      src.start();
    } catch {
      window.clearTimeout(timeout);
      if (mySeq === speakSeq) speakWebSpeech(clean, mySeq);
    }
  })();
}

/** Smart offline visual + honest reply builder when Wi-Fi/API is unavailable. */
function buildOfflineNotebookTurn(params: {
  message: string;
  persona: PersonaProfile;
  imageMode?: 'doodle' | 'photo';
  hasImage?: boolean;
  detectedCircles?: number;
}): ChatTurnResponse {
  const msg = params.message.trim();
  const lower = msg.toLowerCase();

  // 1. Offline algebraic / arithmetic math animation!
  if (msg) {
    const solved = trySolveMathOffline(msg);
    if (solved) {
      return {
        reply: `${solved.answerText}`,
        feeling: 'sharp',
        mood: 'confident',
        visual: solved.visual,
        notebookTitle: solved.visual.title,
        memorySummary: `Solved "${msg}" step-by-step on the whiteboard.`,
      };
    }
  }

  // 2b. Story / narrative requests ("write a story...", "animate a story about...", "once upon...")
  if (/\b(story|tale|once upon|scene where|character who|traveler|adventure)\b/.test(lower) && msg.length > 10) {
    const storyVisual = buildStoryFromPrompt(msg, params.persona.accentColor);
    return {
      reply: `I set up a 3-beat animated storyboard for that on top. Tell me if you want a darker mood, a plot twist, or a different setting.`,
      feeling: 'drawn in',
      mood: 'curious',
      visual: storyVisual,
      notebookTitle: storyVisual.title,
      memorySummary: `Animated a short story: "${msg.slice(0, 120)}".`,
    };
  }

  // 2. Circuit keywords
  if (/\b(rlc|circuit|resistor|inductor|capacitor|voltage|ohm|current)\b/.test(lower)) {
    const vMatch = lower.match(/(\d+(?:\.\d+)?)\s*v\b/);
    const rMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:ohm|Ω|r\b)/);
    return {
      reply: `Got the RLC circuit up on top right now — live MNA current is running. Tap the Controls drawer if you want to push the voltage or resistance harder.`,
      feeling: 'locked in',
      mood: 'confident',
      visual: {
        kind: 'circuit_lab',
        title: 'Live RLC Circuit Lab',
        mood: 'confident',
        circuit: {
          voltage: vMatch ? Math.min(48, Math.max(1, Number(vMatch[1]))) : 9,
          resistance: rMatch ? Math.min(50, Math.max(0.5, Number(rMatch[1]))) : 2.5,
          inductance: 0.65,
          capacitance: 1.2,
          highlightNode: lower.includes('inductor')
            ? 'inductor'
            : lower.includes('capacitor')
              ? 'capacitor'
              : lower.includes('resistor')
                ? 'resistor'
                : 'battery',
          caption: 'Real-time Modified Nodal Analysis (MNA) waveform',
        },
      },
      notebookTitle: 'RLC Circuit Lab',
      memorySummary: 'Explored a live RLC circuit diagram.',
    };
  }

  // 3. Vehicle / car / truck / drive keywords or wheel-detected doodle!
  if (
    /\b(car|truck|vehicle|drive|race|hill|ramp|fast|sports|offroad|wheel)\b/.test(lower) ||
    (params.hasImage && (params.detectedCircles ?? 0) >= 2)
  ) {
    const style = lower.includes('truck')
      ? 'truck'
      : lower.includes('sport') || lower.includes('fast')
        ? 'sports'
        : lower.includes('offroad') || lower.includes('jeep')
          ? 'offroad'
          : 'sedan';
    const terrain = lower.includes('ramp') || lower.includes('jump')
      ? 'ramp'
      : lower.includes('city')
        ? 'city'
        : lower.includes('flat')
          ? 'flat'
          : 'hills';
    const speed = lower.includes('fast') || lower.includes('race')
      ? 'fast'
      : lower.includes('slow')
        ? 'slow'
        : lower.includes('jump') || lower.includes('stunt')
          ? 'stunt'
          : 'cruise';
    return {
      reply: params.hasImage
        ? `Redrew your sketch into a clean ${style} and put it on the road — no clunky pedals needed. Tap the canvas to boost it, or tell me to make it climb a ramp.`
        : `Put a clean ${style} on the ${terrain} road up top. Tap the stage to bounce it or tell me what to change next.`,
      feeling: 'hyped',
      mood: 'hype',
      visual: {
        kind: 'vector_vehicle',
        title: `Auto-Redrawn ${style[0].toUpperCase() + style.slice(1)}`,
        mood: 'hype',
        vehicle: {
          style,
          color: params.persona.accentColor,
          terrain,
          speed,
          label: `${params.persona.name}'s Ride`,
          caption: 'Auto-redrawn vector physics · tap stage to boost',
        },
      },
      notebookTitle: `Living ${style[0].toUpperCase() + style.slice(1)}`,
      memorySummary: `Auto-redrew and animated a ${style} on ${terrain} terrain.`,
    };
  }

  // 4. Generic image in offline mode
  if (params.hasImage) {
    return {
      reply: `I pulled your ${params.imageMode === 'doodle' ? 'doodle' : 'photo'} onto the stage, but I'm in Offline Mode right now so I can't actually read what's inside it yet. Switch Online AI on — or tell me what it is (like "car", "circuit", or an equation) and I'll animate it right now.`,
      feeling: 'blunt',
      mood: 'blunt',
      visual: {
        kind: 'mood_ambient',
        title: params.imageMode === 'doodle' ? 'Sketch Received (Offline)' : 'Photo Received (Offline)',
        mood: 'curious',
        ambient: {
          theme: 'electric',
          headline: 'Offline Mode Active',
          caption: 'Tell me what it is or turn Online AI on for full vision redraw.',
        },
      },
    };
  }

  // 5. Honest offline conversational reply
  return {
    reply: `Real talk — I'm running offline right now, so I can't pull full AI answers for "${msg}". Try giving me an equation like "solve 2x + 4 = 8", ask for an RLC circuit or a car, or switch Online AI back on.`,
    feeling: 'honest',
    mood: 'blunt',
    visual: null,
  };
}

/** Primary v0.3 unified turn: handles text, doodles, and real photos in one clean notebook chat loop. */
export async function sendNotebookTurn(params: {
  message: string;
  history: Array<{ role: 'user' | 'companion'; text: string }>;
  notebookTitle: string;
  activeVisual: VisualStagePayload | null;
  memories: string[];
  persona: PersonaProfile;
  online: boolean;
  imageDataUrl?: string;
  imageMode?: 'doodle' | 'photo';
  detectedCircles?: number;
}): Promise<{ response: ChatTurnResponse; mode: 'online' | 'offline' }> {
  if (!params.online) {
    return {
      response: buildOfflineNotebookTurn({
        message: params.message,
        persona: params.persona,
        imageMode: params.imageMode,
        hasImage: Boolean(params.imageDataUrl),
        detectedCircles: params.detectedCircles,
      }),
      mode: 'offline',
    };
  }

  for (let attempt = 0; attempt < 2; attempt++) {
  try {
    const res = await fetch('/api/chat-turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: params.message,
        history: params.history.slice(-8),
        notebookTitle: params.notebookTitle,
        activeVisualTitle: params.activeVisual?.title,
        activeVisualKind: params.activeVisual?.kind,
        memories: params.memories.slice(0, 6),
        persona: params.persona,
        imageDataUrl: params.imageDataUrl,
        imageMode: params.imageMode,
      }),
      signal: AbortSignal.timeout(params.imageDataUrl ? 35_000 : 25_000),
    });

    if (!res.ok) throw new Error(`chat-turn ${res.status}`);
    const json = (await res.json()) as unknown;
    const checked = ChatTurnResponseSchema.safeParse(json);
    if (checked.success) {
      return { response: checked.data, mode: 'online' };
    }
  } catch {
    /* clean offline fallback below */
  }
  }

  return {
    response: buildOfflineNotebookTurn({
      message: params.message,
      persona: params.persona,
      imageMode: params.imageMode,
      hasImage: Boolean(params.imageDataUrl),
      detectedCircles: params.detectedCircles,
    }),
    mode: 'offline',
  };
}

// --- Legacy v0.2 helper exports preserved so existing tests & integrations stay green ---
function buildOfflineScene(cutout: InkCutout, hintIntent: SceneIntent, userNote: string): LivingScene {
  if (hintIntent === 'circuit') {
    return {
      version: 1,
      intent: 'circuit',
      title: userNote || 'Offline Circuit Lab',
      objects: [{ id: 'loop', label: 'Drawn Circuit Loop', bbox: [0.15, 0.15, 0.7, 0.7], role: 'circuit_node' }],
      steps: [
        { op: 'setMood', theme: 'neon_lab', particles: 'sparks' },
        { op: 'pulseCircuit', active: true, voltage: 9, resistance: 2.5 },
        { op: 'speak', text: 'Offline MNA Circuit Solver is live!', highlightTargetId: 'loop' },
      ],
      controls: [
        { id: 'voltage', label: 'Voltage', min: 1, max: 24, value: 9, unit: 'V' },
        { id: 'resistance', label: 'Resistance', min: 0.5, max: 15, value: 2.5, unit: 'Ω' },
        { id: 'capacitance', label: 'Capacitance', min: 0.2, max: 5, value: 1.2, unit: 'F' },
      ],
      memorySummary: `Ran offline RLC circuit simulation for "${userNote || 'hand-drawn circuit'}".`,
    };
  }
  return {
    version: 1,
    intent: hintIntent,
    title: userNote || 'Living Ink Sketch',
    objects: [{ id: 'sketch_main', label: 'Lifted Ink', bbox: [0.16, 0.16, 0.68, 0.64], role: 'annotation_target' }],
    steps: [{ op: 'speak', text: `Lifted ${cutout.inkPixels} ink pixels.`, highlightTargetId: 'sketch_main' }],
    memorySummary: `Lifted a notebook sketch (${cutout.inkPixels} ink pixels).`,
  };
}

export async function rigCharacter(
  cutout: InkCutout,
  name: string,
  online: boolean,
): Promise<{ rig: CharacterRig; mode: 'online' | 'offline' }> {
  const local = defaultStickmanRig(cutout.neonDataUrl, name);
  if (!online) return { rig: local, mode: 'offline' };
  try {
    const res = await fetch('/api/rig-character', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageDataUrl: cutout.uploadJpegDataUrl, name }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { rig: local, mode: 'offline' };
    const json = (await res.json()) as { rig?: unknown };
    const parsed = CharacterRigSchema.safeParse({
      ...(typeof json.rig === 'object' && json.rig ? json.rig : {}),
      id: `rig_${Date.now().toString(36)}`,
      textureDataUrl: cutout.neonDataUrl,
    });
    if (parsed.success) return { rig: parsed.data, mode: 'online' };
  } catch {
    /* fallback */
  }
  return { rig: local, mode: 'offline' };
}

export async function directLivingScene(params: {
  cutout: InkCutout;
  hintIntent: SceneIntent;
  userNote: string;
  memories: string[];
  companionName: string;
  online: boolean;
}): Promise<{ scene: LivingScene; mode: 'online' | 'offline' }> {
  if (!params.online) {
    return { scene: buildOfflineScene(params.cutout, params.hintIntent, params.userNote), mode: 'offline' };
  }
  try {
    const res = await fetch('/api/direct-scene', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageDataUrl: params.cutout.uploadJpegDataUrl,
        userNote: params.userNote,
        memories: params.memories,
        companionName: params.companionName,
      }),
      signal: AbortSignal.timeout(28_000),
    });
    if (!res.ok) return { scene: buildOfflineScene(params.cutout, params.hintIntent, params.userNote), mode: 'offline' };
    const json = (await res.json()) as { scene?: unknown };
    const { scene, usedFallback } = parseLivingScene(json.scene, params.hintIntent);
    return { scene, mode: usedFallback ? 'offline' : 'online' };
  } catch {
    return { scene: buildOfflineScene(params.cutout, params.hintIntent, params.userNote), mode: 'offline' };
  }
}

export async function sendChatTurn(params: {
  message: string;
  scene: LivingScene;
  memories: string[];
  companionName: string;
  online: boolean;
}): Promise<{ reply: string; mood: string }> {
  if (!params.online) {
    return { reply: `Offline right now — heard "${params.message}".`, mood: 'blunt' };
  }
  try {
    const res = await fetch('/api/chat-turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: params.message,
        sceneTitle: params.scene.title,
        sceneIntent: params.scene.intent,
        memories: params.memories,
        companionName: params.companionName,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error('offline');
    const json = (await res.json()) as { reply?: string; mood?: string };
    if (json.reply) return { reply: json.reply, mood: json.mood || 'confident' };
  } catch {
    /* fallback */
  }
  return { reply: `Couldn't reach AI for "${params.message}".`, mood: 'blunt' };
}
