import type { PersonaProfile } from '../core/personas';
import { ALLOWED_VOICE_NAMES } from '../core/personas';
import {
  defaultStickmanRig,
  parseLivingScene,
  type CharacterRig,
  type LivingScene,
  type SceneIntent,
} from '../core/schema';
import {
  AnimationTimelineSpecSchema,
  buildLocalContinuousLesson,
  type AnimationMode,
  type AnimationTimelineSpec,
  type ContinuousChapterMetadata,
} from '../anim';

const DIRECT_TIMEOUT_MS = 48_000;
const SHORT_TIMEOUT_MS = 15_000;

let sharedAudioCtx: AudioContext | null = null;
let activeAudioSource: AudioBufferSourceNode | null = null;
let activeSpeakAbort: AbortController | null = null;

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
  animationMode?: AnimationMode;
  chapterIndex?: number;
  history?: Array<{ role: string; text: string }>;
  memories?: string[];
  persona?: PersonaProfile;
  activeSceneTitle?: string;
  intentHint?: SceneIntent;
}

export interface DirectSceneResponse {
  scene: LivingScene;
  timeline: AnimationTimelineSpec;
  deepExplanation: string;
  replyText: string;
  chapterMeta: ContinuousChapterMetadata;
  usedFallback: boolean;
  source: 'online' | 'offline';
  model: string;
  /** Why the live director was skipped: busy (503/429), parse, timeout, no_key, network… */
  fallbackReason?: string;
}

export function describeFallbackReason(reason?: string): string {
  switch (reason) {
    case 'busy':
      return 'Live AI is busy right now (free Gemini tier limit), so this is a quick local version.';
    case 'no_key':
      return 'Live AI is not configured on this server, so this is a quick local version.';
    case 'timeout':
      return 'Live AI took too long to answer, so this is a quick local version.';
    case 'parse':
      return 'Live AI sent back a garbled lesson, so this is a quick local version.';
    case 'network':
      return "Couldn't reach SkyBud's server, so this is a quick local version.";
    default:
      return 'Live AI is unavailable right now, so this is a quick local version.';
  }
}

function buildLocalFallbackResponse(req: DirectSceneRequest, fallbackReason = 'unknown'): DirectSceneResponse {
  const mode: AnimationMode = req.animationMode ?? 'ultra';
  const prompt = (req.userNote || req.activeSceneTitle || 'Visual Concept Breakdown').trim();
  const local = buildLocalContinuousLesson(prompt, mode);
  const { scene } = parseLivingScene(null, req.intentHint ?? 'explainer');

  return {
    scene,
    timeline: local.spec,
    deepExplanation: local.deepExplanation,
    replyText: local.deepExplanation,
    chapterMeta: local.chapterMeta,
    usedFallback: true,
    source: 'offline',
    model: 'local-anim-engine',
    fallbackReason,
  };
}

export async function directScene(req: DirectSceneRequest): Promise<DirectSceneResponse> {
  const mode: AnimationMode = req.animationMode ?? 'ultra';
  const chapterIndex = req.chapterIndex ?? 1;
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
        animationMode: mode,
        chapterIndex,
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
      return buildLocalFallbackResponse(req, res.status === 429 ? 'busy' : 'network');
    }

    const data = (await res.json()) as {
      scene?: unknown;
      timeline?: unknown;
      deepExplanation?: string;
      replyText?: string;
      hasMoreChapters?: boolean;
      nextChapterPrompt?: string;
      usedFallback?: boolean;
      model?: string;
      fallbackReason?: string;
    };

    const parsedTimeline = AnimationTimelineSpecSchema.safeParse(data.timeline);
    if (data.usedFallback || !parsedTimeline.success) {
      return buildLocalFallbackResponse(req, data.fallbackReason ?? (data.usedFallback ? 'unknown' : 'parse'));
    }

    const { scene } = parseLivingScene(data.scene, req.intentHint ?? 'explainer');
    const deepExplanation =
      (typeof data.deepExplanation === 'string' && data.deepExplanation.trim()) ||
      (typeof data.replyText === 'string' && data.replyText.trim()) ||
      parsedTimeline.data.beats.map((b) => b.speechText).filter(Boolean).join(' ');

    return {
      scene,
      timeline: parsedTimeline.data,
      deepExplanation,
      replyText: deepExplanation,
      chapterMeta: {
        chapterIndex,
        chapterTitle: parsedTimeline.data.title,
        hasMoreChapters: Boolean(data.hasMoreChapters) && chapterIndex < 3,
        nextChapterPrompt: data.nextChapterPrompt,
      },
      usedFallback: false,
      source: 'online',
      model: data.model || 'gemini',
    };
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    return buildLocalFallbackResponse(req, aborted ? 'timeout' : 'network');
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

export async function speakCompanion(
  text: string,
  voiceName = 'Puck',
  onAudioReady?: (ctx: AudioContext, node: AudioNode) => void,
): Promise<void> {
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
    onAudioReady?.(sharedAudioCtx, src);
    activeAudioSource = src;
    src.start(0);
  } catch {
    if (controller.signal.aborted) return;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.rate = 1.04;
      window.speechSynthesis.speak(utter);
    }
  } finally {
    window.clearTimeout(timer);
    if (activeSpeakAbort === controller) activeSpeakAbort = null;
  }
}
