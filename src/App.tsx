import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BUILTIN_PERSONAS, getPersonaById, type PersonaProfile } from './core/personas';
import { resolveNextScene, type CharacterRig, type InkCutout, type LivingScene } from './core/schema';
import { SAMPLE_FIXTURES } from './core/sampleFixtures';
import {
  addMemory,
  getLatestCompanion,
  getRecentMemories,
  listCustomPersonas,
  loadSettings,
  saveSettings,
} from './db/notebookStore';
import { directScene, primeAudioContext, speakCompanion, stopSpeaking } from './ai/client';
import { LivingStage } from './stage/LivingStage';
import { ClaudeComposer } from './ui/ClaudeComposer';
import { PersonaPicker } from './ui/PersonaPicker';
import { SketchPad } from './ui/SketchPad';
import { SnapCropper } from './ui/SnapCropper';

interface ThreadMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sceneTitle?: string;
  source?: 'online' | 'offline';
}

interface QuickStarter {
  label: string;
  prompt: string;
  fixtureId?: string;
}

const STARTERS: QuickStarter[] = [
  { label: 'Teach me calculus visually', prompt: 'Teach me calculus visually — show slope, tangent line, and power rule on f(x) = x^2' },
  { label: 'Explain how a cell makes ATP', prompt: 'Explain a biology cell diagram showing how mitochondria generate ATP with animated flow' },
  { label: 'Solve 2x + 4 = 8 step-by-step', prompt: 'Solve 2x + 4 = 8' },
  { label: 'Animate two drawn friends', prompt: 'Two friends holding hands in soft rain', fixtureId: 'sample_two_friends' },
];

export interface AppProps {
  /**
   * Optional modal hooks so Hark can wire Olamide's existing SketchPad & SnapCropper
   * directly into the Claude composer's "Draw" and "Snap / Upload" buttons.
   */
  renderSketchModal?: (onComplete: (cutout: InkCutout) => void, onClose: () => void) => React.ReactNode;
  renderSnapModal?: (onComplete: (cutout: InkCutout, rawUrl?: string) => void, onClose: () => void) => React.ReactNode;
}

