import type { PersonaProfile } from '../core/personas';
import { ALLOWED_VOICE_NAMES } from '../core/personas';
import {
  defaultStickmanRig,
  parseLivingScene,
  type CharacterRig,
  type LivingScene,
  type SceneIntent,
} from '../core/schema';
import { trySolveMathOffline } from '../core/mathSolver';
import { buildStoryVignette } from '../core/storyBuilder';

const DIRECT_TIMEOUT_MS = 25_000;
const SHORT_TIMEOUT_MS = 15_000;

let sharedAudioCtx: AudioContext | null = null;
let activeAudioSource: AudioBufferSourceNode | null = null;
let activeSpeakAbort: AbortController | null = null;

/**
 * Must be invoked synchronously inside a user tap handler so mobile browsers
 * unlock Web Audio before awaiting network calls.
 */
export function primeAudioContext(): void {
  if (typeof window === 'undefined') return;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume();
  }
}

export function stopSpeaking(): void {
  if (activeSpeakAbort) {
    activeSpeakAbort.abort();
    activeSpeakAbort = null;
  }
  if (activeAudioSource) {
    try {
      activeAudioSource.stop();
    } catch {
      // ignore already stopped source
    }
    activeAudioSource = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export interface DirectSceneRequest {
  userNote?: string;
  imageDataUrl?: string;
  history?: Array<{ role: string; text: string }>;
  memories?: string[];
  persona?: PersonaProfile;
  activeSceneTitle?: string;
  intentHint?: SceneIntent;
}

export interface DirectSceneResponse {
  scene: LivingScene;
  replyText: string;
  usedFallback: boolean;
  source: 'online' | 'offline';
  model: string;
}

function localVisualFallback(req: DirectSceneRequest): DirectSceneResponse {
  const note = (req.userNote || '').trim();
  if (note) {
    const math = trySolveMathOffline(note);
    if (math) {
      return {
        scene: math.scene,
        replyText: math.answerText,
        usedFallback: false,
        source: 'offline',
        model: 'offline-math',
      };
    }
    if (req.intentHint === 'story_scene' || /\b(story|doodle|friends|rain|heart|love)\b/i.test(note)) {
      const story = buildStoryVignette(note);
      const speak = story.steps.find((s) => s.op === 'speak');
      return {
        scene: story,
        replyText: speak && speak.op === 'speak' ? speak.text : story.memorySummary,
        usedFallback: false,
        source: 'offline',
        model: 'offline-story',
      };
    }
  }

  const parsed = parseLivingScene(null, req.intentHint ?? 'explainer');
  return {
    scene: parsed.scene,
    replyText:
      note
        ? `Offline right now — try a math or calculus prompt like "differentiate 3x^2 + 2x" or reconnect for full visual explanations of "${note.slice(0, 60)}".`
        : 'Offline fallback active — sketch an equation or reconnect for full visual analysis.',
    usedFallback: true,
    source: 'offline',
    model: 'offline-fallback',
  };
}

/**
 * Unified brain call: EVERY prompt (with or without a sketch) flows here so
 * questions like "teach me calculus" or "explain a cell diagram" generate live
 * visual scenes instead of freezing the previous stage.
 */
export async function directScene(req: DirectSceneRequest): Promise<DirectSceneResponse> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), DIRECT_TIMEOUT_MS);

  try {
    const res = await fetch('/api/direct-scene', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        userNote: req.userNote,
        imageDataUrl: req.imageDataUrl,
        history: req.history?.slice(-6),
        memories: req.memories?.slice(-4),
        persona: req.persona
          ? {
              name: req.persona.name,
              speakingStyle: req.persona.speakingStyle,
              directive: req.persona.directive,
            }
          : undefined,
        activeSceneTitle: req.activeSceneTitle,
        intentHint: req.intentHint,
      }),
    });

    if (!res.ok) {
      return localVisualFallback(req);
    }

    const data = (await res.json()) as {
      scene?: unknown;
      replyText?: string;
      usedFallback?: boolean;
      model?: string;
    };

    const parsed = parseLivingScene(data.scene, req.intentHint ?? 'explainer');
    const isFallback = Boolean(data.usedFallback) || parsed.usedFallback;

    // If online director degraded to generic fallback, prefer our smart offline calculus/algebra/story engine!
    if (isFallback && req.userNote) {
      const smartOffline = trySolveMathOffline(req.userNote);
      if (smartOffline) {
        return {
          scene: smartOffline.scene,
          replyText: smartOffline.answerText,
          usedFallback: false,
          source: 'offline',
          model: 'offline-math',
        };
      }
    }

    const speakStep = parsed.scene.steps.find((s) => s.op === 'speak');
    const replyText =
      (typeof data.replyText === 'string' && data.replyText.trim()) ||
      (speakStep && speakStep.op === 'speak' ? speakStep.text : parsed.scene.memorySummary);

    return {
      scene: parsed.scene,
      replyText,
      usedFallback: isFallback,
      source: isFallback ? 'offline' : 'online',
      model: data.model || (isFallback ? 'fallback' : 'gemini'),
    };
  } catch {
    return localVisualFallback(req);
  } finally {
    window.clearTimeout(timer);
  }
}

export async function rigCharacter(
  imageDataUrl: string,
  name = 'Sky',
): Promise<{ rig: CharacterRig; usedFallback: boolean; source: 'online' | 'offline' }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), SHORT_TIMEOUT_MS);
  try {
    const res = await fetch('/api/rig-character', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ imageDataUrl, name }),
    });
    if (!res.ok) {
      return { rig: defaultStickmanRig(imageDataUrl, name), usedFallback: true, source: 'offline' };
    }
    const data = (await res.json()) as { rig?: CharacterRig; usedFallback?: boolean };
    const usedFallback = Boolean(data.usedFallback) || !data.rig;
    return {
      rig: data.rig ?? defaultStickmanRig(imageDataUrl, name),
      usedFallback,
      source: usedFallback ? 'offline' : 'online',
    };
  } catch {
    return { rig: defaultStickmanRig(imageDataUrl, name), usedFallback: true, source: 'offline' };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function speakCompanion(text: string, voiceName = 'Puck'): Promise<void> {
  const cleanText = text.trim().slice(0, 420);
  if (!cleanText) return;
  stopSpeaking();

  const safeVoice = ALLOWED_VOICE_NAMES.has(voiceName) ? voiceName : 'Puck';
  const controller = new AbortController();
  activeSpeakAbort = controller;
  const timer = window.setTimeout(() => controller.abort(), SHORT_TIMEOUT_MS);

  try {
    const res = await fetch('/api/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ text: cleanText, voiceName: safeVoice }),
    });
    if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
    const data = (await res.json()) as { audioBase64?: string };
    if (!data.audioBase64) throw new Error('Missing audio payload');

    const binary = atob(data.audioBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

    primeAudioContext();
    if (!sharedAudioCtx) throw new Error('No AudioContext');
    const audioBuf = await sharedAudioCtx.decodeAudioData(bytes.buffer.slice(0));
    if (controller.signal.aborted) return;

    const src = sharedAudioCtx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(sharedAudioCtx.destination);
    activeAudioSource = src;
    src.start(0);
  } catch {
    if (controller.signal.aborted) return;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.rate = 1.03;
      window.speechSynthesis.speak(utter);
    }
  } finally {
    window.clearTimeout(timer);
    if (activeSpeakAbort === controller) activeSpeakAbort = null;
  }
}
