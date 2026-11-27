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
  const [tab, setTab] = useState<'home' | 'chat' | 'projects'>('home');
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
    setTab('chat');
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
    setTab('chat');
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
    setTab('chat');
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
        personaName: persona.name,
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
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const ago = (t: number) => {
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m}m ago`;
    const h = Math.round(m / 60);
    return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
  };
  const quick = [
    { icon: '∑', label: 'Solve math', sub: 'Step-by-step board', prompt: 'solve 2x + 4 = 8' },
    { icon: '✦', label: 'Animate a story', sub: 'Scenes that move', prompt: 'animate a short story about a traveler crossing a rainy city toward a glowing spark' },
    { icon: '⚡', label: 'Circuit lab', sub: 'Live RLC sim', prompt: 'show an RLC circuit with 12V and 3 ohm resistor' },
  ];

  const personaChip = (
    <button type="button" className="persona-pill" onClick={() => setPersonaOpen(true)} title="Switch companion & voice">
      <span className="avatar sm" style={{ background: persona.accentColor }}>{persona.name.slice(0, 1)}</span>
      <span className="pill-name">{persona.name}</span>
      <span className="chev">▾</span>
    </button>
  );

  return (
    <div className="shell">
      {tab === 'home' && (
        <main className="page">
          <header className="page-hd">
            <div>
              <div className="eyebrow">SkyMate</div>
              <h1 className="page-title">{greet}</h1>
            </div>
            {personaChip}
          </header>

          <section className="hero-card" onClick={() => setTab('chat')}>
            <span className="avatar lg" style={{ background: persona.accentColor }}>{persona.name.slice(0, 1)}</span>
            <div className="grow">
              <div className="hero-name">{persona.name}</div>
              <p className="hero-line">{persona.greeting}</p>
            </div>
          </section>

          <button type="button" className="ask-bar" onClick={() => setTab('chat')}>
            <span className="muted">Ask {persona.name} anything…</span>
            <span className="ask-plus" onClick={(e) => { e.stopPropagation(); setCaptureOpen(true); }}>＋</span>
          </button>

          <div className="section-label">Start something</div>
          <div className="panel-grid">
            {quick.map((q) => (
              <button key={q.label} type="button" className="panel-tile" onClick={() => void submitTurn(q.prompt)}>
                <span className="tile-icon">{q.icon}</span>
                <strong>{q.label}</strong>
                <span className="muted xsmall">{q.sub}</span>
              </button>
            ))}
            <button type="button" className="panel-tile" onClick={() => setCaptureOpen(true)}>
              <span className="tile-icon">✎</span>
              <strong>Snap or draw</strong>
              <span className="muted xsmall">Bring a page to life</span>
            </button>
          </div>

          <div className="row between section-label">
            <span>Recent</span>
            <button type="button" className="link-btn" onClick={() => setTab('projects')}>See all</button>
          </div>
          <div className="list-card">
            {notebooks.slice(0, 3).map((nb) => (
              <button key={nb.id} type="button" className="list-row" onClick={() => void selectNotebook(nb)}>
                <span className="row-icon">▤</span>
                <span className="grow row-title">{nb.title}</span>
                <span className="muted xsmall">{ago(nb.updatedAt)}</span>
              </button>
            ))}
          </div>

          <div className="status-row">
            <span className={`status-dot ${online ? 'on' : ''}`} />
            <span className="muted xsmall">{online ? 'Online AI' : aiAvailable ? 'Offline mode' : 'Offline mode · AI unavailable'}</span>
            {aiAvailable && (
              <button type="button" className="link-btn xsmall" onClick={() => setOnline((v) => !v)}>
                {online ? 'Go offline' : 'Go online'}
              </button>
            )}
          </div>
        </main>
      )}

      {tab === 'projects' && (
        <main className="page">
          <header className="page-hd">
            <div>
              <div className="eyebrow">Your notebooks</div>
              <h1 className="page-title">Projects</h1>
            </div>
            <button type="button" className="btn primary small" onClick={() => void createNewNotebook()}>＋ New</button>
          </header>
          <div className="list-card">
            {notebooks.map((nb) => (
              <div key={nb.id} className={`list-row ${nb.id === currentNb.id ? 'current' : ''}`} onClick={() => void selectNotebook(nb)}>
                <span className="row-icon">▤</span>
                <span className="grow">
                  <span className="row-title">{nb.title}</span>
                  <span className="muted xsmall block">{nb.activeVisual ? nb.activeVisual.kind.replace(/_/g, ' ') : 'conversation'} · {ago(nb.updatedAt)}</span>
                </span>
                {notebooks.length > 1 && (
                  <button type="button" className="row-del" aria-label="Delete notebook" onClick={(e) => { e.stopPropagation(); void handleRemoveNotebook(nb.id); }}>
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
        </main>
      )}

      {tab === 'chat' && (
        <>
          <header className="chat-hd">
            <span className="hd-title">{currentNb.title}</span>
            {personaChip}
          </header>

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
                  <span className="avatar lg" style={{ background: persona.accentColor }}>{persona.name.slice(0, 1)}</span>
                  <p className="empty-greeting">{persona.greeting}</p>
                  <div className="starter-chips">
                    {quick.map((q) => (
                      <button key={q.label} type="button" className="starter-chip" onClick={() => void submitTurn(q.prompt)}>
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="msg-stream">
                  {messages.map((m) => (
                    <div key={m.id} className={`msg ${m.role}`}>
                      {m.role === 'companion' && (
                        <div className="msg-meta">
                          <strong>{m.personaName || persona.name}</strong>
                          {m.feeling && <span className="feeling-tag">· {m.feeling}</span>}
                          <button
                            type="button"
                            className="replay-btn"
                            aria-label="Play reply"
                            onClick={() => {
                              primeAudioContext();
                              speakCompanion(m.text, online, m.voiceName || persona.voiceName);
                            }}
                          >
                            ▶
                          </button>
                        </div>
                      )}
                      {m.attachmentUrl && <img src={m.attachmentUrl} alt="Notebook attachment" className="msg-img" />}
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
                          Show animation
                        </button>
                      )}
                    </div>
                  ))}
                  {sending && (
                    <div className="msg companion typing">
                      <span className="dots"><i /><i /><i /></span>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>
              )}

              <form
                className="composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitTurn(input);
                }}
              >
                <button type="button" className="composer-plus" aria-label="Camera, upload, or draw" onClick={() => setCaptureOpen(true)}>
                  ＋
                </button>
                <input
                  type="text"
                  className="composer-text grow"
                  placeholder={`Message ${persona.name}`}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                />
                {speaking ? (
                  <button type="button" className="send-btn stop" aria-label="Stop voice" onClick={stopSpeaking}>■</button>
                ) : (
                  <button type="submit" className="send-btn" aria-label="Send" disabled={!input.trim() || sending}>↑</button>
                )}
              </form>
            </section>
          </main>
        </>
      )}

      <nav className="tabbar">
        {([
          ['home', '⌂', 'Home'],
          ['chat', '◯', 'Chat'],
          ['projects', '▦', 'Projects'],
        ] as const).map(([id, icon, label]) => (
          <button key={id} type="button" className={`tab ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
            <span className="tab-icon">{icon}</span>
            <span>{label}</span>
          </button>
        ))}
      </nav>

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