export const App: React.FC<AppProps> = ({ renderSketchModal, renderSnapModal }) => {
  const [customPersonas, setCustomPersonas] = useState<PersonaProfile[]>([]);
  const [personaId, setPersonaId] = useState<string>('sky');
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [companion, setCompanion] = useState<CharacterRig | null>(null);

  const [activeScene, setActiveScene] = useState<LivingScene | null>(null);
  const [cutoutUrl, setCutoutUrl] = useState<string | undefined>(undefined);
  const [rawPhotoUrl, setRawPhotoUrl] = useState<string | undefined>(undefined);
  const [pendingUploadUrl, setPendingUploadUrl] = useState<string | null>(null);
  const [stageExpanded, setStageExpanded] = useState<boolean>(true);

  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [draft, setDraft] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [statusLabel, setStatusLabel] = useState<'ready' | 'online' | 'offline'>('ready');
  const [modalMode, setModalMode] = useState<'none' | 'sketch' | 'snap'>('none');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const allPersonas = useMemo(
    () => [...BUILTIN_PERSONAS, ...customPersonas],
    [customPersonas],
  );
  const activePersona = useMemo(
    () => getPersonaById(personaId, customPersonas),
    [personaId, customPersonas],
  );

  useEffect(() => {
    void (async () => {
      const [settings, customs, rig] = await Promise.all([
        loadSettings(),
        listCustomPersonas(),
        getLatestCompanion(),
      ]);
      setCustomPersonas(customs);
      setPersonaId(settings.personaId);
      setVoiceEnabled(settings.voiceEnabled);
      if (rig) setCompanion(rig);
    })();
  }, []);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  const handleSpeakStep = useCallback(
    (text: string) => {
      if (!voiceEnabled) return;
      void speakCompanion(text, activePersona.voiceName);
    },
    [voiceEnabled, activePersona.voiceName],
  );

  const handleSelectPersona = (p: PersonaProfile) => {
    setPersonaId(p.id);
    void saveSettings(p.id, voiceEnabled);
  };

  const handleToggleVoice = () => {
    const next = !voiceEnabled;
    if (!next) stopSpeaking();
    setVoiceEnabled(next);
    void saveSettings(personaId, next);
  };

  const runPrompt = async (
    textInput: string,
    opts?: { imageDataUrl?: string; cutoutPreview?: string; rawUrl?: string },
  ) => {
    const cleanText = textInput.trim();
    const imageToSend = opts?.imageDataUrl ?? pendingUploadUrl ?? undefined;
    if (!cleanText && !imageToSend) return;

    primeAudioContext();
    stopSpeaking();
    setBusy(true);
    setDraft('');
    setPendingUploadUrl(null);

    const userMsg: ThreadMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: cleanText || 'Explain this notebook sketch visually.',
    };
    setMessages((prev) => [...prev, userMsg]);

    try {
      const memories = await getRecentMemories(4);
      const history = messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));

      const res = await directScene({
        userNote: cleanText || undefined,
        imageDataUrl: imageToSend,
        history,
        memories,
        persona: activePersona,
        activeSceneTitle: activeScene?.title,
      });

      const nextScene = resolveNextScene(activeScene, res.scene, res.scene.visualAction ?? 'replace');
      setActiveScene(nextScene);
      setStageExpanded(true);
      setStatusLabel(res.source);

      if (opts?.cutoutPreview) setCutoutUrl(opts.cutoutPreview);
      else if (!imageToSend) setCutoutUrl(undefined);

      if (opts?.rawUrl) setRawPhotoUrl(opts.rawUrl);
      else if (!imageToSend) setRawPhotoUrl(undefined);

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: res.replyText,
          sceneTitle: nextScene?.title,
          source: res.source,
        },
      ]);

      if (nextScene) {
        void addMemory(`page_${Date.now()}`, nextScene.memorySummary, nextScene.intent);
      }
      if (voiceEnabled && res.replyText) {
        void speakCompanion(res.replyText, activePersona.voiceName);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleStarterClick = (starter: QuickStarter) => {
    primeAudioContext();
    if (starter.fixtureId) {
      const fx = SAMPLE_FIXTURES.find((f) => f.id === starter.fixtureId);
      if (fx) {
        setActiveScene(fx.scene);
        setCutoutUrl(fx.cutoutSvgDataUrl);
        setRawPhotoUrl(fx.paperSvgDataUrl);
        setStageExpanded(true);
        const speak = fx.scene.steps.find((s) => s.op === 'speak');
        const reply = speak && speak.op === 'speak' ? speak.text : fx.scene.memorySummary;
        setMessages((prev) => [
          ...prev,
          { id: `u_${Date.now()}`, role: 'user', text: starter.label },
          { id: `a_${Date.now() + 1}`, role: 'assistant', text: reply, sceneTitle: fx.scene.title, source: 'offline' },
        ]);
        return;
      }
    }
    void runPrompt(starter.prompt);
  };

  const handleDirectFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPendingUploadUrl(reader.result);
        setRawPhotoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleNewThread = () => {
    stopSpeaking();
    setActiveScene(null);
    setCutoutUrl(undefined);
    setRawPhotoUrl(undefined);
    setPendingUploadUrl(null);
    setMessages([]);
    setDraft('');
  };

  const isHome = messages.length === 0 && !activeScene;

  return (
    <div className="app-shell">
      <header className="top-bar">
        <button type="button" className="brand-btn" onClick={handleNewThread}>
          <span className="brand-mark" aria-hidden="true">✦</span>
          <span className="brand-name">SkyBud</span>
          <span className="brand-version">v1.2</span>
        </button>

        <div className="top-bar-right">
          {statusLabel !== 'ready' && (
            <span className={`status-badge is-${statusLabel}`}>
              {statusLabel === 'online' ? 'Live AI' : 'Local Engine'}
            </span>
          )}
          <PersonaPicker
            personas={allPersonas}
            active={activePersona}
            voiceEnabled={voiceEnabled}
            onSelect={handleSelectPersona}
            onToggleVoice={handleToggleVoice}
          />
        </div>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={handleDirectFileUpload}
      />

      {isHome ? (
        <main className="home-canvas">
          <div className="home-center">
            <h1 className="editorial-greeting">What are we exploring today?</h1>
            <p className="editorial-sub">
              Ask any question, solve calculus or algebra visually, or attach a sketch of any diagram to watch it come alive.
            </p>

            <ClaudeComposer
              value={draft}
              onChange={setDraft}
              onSubmit={() => void runPrompt(draft)}
              onOpenSketch={() => setModalMode('sketch')}
              onOpenCamera={() => setModalMode('snap')}
              disabled={busy}
              attachedPreviewUrl={pendingUploadUrl}
              onClearAttachment={() => setPendingUploadUrl(null)}
            />

            <div className="starter-pills" aria-label="Example prompts">
              {STARTERS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className="starter-pill"
                  onClick={() => handleStarterClick(s)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </main>
      ) : (
        <main className="workspace-main">
          {activeScene && (
            <section className="stage-region">
              <div className="stage-region-bar">
                <span className="stage-region-label">Visual Stage · {activeScene.title}</span>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => setStageExpanded((e) => !e)}
                >
                  {stageExpanded ? 'Minimize' : 'Show Stage'}
                </button>
              </div>
              {stageExpanded && (
                <LivingStage
                  scene={activeScene}
                  companion={companion}
                  cutoutDataUrl={cutoutUrl}
                  rawPhotoDataUrl={rawPhotoUrl}
                  onSpeakStep={handleSpeakStep}
                />
              )}
            </section>
          )}

          <section className="thread-region" aria-label="Conversation">
            {messages.map((m) => (
              <article key={m.id} className={`msg-row is-${m.role}`}>
                <div className="msg-bubble">
                  {m.role === 'assistant' && m.sceneTitle && (
                    <div className="msg-meta">
                      <span>{activePersona.name}</span>
                      <span>·</span>
                      <span>{m.sceneTitle}</span>
                    </div>
                  )}
                  <p>{m.text}</p>
                </div>
              </article>
            ))}
            {busy && (
              <article className="msg-row is-assistant">
                <div className="msg-bubble is-thinking">
                  Directing visual scene and explanation…
                </div>
              </article>
            )}
            <div ref={threadEndRef} />
          </section>

          <footer className="docked-composer-wrap">
            <ClaudeComposer
              value={draft}
              onChange={setDraft}
              onSubmit={() => void runPrompt(draft)}
              onOpenSketch={() => setModalMode('sketch')}
              onOpenCamera={() => setModalMode('snap')}
              disabled={busy}
              placeholder="Ask a follow-up, switch topics (e.g. calculus, biology), or attach a sketch…"
              attachedPreviewUrl={pendingUploadUrl}
              onClearAttachment={() => setPendingUploadUrl(null)}
            />
          </footer>
        </main>
      )}

      {modalMode === 'sketch' &&
        (renderSketchModal ? (
          renderSketchModal(
            (cutout) => {
              setModalMode('none');
              void runPrompt(draft || 'Explain or animate my sketch', {
                imageDataUrl: cutout.uploadJpegDataUrl,
                cutoutPreview: cutout.neonDataUrl || cutout.rgbaDataUrl,
              });
            },
            () => setModalMode('none'),
          )
        ) : (
          <div className="legacy-modal" role="dialog" aria-label="Sketch">
            <SketchPad
              mode="page"
              onCancel={() => setModalMode('none')}
              onConfirm={(p) => {
                setModalMode('none');
                void runPrompt(p.userNote || draft || 'Explain or animate my sketch', {
                  imageDataUrl: p.cutout.uploadJpegDataUrl,
                  cutoutPreview: p.cutout.neonDataUrl || p.cutout.rgbaDataUrl,
                  rawUrl: p.rawCropDataUrl,
                });
              }}
            />
          </div>
        ))}

      {modalMode === 'snap' &&
        (renderSnapModal ? (
          renderSnapModal(
            (cutout, rawUrl) => {
              setModalMode('none');
              void runPrompt(draft || 'Explain this notebook page visually', {
                imageDataUrl: cutout.uploadJpegDataUrl,
                cutoutPreview: cutout.neonDataUrl || cutout.rgbaDataUrl,
                rawUrl,
              });
            },
            () => setModalMode('none'),
          )
        ) : (
          <div className="legacy-modal" role="dialog" aria-label="Snap a notebook page">
            <SnapCropper
              mode="page"
              onCancel={() => setModalMode('none')}
              onConfirm={(p) => {
                setModalMode('none');
                void runPrompt(p.userNote || draft || 'Explain this notebook page visually', {
                  imageDataUrl: p.cutout.uploadJpegDataUrl,
                  cutoutPreview: p.cutout.neonDataUrl || p.cutout.rgbaDataUrl,
                  rawUrl: p.rawCropDataUrl,
                });
              }}
            />
          </div>
        ))}
    </div>
  );
};

export default App;
