import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BUILTIN_PERSONAS, getPersonaById, type PersonaProfile } from './core/personas';
import {
  addMemory,
  getRecentMemories,
  listCustomPersonas,
  loadSettings,
  saveSettings,
} from './db/notebookStore';
import {
  appendTimelineChapter,
  chargeAnimationMode,
  ContinuousLessonStage,
  addCredits,
  ANIMATION_TIERS,
  loadPersistedWallet,
  persistWallet,
  refundTransaction,
  type AnimationMode,
  type AnimationTimelineSpec,
  type ContinuousChapterMetadata,
  type CreditWallet,
} from './anim';
import {
  describeFallbackReason,
  directScene,
  primeAudioContext,
  speakCompanion,
  stopSpeaking,
} from './ai/client';
import { StudyMarkdown } from './ui/StudyMarkdown';
import { ClaudeComposer } from './ui/ClaudeComposer';
import { PersonaPicker } from './ui/PersonaPicker';
import { SnapDrawDrawer } from './ui/SnapDrawDrawer';
import { ThinkingCard } from './ui/ThinkingCard';

interface ThreadMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sceneTitle?: string;
  modeBadge?: string;
  source?: 'online' | 'offline';
  /** Shown under a fallback answer: why Live AI was skipped and that credits came back. */
  notice?: string;
  /** Lets a fallback answer offer "Try Live AI again" with the same prompt. */
  retry?: { prompt: string; mode: AnimationMode };
}

interface QuickStarter {
  icon: string;
  subject: string;
  label: string;
  prompt: string;
  recommendedMode: AnimationMode;
}

const STARTERS: QuickStarter[] = [
  {
    icon: '∫',
    subject: 'Maths',
    label: 'Teach me calculus visually',
    prompt: 'Teach me calculus visually — show slope, tangent line, and power rule on f(x) = x^2',
    recommendedMode: 'ultra',
  },
  {
    icon: '♡',
    subject: 'Neuroscience',
    label: 'The chemistry of love',
    prompt: 'Explain the neurochemistry of love and attachment from the VTA to dopamine and oxytocin',
    recommendedMode: 'pro',
  },
  {
    icon: 'Ω',
    subject: 'Circuits',
    label: 'Series RLC transient',
    prompt: 'Explain a series RLC circuit transient response, damping ratio, and energy oscillation',
    recommendedMode: 'ultra',
  },
  {
    icon: '⚡',
    subject: 'Biology',
    label: 'How mitochondria make ATP',
    prompt: 'Explain how mitochondria produce ATP during aerobic vs anaerobic respiration',
    recommendedMode: 'plus',
  },
];

