import {
  CharacterRigSchema,
  defaultStickmanRig,
  parseLivingScene,
  type CharacterRig,
  type InkCutout,
  type LivingScene,
  type SceneIntent,
} from '../core/schema';

let sharedAudioCtx: AudioContext | null = null;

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

function buildOfflineScene(cutout: InkCutout, hintIntent: SceneIntent, userNote: string): LivingScene {
  if (hintIntent === 'circuit') {
    return {
      version: 1,
      intent: 'circuit',
      title: userNote || 'Offline Circuit Lab',
      objects: [
        { id: 'loop', label: 'Drawn Circuit Loop', bbox: [0.15, 0.15, 0.7, 0.7], role: 'circuit_node' },
      ],
      steps: [
        { op: 'setMood', theme: 'neon_lab', particles: 'sparks' },
        { op: 'pulseCircuit', active: true, voltage: 9, resistance: 2.5 },
        { op: 'walkTo', x: 0.22, y: 0.78, durationMs: 700 },
        { op: 'speak', text: 'Offline MNA Circuit Solver is live! Drag Voltage, Resistance, and Capacitance below to see real-time current response.', highlightTargetId: 'loop' },
      ],
      controls: [
        { id: 'voltage', label: 'Voltage', min: 1, max: 24, value: 9, unit: 'V' },
        { id: 'resistance', label: 'Resistance', min: 0.5, max: 15, value: 2.5, unit: 'Ω' },
        { id: 'capacitance', label: 'Capacitance', min: 0.2, max: 5, value: 1.2, unit: 'F' },
      ],
      memorySummary: `Ran offline RLC circuit simulation for "${userNote || 'hand-drawn circuit'}".`,
    };
  }

  if (hintIntent === 'toybox') {
    const wheels = cutout.detectedCircles.slice(0, 2).map((c, idx) => ({
      id: `wheel_${idx}`,
      label: `Wheel ${idx + 1}`,
      // r is normalized by max(w, h); convert to per-axis fractions so wheels stay round on 3:2 pages
      bbox: (() => {
        const m = Math.max(cutout.width, cutout.height);
        const rx = (c.r * m) / Math.max(1, cutout.width);
        const ry = (c.r * m) / Math.max(1, cutout.height);
        return [
          Math.max(0, c.cx - rx),
          Math.max(0, c.cy - ry),
          Math.max(0.01, Math.min(1, rx * 2)),
          Math.max(0.01, Math.min(1, ry * 2)),
        ] as [number, number, number, number];
      })(),
      role: 'wheel' as const,
    }));
    return {
      version: 1,
      intent: 'toybox',
      title: userNote || 'Offline Drawn Vehicle',
      objects: [
        { id: 'veh_1', label: 'Drawn Vehicle', bbox: [0.18, 0.25, 0.64, 0.5], role: 'vehicle' },
        ...wheels,
      ],
      steps: [
        { op: 'emote', mood: 'hype', durationMs: 700 },
        { op: 'mountVehicle', vehicleId: 'veh_1' },
        { op: 'speak', text: `Lifted your sketch offline (${wheels.length} wheel${wheels.length === 1 ? '' : 's'} spotted)! Hit Gas or Reverse below to drive.`, highlightTargetId: 'veh_1' },
      ],
      memorySummary: `Lifted a hand-drawn vehicle offline (${wheels.length} wheels detected).`,
    };
  }

  if (hintIntent === 'journal_card') {
    return {
      version: 1,
      intent: 'journal_card',
      title: userNote || 'Living Margin Note',
      objects: [{ id: 'note_heart', label: 'Your Note', bbox: [0.2, 0.2, 0.6, 0.55], role: 'heart' }],
      steps: [
        { op: 'setMood', theme: 'warm_bloom', particles: 'hearts' },
        { op: 'walkTo', x: 0.2, y: 0.78, durationMs: 800 },
        { op: 'emote', mood: 'comfort', durationMs: 1000 },
        { op: 'speak', text: "I'm right here on the page with you. Even offline, your notebook stays alive.", highlightTargetId: 'note_heart' },
      ],
      memorySummary: 'Created an offline living journal card.',
    };
  }

  return {
    version: 1,
    intent: 'study_note',
    title: userNote || 'Living Ink Sketch',
    objects: [{ id: 'sketch_main', label: 'Lifted Ink', bbox: [0.16, 0.16, 0.68, 0.64], role: 'annotation_target' }],
    steps: [
      { op: 'walkTo', x: 0.24, y: 0.76, durationMs: 750 },
      { op: 'pointAt', targetId: 'sketch_main', label: `${cutout.inkPixels} ink px lifted` },
      { op: 'speak', text: 'I stripped the lined paper and lifted your ink cleanly! Connect online with Gemini to unlock full auto-explanation.', highlightTargetId: 'sketch_main' },
    ],
    memorySummary: `Lifted a notebook sketch offline (${cutout.inkPixels} ink pixels).`,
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
    /* graceful offline fallback */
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
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      return { scene: buildOfflineScene(params.cutout, params.hintIntent, params.userNote), mode: 'offline' };
    }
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
    return {
      reply: `I heard "${params.message}"! I'm running in Offline Mode right now, so flip Online Mode on when you have data for full Gemini replies.`,
      mood: 'curious',
    };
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
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) throw new Error('offline');
    const json = (await res.json()) as { reply?: string; mood?: string };
    if (json.reply) return { reply: json.reply, mood: json.mood || 'happy' };
  } catch {
    /* fallback */
  }
  return {
    reply: `Got it — "${params.message}". (Offline fallback active; check Vercel GEMINI_API_KEY to enable live AI chat.)`,
    mood: 'curious',
  };
}

function speakWebSpeech(text: string): void {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.04;
    u.pitch = 1.05;
    window.speechSynthesis.speak(u);
  } catch {
    /* ignore */
  }
}

let currentSource: AudioBufferSourceNode | null = null;
let speakSeq = 0;

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/**
 * Speak as the companion. Online: Gemini TTS via /api/speak (WAV), played through the primed
 * AudioContext. Offline, or on any failure/timeout: instant Web Speech API fallback.
 */
export function speakCompanion(text: string, online = false): void {
  const mySeq = ++speakSeq;
  try {
    currentSource?.stop();
  } catch {
    /* ignore */
  }
  currentSource = null;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  if (!online || !text.trim()) {
    speakWebSpeech(text);
    return;
  }
  void (async () => {
    try {
      const res = await fetch('/api/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(9_000),
      });
      if (!res.ok) throw new Error(`speak ${res.status}`);
      const json = (await res.json()) as { audioBase64?: string };
      if (!json.audioBase64) throw new Error('no audio');
      if (mySeq !== speakSeq) return; // a newer line superseded this one
      primeAudioContext();
      const ctx = sharedAudioCtx;
      if (!ctx) throw new Error('no audio ctx');
      const buf = await ctx.decodeAudioData(base64ToArrayBuffer(json.audioBase64));
      if (mySeq !== speakSeq) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start();
      currentSource = src;
    } catch {
      if (mySeq === speakSeq) speakWebSpeech(text);
    }
  })();
}
