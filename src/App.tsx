import { useEffect, useRef, useState } from 'react';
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
  deleteNotebook,
  getRecentMemories,
  listMessages,
  listNotebooks,
  loadSettings,
  saveNotebook,
  saveSettings,
} from './db/notebookStore';
import {
  onSpeakingStateChange,
  primeAudioContext,
  sendNotebookTurn,
  speakCompanion,
  stopSpeaking,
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
  const [captureOpen, setCaptureOpen] = useState(false);
  const [personaOpen, setPersonaOpen] = useState(false);
  const [stageCollapsed, setStageCollapsed] = useState(false);

  const [personaId, setPersonaId] = useState<PersonaId>('sky');
  const [customPersona, setCustomPersona] = useState<PersonaProfile | undefined>(undefined);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speaking, setSpeaking] = useState(false);

  const [notebooks, setNotebooks] = useState<NotebookThread[]>([]);
  const [currentNb, setCurrentNb] = useState<NotebookThread>(() => makeNotebook('sky', 'New Notebook'));
  const [messages, setMessages] = useState<NotebookMessage[]>([]);
  const [memories, setMemories] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const persona = getPersonaById(personaId, customPersona);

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
      const [settings, list, mems] = await Promise.all([
        loadSettings(),
        listNotebooks(),
        getRecentMemories(6),
      ]);
      if (cancelled) return;
      setPersonaId(settings.personaId);
      setCustomPersona(settings.customPersona);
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
    if (nextPersona.id === 'custom') setCustomPersona(nextPersona);
    setVoiceEnabled(nextVoice);
    await saveSettings(
      nextPersona.id,
      nextVoice,
      nextPersona.id === 'custom' ? nextPersona : customPersona,
    );
    const updatedNb: NotebookThread = { ...currentNb, personaId: nextPersona.id, updatedAt: Date.now() };
    setCurrentNb(updatedNb);
    await saveNotebook(updatedNb);
    if (nextVoice) {
      speakCompanion(nextPersona.greeting, online, nextPersona.voiceName);
    } else {
      stopSpeaking();
    }
  };

  const submitTurn = async (text: string, media?: CapturedMediaPayload) => {
    const cleanText = text.trim();
    if ((!cleanText && !media) || sending) return;
    primeAudioContext();
    setInput('');
    setCaptureOpen(false);
    setSending(true);

    const userMsg: NotebookMessage = {
      id: `m_${Date.now().toString(36)}_u`,
      notebookId: currentNb.id,
      role: 'user',
      text: cleanText || (media?.mode === 'doodle' ? 'Sent a scribble' : 'Sent a photo'),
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
        imageDataUrl: media?.uploadJpegDataUrl,
        imageMode: media?.mode,
        detectedCircles: media?.detectedCircles,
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

      const nextVisual: VisualStagePayload | null =
        response.visual !== undefined ? response.visual : currentNb.activeVisual;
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
            <div className="row between mb-10">
              <strong>Notebooks</strong>
              <button type="button" className="mini-btn" onClick={() => setSidebarOpen(false)}>
                Close
              </button>
            </div>
            <button type="button" className="btn primary full mb-10" onClick={() => void createNewNotebook()}>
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

      {/* Top Header */}
      <header className="hd">
        <div className="row gap-8">
          <button
            type="button"
            className="icon-btn"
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
            style={{ borderColor: `${persona.accentColor}88` }}
            onClick={() => setPersonaOpen(true)}
            title="Switch character & voice"
          >
            <span className="p-dot" style={{ background: persona.accentColor }} />
            <span>{persona.name}</span>
          </button>
          <button
            type="button"
            className={`mode-badge ${online ? 'live' : 'off'}`}
            disabled={!aiAvailable}
            onClick={() => aiAvailable && setOnline((v) => !v)}
          >
            {online ? 'AI' : 'Offline'}
          </button>
        </div>
      </header>

      {/* Main Split Workspace: Top Half = Live Animation Stage, Bottom Half = Conversation & Composer */}
      <main className={`workspace ${hasSplitStage ? 'split' : 'solo'}`}>
        {hasSplitStage && (
          <SplitVisualStage
            visual={currentNb.activeVisual}
            attachmentUrl={currentNb.activeCutoutUrl || currentNb.activeRawPhotoUrl}
            attachmentKind={currentNb.activeRawPhotoUrl ? 'photo' : undefined}
            personaName={persona.name}
            accentColor={persona.accentColor}
            speaking={speaking}
            onCollapse={() => setStageCollapsed(true)}
          />
        )}

        <section className="chat-pane">
          {messages.length === 0 ? (
            <div className="empty-state">
              <div className="empty-badge" style={{ borderColor: persona.accentColor, color: persona.accentColor }}>
                {persona.name} · {persona.voiceName}
              </div>
              <p className="empty-greeting">{persona.greeting}</p>
              <div className="starter-chips">
                <button
                  type="button"
                  className="starter-chip"
                  onClick={() => void submitTurn('solve 2x + 4 = 8')}
                >
                  Solve 2x + 4 = 8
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
                <div key={m.id} className={`msg ${m.role}`}>
                  {m.role === 'companion' && (
                    <div className="msg-meta">
                      <strong style={{ color: persona.accentColor }}>{persona.name}</strong>
                      {m.feeling && <span className="feeling-tag">feels {m.feeling}</span>}
                      <button
                        type="button"
                        className="replay-btn"
                        onClick={() => {
                          primeAudioContext();
                          speakCompanion(m.text, online, m.voiceName || persona.voiceName);
                        }}
                      >
                        🔊
                      </button>
                    </div>
                  )}
                  {m.attachmentUrl && (
                    <img src={m.attachmentUrl} alt="Notebook attachment" className="msg-img" />
                  )}
                  <div className="msg-text">{m.text}</div>
                  {m.role === 'companion' && m.visual && stageCollapsed && (
                    <button
                      type="button"
                      className="reopen-stage-btn"
                      onClick={() => {
                        const updated: NotebookThread = { ...currentNb, activeVisual: m.visual ?? null };
                        setCurrentNb(updated);
                        setStageCollapsed(false);
                      }}
                    >
                      Show animation on top stage
                    </button>
                  )}
                </div>
              ))}
              {sending && (
                <div className="msg companion typing">
                  <span style={{ color: persona.accentColor }}>{persona.name} is thinking…</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
          )}

          {/* Bottom Composer */}
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              void submitTurn(input);
            }}
          >
            <button
              type="button"
              className="icon-btn plus"
              aria-label="Camera, upload, or draw"
              onClick={() => setCaptureOpen(true)}
            >
              +
            </button>
            <input
              type="text"
              className="composer-text grow"
              placeholder={`Ask ${persona.name}, write a story, or solve math…`}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            {speaking ? (
              <button
                type="button"
                className="btn ghost small"
                onClick={stopSpeaking}
              >
                Stop
              </button>
            ) : (
              <button
                type="submit"
                className="btn primary small"
                disabled={!input.trim() || sending}
              >
                Send
              </button>
            )}
          </form>
        </section>
      </main>

      {captureOpen && (
        <CaptureSheet
          onClose={() => setCaptureOpen(false)}
          onSendMedia={(payload) => void submitTurn(payload.note, payload)}
        />
      )}

      {personaOpen && (
        <PersonaPickerSheet
          activePersonaId={personaId}
          customPersona={customPersona}
          voiceEnabled={voiceEnabled}
          onClose={() => setPersonaOpen(false)}
          onSelect={(p, v) => void handleSelectPersona(p, v)}
        />
      )}
    </div>
  );
}