export const App: React.FC = () => {
  const [customPersonas, setCustomPersonas] = useState<PersonaProfile[]>([]);
  const [personaId, setPersonaId] = useState<string>('sky');
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [animationMode, setAnimationMode] = useState<AnimationMode>('ultra');
  const [autoContinue, setAutoContinue] = useState<boolean>(true);
  const [wallet, setWallet] = useState<CreditWallet>(() => loadPersistedWallet(40));
  useEffect(() => persistWallet(wallet), [wallet]);
  /** Bumps on every new lesson / new thread so late chapter responses can't leak into it. */
  const lessonIdRef = useRef(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [activeTimeline, setActiveTimeline] = useState<AnimationTimelineSpec | null>(null);
  const [chapterMeta, setChapterMeta] = useState<ContinuousChapterMetadata>({
    chapterIndex: 1,
    chapterTitle: '',
    hasMoreChapters: false,
  });
  const [isFetchingNextChapter, setIsFetchingNextChapter] = useState<boolean>(false);
  const [cutoutUrl, setCutoutUrl] = useState<string | undefined>(undefined);
  const [pendingUploadUrl, setPendingUploadUrl] = useState<string | null>(null);
  const [stageExpanded, setStageExpanded] = useState<boolean>(true);

  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [draft, setDraft] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [statusLabel, setStatusLabel] = useState<'ready' | 'online' | 'offline'>('ready');
  const [drawerTab, setDrawerTab] = useState<'closed' | 'draw' | 'snap'>('closed');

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
      const [settings, customs] = await Promise.all([
        loadSettings(),
        listCustomPersonas(),
      ]);
      setCustomPersonas(customs);
      setPersonaId(settings.personaId);
      setVoiceEnabled(settings.voiceEnabled);
    })();
  }, []);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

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

  const handleSpeakBeat = useCallback(
    async (text: string, onAudioReady?: (ctx: AudioContext, node: AudioNode) => void) => {
      if (!voiceEnabled) return;
      await speakCompanion(text, activePersona.voiceName, onAudioReady);
    },
    [voiceEnabled, activePersona.voiceName],
  );

  const runPrompt = async (
    textInput: string,
    opts?: { imageDataUrl?: string; modeOverride?: AnimationMode },
  ) => {
    const cleanText = textInput.trim();
    const imageToSend = opts?.imageDataUrl ?? pendingUploadUrl ?? undefined;
    const modeToUse = opts?.modeOverride ?? animationMode;
    if (!cleanText && !imageToSend) return;

    const cost = ANIMATION_TIERS[modeToUse].creditCost;
    if (wallet.balance < cost) {
      setMessages((prev) => [
        ...prev,
        {
          id: `a_nocr_${Date.now()}`,
          role: 'assistant',
          text: `You need ${cost} cr for ${ANIMATION_TIERS[modeToUse].label} and have ${wallet.balance} cr. Switch to a lighter mode or top up your demo credits.`,
          source: 'offline',
        },
      ]);
      return;
    }

    lessonIdRef.current += 1;
    primeAudioContext();
    stopSpeaking();

    const charged = chargeAnimationMode(wallet, modeToUse, cleanText || 'Visual Sketch');
    const chargedTxId = charged.ok ? charged.transaction?.id : undefined;
    if (charged.ok) {
      setWallet(charged.wallet);
    }

    setBusy(true);
    setDraft('');
    setPendingUploadUrl(null);
    if (opts?.modeOverride) setAnimationMode(opts.modeOverride);

    const userMsg: ThreadMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: cleanText || 'Explain and animate my notebook sketch.',
    };
    setMessages((prev) => [...prev, userMsg]);

    try {
      const memories = await getRecentMemories(4);
      const history = messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));

      const res = await directScene({
        userNote: cleanText || undefined,
        imageDataUrl: imageToSend,
        animationMode: modeToUse,
        chapterIndex: 1,
        history,
        memories,
        persona: activePersona,
        activeSceneTitle: activeTimeline?.title,
      });

      // Never charge for a local fallback: refund the upfront credits.
      if (res.usedFallback && chargedTxId) {
        setWallet((w) => refundTransaction(w, chargedTxId));
      }

      setActiveTimeline(res.timeline);
      setChapterMeta(res.usedFallback ? { ...res.chapterMeta, hasMoreChapters: false } : res.chapterMeta);
      setStageExpanded(true);
      setStatusLabel(res.source);
      setCutoutUrl(imageToSend);

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: res.deepExplanation,
          sceneTitle: res.timeline.title,
          modeBadge: res.usedFallback
            ? 'LOCAL PREVIEW'
            : `${modeToUse.toUpperCase()} · ${res.timeline.beats.length} beats`,
          source: res.source,
          notice: res.usedFallback
            ? `${describeFallbackReason(res.fallbackReason)}${chargedTxId ? ' Your credits were refunded.' : ''}`
            : undefined,
          retry: res.usedFallback && cleanText ? { prompt: cleanText, mode: modeToUse } : undefined,
        },
      ]);

      void addMemory(`page_${Date.now()}`, `Explored "${res.timeline.title}"`, modeToUse);
    } finally {
      setBusy(false);
    }
  };

  // Seamless background chapter continuation for continuous lectures
  const handleRequestNextChapter = useCallback(async () => {
    if (!activeTimeline || !chapterMeta.hasMoreChapters || isFetchingNextChapter || busy) return;
    const lessonId = lessonIdRef.current;
    const nextIdx = chapterMeta.chapterIndex + 1;
    const nextPrompt =
      chapterMeta.nextChapterPrompt ||
      `Continue teaching "${activeTimeline.title}" — Part ${nextIdx}: deeper derivations and worked examples`;

    setIsFetchingNextChapter(true);
    try {
      const res = await directScene({
        userNote: nextPrompt,
        animationMode: activeTimeline.mode,
        chapterIndex: nextIdx,
        persona: activePersona,
        activeSceneTitle: activeTimeline.title,
      });

      // The user started a new lesson or thread while this chapter was loading: drop it.
      if (lessonId !== lessonIdRef.current) return;

      // A busy/offline fallback would just replay the local Chapter 1 preview.
      // Don't append it — keep "Continue Now" so the user can retry Live AI.
      // Chained chapters are free: the upfront 1/3/7 cr covers the whole lesson.
      if (res.usedFallback) {
        setChapterMeta((m) => ({ ...m, hasMoreChapters: true }));
        setMessages((prev) => [
          ...prev,
          {
            id: `a_chfail_${Date.now()}`,
            role: 'assistant',
            text: `Part ${nextIdx} isn't ready yet. ${describeFallbackReason(res.fallbackReason).replace(', so this is a quick local version.', '.')} Tap "Continue Now" to try again.`,
            source: 'offline',
          },
        ]);
        return;
      }

      setActiveTimeline((prev) =>
        prev
          ? appendTimelineChapter(prev, res.timeline.beats, {
              chapterIndex: nextIdx,
              extraTokens: res.timeline.initialTokens,
            })
          : res.timeline,
      );
      setChapterMeta({
        chapterIndex: nextIdx,
        chapterTitle: res.timeline.title,
        hasMoreChapters: res.chapterMeta.hasMoreChapters && nextIdx < 3,
        nextChapterPrompt: res.chapterMeta.nextChapterPrompt,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a_ch_${Date.now()}`,
          role: 'assistant',
          text: res.deepExplanation,
          sceneTitle: `${activeTimeline.title} · Part ${nextIdx}`,
          modeBadge: `PART ${nextIdx} APPENDED`,
          source: res.source,
        },
      ]);
    } finally {
      setIsFetchingNextChapter(false);
    }
  }, [activeTimeline, chapterMeta, isFetchingNextChapter, activePersona, busy]);

  const handleCopy = async (m: ThreadMessage) => {
    try {
      await navigator.clipboard.writeText(m.text);
      setCopiedId(m.id);
      window.setTimeout(() => setCopiedId((c) => (c === m.id ? null : c)), 1600);
    } catch {
      /* clipboard blocked */
    }
  };

  const handleTopUp = () => setWallet((w) => addCredits(w, 40));

  const handleNewThread = () => {
    lessonIdRef.current += 1;
    stopSpeaking();
    setActiveTimeline(null);
    setCutoutUrl(undefined);
    setPendingUploadUrl(null);
    setMessages([]);
    setDraft('');
    setChapterMeta({ chapterIndex: 1, chapterTitle: '', hasMoreChapters: false });
  };

  const isHome = messages.length === 0 && !activeTimeline;

  return (
    <div className="app-shell">
      <header className="top-bar">
        <button type="button" className="brand-btn" onClick={handleNewThread}>
          <span className="brand-mark" aria-hidden="true">✦</span>
          <span className="brand-name">SkyBud</span>
          <span className="brand-version">Studio</span>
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
            credits={wallet.balance}
            onSelect={handleSelectPersona}
            onToggleVoice={handleToggleVoice}
          />
        </div>
      </header>

      {isHome ? (
        <main className="home-canvas">
          <div className="home-center">
            <h1 className="editorial-greeting">What are we exploring today?</h1>
            <p className="editorial-sub">
              Ask any question for a continuous voice-synced visual lecture, or sketch any diagram on our dark graph pad.
            </p>

            <ClaudeComposer
              value={draft}
              onChange={setDraft}
              onSubmit={() => void runPrompt(draft)}
              onOpenSketch={() => setDrawerTab('draw')}
              onOpenCamera={() => setDrawerTab('snap')}
              animationMode={animationMode}
              onChangeMode={setAnimationMode}
              autoContinue={autoContinue}
              onToggleAutoContinue={() => setAutoContinue((a) => !a)}
              balance={wallet.balance}
              disabled={busy}
              attachedPreviewUrl={pendingUploadUrl}
              onClearAttachment={() => setPendingUploadUrl(null)}
            />

            <div className="starter-grid" aria-label="Example lessons">
              {STARTERS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className="starter-card"
                  disabled={busy}
                  onClick={() => void runPrompt(s.prompt, { modeOverride: s.recommendedMode })}
                >
                  <span className="starter-icon" aria-hidden="true">{s.icon}</span>
                  <span className="starter-text">
                    <span className="starter-subject">{s.subject}</span>
                    <span className="starter-label">{s.label}</span>
                  </span>
                  <span className="starter-cost">
                    {ANIMATION_TIERS[s.recommendedMode].label} · {ANIMATION_TIERS[s.recommendedMode].creditCost}cr
                  </span>
                </button>
              ))}
            </div>

            <p className="home-footnote">
              {wallet.balance} demo credits · Plus 1 · Pro 3 · Ultra 7 · Continuous chapters are free
              {wallet.balance < 7 && (
                <>
                  {' · '}
                  <button type="button" className="link-btn" onClick={handleTopUp}>
                    Top up demo credits
                  </button>
                </>
              )}
            </p>
          </div>
        </main>
      ) : (
        <main className="workspace-main">
          {activeTimeline && (
            <section className="stage-region">
              <div className="stage-region-bar">
                <span className="stage-region-label">
                  Visual Theater · {activeTimeline.title}
                </span>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => setStageExpanded((e) => !e)}
                >
                  {stageExpanded ? 'Minimize' : 'Show Theater'}
                </button>
              </div>

              {stageExpanded && (
                <ContinuousLessonStage
                  spec={activeTimeline}
                  personaId={activePersona.id}
                  personaAccent={activePersona.accentColor}
                  personaName={activePersona.name}
                  cutoutDataUrl={cutoutUrl}
                  voiceEnabled={voiceEnabled}
                  autoContinue={autoContinue}
                  hasMoreChapters={chapterMeta.hasMoreChapters}
                  isFetchingNextChapter={isFetchingNextChapter}
                  chapterIndex={chapterMeta.chapterIndex}
                  onSpeakBeat={handleSpeakBeat}
                  onStopAudio={stopSpeaking}
                  onRequestNextChapter={() => void handleRequestNextChapter()}
                />
              )}
            </section>
          )}

          <section className="thread-region" aria-label="Study Notes & Explanations">
            {messages.map((m) => (
              <article key={m.id} className={`msg-row is-${m.role}`}>
                <div className="msg-bubble">
                  {m.role === 'assistant' && m.sceneTitle && (
                    <div className="msg-meta">
                      <span>{activePersona.name}</span>
                      <span>·</span>
                      <span>{m.sceneTitle}</span>
                      {m.modeBadge && <span className="msg-mode-tag">{m.modeBadge}</span>}
                    </div>
                  )}
                  {m.role === 'assistant' ? (
                    <StudyMarkdown text={m.text} />
                  ) : (
                    <div className="msg-prose">
                      {m.text.split('\n\n').map((para, idx) => (
                        <p key={idx}>{para}</p>
                      ))}
                    </div>
                  )}
                  {m.notice && <div className="fallback-note">{m.notice}</div>}
                  {m.role === 'assistant' && (
                    <div className="msg-actions">
                      {m.retry && (
                        <button
                          type="button"
                          className="msg-action is-primary"
                          disabled={busy}
                          onClick={() => void runPrompt(m.retry!.prompt, { modeOverride: m.retry!.mode })}
                        >
                          ↻ Try Live AI again
                        </button>
                      )}
                      {m.text.includes('need') && m.id.startsWith('a_nocr_') && (
                        <button type="button" className="msg-action is-primary" onClick={handleTopUp}>
                          + 40 demo credits
                        </button>
                      )}
                      {m.sceneTitle && (
                        <button type="button" className="msg-action" onClick={() => void handleCopy(m)}>
                          {copiedId === m.id ? '✓ Copied' : 'Copy notes'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            ))}

            {busy && (
              <article className="msg-row is-assistant">
                <ThinkingCard
                  personaName={activePersona.name}
                  modeLabel={`${ANIMATION_TIERS[animationMode].label.toUpperCase()} · ${ANIMATION_TIERS[animationMode].creditCost}cr`}
                />
              </article>
            )}
            <div ref={threadEndRef} />
          </section>

          <footer className="docked-composer-wrap">
            <ClaudeComposer
              value={draft}
              onChange={setDraft}
              onSubmit={() => void runPrompt(draft)}
              onOpenSketch={() => setDrawerTab('draw')}
              onOpenCamera={() => setDrawerTab('snap')}
              animationMode={animationMode}
              onChangeMode={setAnimationMode}
              autoContinue={autoContinue}
              onToggleAutoContinue={() => setAutoContinue((a) => !a)}
              balance={wallet.balance}
              disabled={busy}
              placeholder="Ask a follow-up, switch topics, or attach a sketch…"
              attachedPreviewUrl={pendingUploadUrl}
              onClearAttachment={() => setPendingUploadUrl(null)}
            />
          </footer>
        </main>
      )}

      {drawerTab !== 'closed' && (
        <SnapDrawDrawer
          initialTab={drawerTab}
          onClose={() => setDrawerTab('closed')}
          onAttachImage={(dataUrl, defaultPrompt) => {
            setDrawerTab('closed');
            void runPrompt(draft.trim() || defaultPrompt || 'Explain my sketch visually', {
              imageDataUrl: dataUrl,
            });
          }}
        />
      )}
    </div>
  );
};

export default App;
