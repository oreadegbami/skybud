import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  getPersonaById,
  type PersonaId,
  type PersonaProfile,
} from './core/personas';
import type { NotebookMessage, NotebookThread } from './core/notebookTypes';
import type { VisualStagePayload } from './core/visualSchema';
import {
  addMemory,
  addMessage,
  deleteCustomPersona,
  deleteNotebook,
  getRecentMemories,
  listCustomPersonas,
  listMessages,
  listNotebooks,
  loadSettings,
  saveCustomPersona,
  saveNotebook,
  saveSettings,
} from './db/notebookStore';
import {
  onSpeakingStateChange,
  primeAudioContext,
  resolveNextStageVisual,
  sendNotebookTurn,
  speakCompanion,
  stopSpeaking,
  type ReasoningMode,
} from './ai/client';
import { SplitVisualStage } from './stage/SplitVisualStage';
import { CaptureSheet, type CapturedMediaPayload } from './ui/CaptureSheet';
import { PersonaPickerSheet } from './ui/PersonaPickerSheet';

function makeNotebook(personaId: PersonaId, title = 'New Notebook'): NotebookThread {
  const now = Date.now();
  return {
    id: `nb_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title,
    personaId,
    activeVisual: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function App() {
  const [online, setOnline] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [captureTab, setCaptureTab] = useState<'pick' | 'draw' | null>(null);
  const [personaOpen, setPersonaOpen] = useState(false);
  const [stageCollapsed, setStageCollapsed] = useState(false);

  // Resizable 50/50 split ratio (percentage height of top stage, clamped 28%..68%)
  const [splitPct, setSplitPct] = useState(48);
  const workspaceRef = useRef<HTMLElement>(null);
  const draggingSplitRef = useRef(false);

  // Reasoning mode: 'auto' (smart routing) or 'deep' (heavy engineering/coding model first)
  const [reasoningMode, setReasoningMode] = useState<ReasoningMode>('auto');

  const [personaId, setPersonaId] = useState<PersonaId>('sky');
  const [customPersonas, setCustomPersonas] = useState<PersonaProfile[]>([]);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speaking, setSpeaking] = useState(false);

  const [notebooks, setNotebooks] = useState<NotebookThread[]>([]);
  const [currentNb, setCurrentNb] = useState<NotebookThread>(() => makeNotebook('sky', 'New Notebook'));
  const [messages, setMessages] = useState<NotebookMessage[]>([]);
  const [memories, setMemories] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const persona = getPersonaById(personaId, customPersonas);

  useEffect(() => {
    onSpeakingStateChange(setSpeaking);
    return () => {
      onSpeakingStateChange(null);
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  // Probe server AI availability once
  useEffect(() => {
    let cancelled = false;
    fetch('/api/health', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { ai?: boolean } | null) => {
        if (cancelled) return;
        const ok = Boolean(j && j.ai);
        setAiAvailable(ok);
        setOnline(ok);
      })
      .catch(() => {
        if (!cancelled) setAiAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load persisted notebooks, persona settings & memories
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [settings, list, mems, savedCast] = await Promise.all([
        loadSettings(),
        listNotebooks(),
        getRecentMemories(6),
        listCustomPersonas(),
      ]);
      if (cancelled) return;
      setPersonaId(settings.personaId);
      setCustomPersonas(savedCast);
      setVoiceEnabled(settings.voiceEnabled);
      setMemories(mems);

      if (list.length > 0) {
        setNotebooks(list);
        const first = list[0];
        setCurrentNb(first);
        const msgs = await listMessages(first.id);
        if (!cancelled) setMessages(msgs);
      } else {
        const starter = makeNotebook(settings.personaId, 'New Notebook');
        await saveNotebook(starter);
        if (!cancelled) {
          setNotebooks([starter]);
          setCurrentNb(starter);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectNotebook = async (nb: NotebookThread) => {
    stopSpeaking();
    setCurrentNb(nb);
    setStageCollapsed(false);
    setSidebarOpen(false);
    const msgs = await listMessages(nb.id);
    setMessages(msgs);
  };

  const createNewNotebook = async () => {
    stopSpeaking();
    const nb = makeNotebook(persona.id, 'New Notebook');
    await saveNotebook(nb);
    const updated = await listNotebooks();
    setNotebooks(updated);
    setCurrentNb(nb);
    setMessages([]);
    setStageCollapsed(false);
    setSidebarOpen(false);
  };

  const handleRemoveNotebook = async (id: string) => {
    await deleteNotebook(id);
    const remaining = await listNotebooks();
    setNotebooks(remaining);
    if (currentNb.id === id) {
      if (remaining.length > 0) {
        await selectNotebook(remaining[0]);
      } else {
        await createNewNotebook();
      }
    }
  };

  const handleSelectPersona = async (nextPersona: PersonaProfile, nextVoice: boolean) => {
    setPersonaId(nextPersona.id);
    setVoiceEnabled(nextVoice);
    if (nextPersona.isCustom || nextPersona.id.startsWith('custom')) {
      await saveCustomPersona(nextPersona);
      setCustomPersonas(await listCustomPersonas());
    }
    await saveSettings(nextPersona.id, nextVoice, nextPersona.isCustom ? nextPersona : undefined);
    const updatedNb: NotebookThread = { ...currentNb, personaId: nextPersona.id, updatedAt: Date.now() };
    setCurrentNb(updatedNb);
    await saveNotebook(updatedNb);
    if (nextVoice) {
      speakCompanion(nextPersona.greeting, online, nextPersona.voiceName);
    } else {
      stopSpeaking();
    }
  };

  const handleDeleteCustomPersona = async (id: string) => {
    await deleteCustomPersona(id);
    const updatedCast = await listCustomPersonas();
    setCustomPersonas(updatedCast);
    if (personaId === id) {
      setPersonaId('sky');
      await saveSettings('sky', voiceEnabled);
    }
  };

  const onSplitPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingSplitRef.current = true;
  };

  const onSplitPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingSplitRef.current || !workspaceRef.current) return;
    const rect = workspaceRef.current.getBoundingClientRect();
    if (rect.height <= 0) return;
    const pct = ((e.clientY - rect.top) / rect.height) * 100;
    setSplitPct(Math.max(28, Math.min(68, Math.round(pct))));
  };

  const onSplitPointerUp = () => {
    draggingSplitRef.current = false;
  };

  const submitTurn = async (text: string, media?: CapturedMediaPayload) => {
    const cleanText = text.trim();
    if ((!cleanText && !media) || sending) return;
    primeAudioContext();
    setInput('');
    setCaptureTab(null);
    setSending(true);

    const userMsg: NotebookMessage = {
      id: `m_${Date.now().toString(36)}_u`,
      notebookId: currentNb.id,
      role: 'user',
      text: cleanText || (media?.mode === 'doodle' ? 'Sent a notebook sketch' : 'Sent a photo'),
      attachmentUrl: media?.previewUrl,
      attachmentKind: media?.mode,
      createdAt: Date.now(),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    await addMessage(userMsg);

    try {
      const { response } = await sendNotebookTurn({
        message: cleanText || media?.note || '',
        history: nextMessages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
        notebookTitle: currentNb.title,
        activeVisual: currentNb.activeVisual,
        memories,
        persona,
        online,
        reasoningMode,
        imageDataUrl: media?.uploadJpegDataUrl,
        imageMode: media?.mode,
      });

      const compMsg: NotebookMessage = {
        id: `m_${(Date.now() + 1).toString(36)}_c`,
        notebookId: currentNb.id,
        role: 'companion',
        text: response.reply,
        feeling: response.feeling,
        mood: response.mood,
        visual: response.visual,
        voiceName: persona.voiceName,
        createdAt: Date.now() + 1,
      };

      setMessages((prev) => [...prev, compMsg]);
      await addMessage(compMsg);

      // Strict anti-sticky visual resolution: clears old animations on unrelated topics!
      const nextVisual: VisualStagePayload | null = resolveNextStageVisual(currentNb.activeVisual, response);

      const derivedTitle =
        currentNb.title === 'New Notebook' && (response.notebookTitle || cleanText)
          ? (response.notebookTitle || cleanText).slice(0, 42)
          : currentNb.title;

      const updatedNb: NotebookThread = {
        ...currentNb,
        title: derivedTitle,
        personaId: persona.id,
        activeVisual: nextVisual,
        activeRawPhotoUrl: media?.previewUrl || currentNb.activeRawPhotoUrl,
        activeCutoutUrl: media?.uploadJpegDataUrl || currentNb.activeCutoutUrl,
        updatedAt: Date.now(),
      };
      setCurrentNb(updatedNb);
      await saveNotebook(updatedNb);
      setNotebooks(await listNotebooks());

      if (nextVisual) setStageCollapsed(false);

      if (response.memorySummary) {
        await addMemory(currentNb.id, response.memorySummary, response.mood);
        setMemories(await getRecentMemories(6));
      }

      if (voiceEnabled) {
        speakCompanion(response.reply, online, persona.voiceName);
      }
    } finally {
      setSending(false);
    }
  };

  const hasSplitStage = Boolean(!stageCollapsed && currentNb.activeVisual);

  return (
    <div className="shell">
      {/* Slide-out Notebooks / Chats Drawer */}
      {sidebarOpen && (
        <div className="drawer-backdrop" onClick={() => setSidebarOpen(false)}>
          <aside className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="row between mb-12">
              <strong className="drawer-brand">SkyMate</strong>
              <button type="button" className="ghost-icon-btn" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar">
                ×
              </button>
            </div>
            <button type="button" className="new-nb-btn mb-12" onClick={() => void createNewNotebook()}>
              + New Notebook
            </button>
            <div className="nb-list">
              {notebooks.map((nb) => (
                <div
                  key={nb.id}
                  className={`nb-item ${nb.id === currentNb.id ? 'active' : ''}`}
                  onClick={() => void selectNotebook(nb)}
                >
                  <div className="nb-title">{nb.title}</div>
                  {notebooks.length > 1 && (
                    <button
                      type="button"
                      className="nb-del"
                      title="Delete notebook"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleRemoveNotebook(nb.id);
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* Minimal Gemini/Hark Top Bar */}
      <header className="hd">
        <div className="row gap-8 min-w-0">
          <button
            type="button"
            className="ghost-icon-btn"
            aria-label="Open notebooks"
            onClick={() => setSidebarOpen(true)}
          >
            ☰
          </button>
          <span className="hd-title">{currentNb.title}</span>
        </div>

        <div className="row gap-6">
          <button
            type="button"
            className="persona-pill"
            onClick={() => setPersonaOpen(true)}
            title="Switch character & voice"
          >
            <span className="p-dot" style={{ background: persona.accentColor }} />
            <span>{persona.name}</span>
          </button>
          <button
            type="button"
            className={`mode-dot-btn ${online ? 'live' : 'off'}`}
            disabled={!aiAvailable}
            onClick={() => aiAvailable && setOnline((v) => !v)}
            title={online ? 'Online AI active' : 'Offline engine active'}
          >
            <i />
            {online ? 'Live' : 'Offline'}
          </button>
        </div>
      </header>

      {/* Main Workspace: Smooth Resizable 50/50 Split when an animation is active */}
      <main ref={workspaceRef} className={`workspace ${hasSplitStage ? 'split' : 'solo'}`}>
        {hasSplitStage && (
          <>
            <div className="split-top-slot" style={{ flexBasis: `${splitPct}%` }}>
              <SplitVisualStage
                visual={currentNb.activeVisual}
                personaName={persona.name}
                accentColor={persona.accentColor}
                speaking={speaking}
                onCollapse={() => setStageCollapsed(true)}
              />
            </div>
            <div
              className="split-resizer"
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize stage and chat"
              onPointerDown={onSplitPointerDown}
              onPointerMove={onSplitPointerMove}
              onPointerUp={onSplitPointerUp}
              onPointerCancel={onSplitPointerUp}
            >
              <span />
            </div>
          </>
        )}

        <section className="chat-pane">
          {messages.length === 0 ? (
            <div className="empty-state">
              <div className="empty-persona" style={{ color: persona.accentColor }}>
                <span className="p-dot" style={{ background: persona.accentColor }} />
                {persona.name}
              </div>
              <h1 className="empty-greeting">{persona.greeting}</h1>
              <div className="starter-chips">
                <button type="button" className="starter-chip" onClick={() => void submitTurn('solve 2x + 4 = 8')}>
                  Solve 2x + 4 = 8
                </button>
                <button type="button" className="starter-chip" onClick={() => setCaptureTab('draw')}>
                  Open Notebook Pad
                </button>
                <button
                  type="button"
                  className="starter-chip"
                  onClick={() => void submitTurn('animate a short story about a traveler crossing a rainy city toward a glowing spark')}
                >
                  Animate a story
                </button>
                <button
                  type="button"
                  className="starter-chip"
                  onClick={() => void submitTurn('show an RLC circuit with 12V and 3 ohm resistor')}
                >
                  RLC circuit
                </button>
              </div>
            </div>
          ) : (
            <div className="msg-stream">
              {messages.map((m) => (
                <article key={m.id} className={`msg ${m.role}`}>
                  {m.role === 'companion' && (
                    <div className="msg-meta">
                      <span className="p-dot" style={{ background: persona.accentColor }} />
                      <strong style={{ color: persona.accentColor }}>{persona.name}</strong>
                      {m.feeling && <span className="feeling-tag">· {m.feeling}</span>}
                      <button
                        type="button"
                        className="replay-btn"
                        aria-label="Replay voice"
                        onClick={() => {
                          primeAudioContext();
                          speakCompanion(m.text, online, m.voiceName || persona.voiceName);
                        }}
                      >
                        Replay
                      </button>
                    </div>
                  )}
                  {m.attachmentUrl && (
                    <img src={m.attachmentUrl} alt="Notebook attachment" className="msg-img" />
                  )}
                  <div className="msg-text">{m.text}</div>
                  {m.role === 'companion' && m.visual && (stageCollapsed || currentNb.activeVisual !== m.visual) && (
                    <button
                      type="button"
                      className="reopen-stage-btn"
                      onClick={() => {
                        const updated: NotebookThread = { ...currentNb, activeVisual: m.visual ?? null };
                        setCurrentNb(updated);
                        setStageCollapsed(false);
                      }}
                    >
                      View &ldquo;{m.visual.title}&rdquo; on stage
                    </button>
                  )}
                </article>
              ))}
              {sending && (
                <div className="msg companion typing">
                  <span style={{ color: persona.accentColor }}>
                    {persona.name} is {reasoningMode === 'deep' ? 'reasoning deeply…' : 'thinking…'}
                  </span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
          )}

          {/* Clean Gemini/Hark Floating Pill Composer */}
          <form
            className="composer-bar"
            onSubmit={(e) => {
              e.preventDefault();
              void submitTurn(input);
            }}
          >
            <div className="composer-pill">
              <button
                type="button"
                className="composer-icon-btn"
                aria-label="Attach camera or photo"
                title="Camera, Upload, or Notebook Pad"
                onClick={() => setCaptureTab('pick')}
              >
                +
              </button>
              <button
                type="button"
                className="composer-icon-btn pen"
                aria-label="Open full-screen notebook pad"
                title="Write or draw on notebook"
                onClick={() => setCaptureTab('draw')}
              >
                ✎
              </button>
              <input
                type="text"
                className="composer-input"
                placeholder={`Ask ${persona.name} anything…`}
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
              <button
                type="button"
                className={`deep-pill ${reasoningMode === 'deep' ? 'on' : ''}`}
                onClick={() => setReasoningMode((m) => (m === 'deep' ? 'auto' : 'deep'))}
                title="Deep reasoning mode for coding, math & engineering"
              >
                Deep
              </button>
              {speaking ? (
                <button type="button" className="send-pill stop" onClick={stopSpeaking}>
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  className="send-pill"
                  style={input.trim() ? { background: persona.accentColor } : undefined}
                  disabled={!input.trim() || sending}
                  aria-label="Send"
                >
                  ↑
                </button>
              )}
            </div>
          </form>
        </section>
      </main>

      {captureTab && (
        <CaptureSheet
          initialTab={captureTab}
          onClose={() => setCaptureTab(null)}
          onSendMedia={(payload) => void submitTurn(payload.note, payload)}
        />
      )}

      {personaOpen && (
        <PersonaPickerSheet
          activePersonaId={personaId}
          customPersonas={customPersonas}
          voiceEnabled={voiceEnabled}
          online={online}
          onClose={() => setPersonaOpen(false)}
          onSelect={(p, v) => void handleSelectPersona(p, v)}
          onDeleteCustom={(id) => void handleDeleteCustomPersona(id)}
        />
      )}
    </div>
  );
}
