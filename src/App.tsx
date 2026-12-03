import { useEffect, useState } from 'react';
import {
  defaultStickmanRig,
  resolveNextScene,
  type CharacterRig,
  type InkCutout,
  type LivingScene,
  type NotebookPage,
  type SceneIntent,
  type VisualAction,
} from './core/schema';
import { SAMPLE_FIXTURES, type SampleFixture } from './core/sampleFixtures';
import { BUILTIN_PERSONAS, type PersonaProfile } from './core/personas';
import {
  getLatestCompanion,
  getRecentMemories,
  listNotebookPages,
  saveCompanion,
  saveNotebookPage,
} from './db/notebookStore';
import { directLivingScene, primeAudioContext, rigCharacter } from './ai/client';
import { SnapCropper } from './ui/SnapCropper';
import { LivingStage } from './stage/LivingStage';

type View = 'shelf' | 'snap_companion' | 'snap_page' | 'stage';

export function App() {
  const [view, setView] = useState<View>('shelf');
  const [online, setOnline] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);

  // Start offline; only enable Online AI when the server reports a configured key.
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
  const [busyMsg, setBusyMsg] = useState('');
  const [companion, setCompanion] = useState<CharacterRig>(() =>
    defaultStickmanRig(SAMPLE_FIXTURES[0].cutoutSvgDataUrl, 'Sky'),
  );
  const [personaId, setPersonaId] = useState<string>(BUILTIN_PERSONAS[0].id);
  const persona: PersonaProfile = BUILTIN_PERSONAS.find((p) => p.id === personaId) ?? BUILTIN_PERSONAS[0];
  const [pages, setPages] = useState<NotebookPage[]>([]);
  const [memories, setMemories] = useState<string[]>([]);
  const [active, setActive] = useState<{
    scene: LivingScene;
    rawPhotoUrl: string;
    cutoutUrl: string;
  } | null>(null);

  const refreshStore = async () => {
    const [comp, savedPages, mems] = await Promise.all([
      getLatestCompanion(),
      listNotebookPages(),
      getRecentMemories(6),
    ]);
    if (comp) setCompanion(comp);
    setPages(savedPages);
    setMemories(mems);
  };

  useEffect(() => {
    void refreshStore();
  }, []);

  const applySceneTransition = (
    incoming: LivingScene | null,
    rawPhotoUrl: string,
    cutoutUrl: string,
    actionOverride?: VisualAction,
  ) => {
    const currentScene = active?.scene ?? null;
    const resolved = resolveNextScene(currentScene, incoming, actionOverride ?? incoming?.visualAction);
    if (!resolved) {
      setActive(null);
      setView('shelf');
      return;
    }
    if (active && resolved === active.scene) {
      setView('stage');
      return;
    }
    setActive({ scene: resolved, rawPhotoUrl, cutoutUrl });
    setView('stage');
  };

  const openSample = (fx: SampleFixture) => {
    primeAudioContext();
    if (fx.intent === 'character') {
      const rig = defaultStickmanRig(fx.cutoutSvgDataUrl, 'Sky');
      setCompanion(rig);
      void saveCompanion(rig);
    }
    applySceneTransition(fx.scene, fx.paperSvgDataUrl, fx.cutoutSvgDataUrl, 'replace');
  };

  const handleConfirmSnap = async (payload: {
    rawCropDataUrl: string;
    cutout: InkCutout;
    intent: SceneIntent;
    userNote: string;
  }) => {
    setBusyMsg(view === 'snap_companion' ? 'Waking up your hand-drawn friend…' : 'Bringing your notebook page to life…');
    try {
      if (view === 'snap_companion') {
        const name = payload.userNote || 'Sky';
        const { rig } = await rigCharacter(payload.cutout, name, online);
        setCompanion(rig);
        await saveCompanion(rig);
        const wakeScene: LivingScene = {
          version: 1,
          intent: 'character',
          visualAction: 'replace',
          title: `${rig.name} Wakes Up`,
          objects: [{ id: 'self', label: rig.name, bbox: [0.2, 0.15, 0.6, 0.7], role: 'character' }],
          steps: [
            { op: 'emote', mood: 'hype', durationMs: 900 },
            { op: 'speak', text: rig.personality.greeting },
          ],
          simulation: 'none',
          memorySummary: `Created hand-drawn companion ${rig.name}.`,
        };
        applySceneTransition(wakeScene, payload.rawCropDataUrl, payload.cutout.neonDataUrl);
        return;
      }

      const { scene } = await directLivingScene({
        cutout: payload.cutout,
        hintIntent: payload.intent,
        userNote: payload.userNote,
        memories,
        companionName: companion.name,
        online,
        persona: {
          name: persona.name,
          directive: persona.directive,
          speakingStyle: persona.speakingStyle,
        },
        activeSceneTitle: active?.scene.title,
      });

      const page: NotebookPage = {
        id: `pg_${Date.now().toString(36)}`,
        title: scene.title,
        intent: scene.intent,
        rawPhotoDataUrl: payload.rawCropDataUrl,
        cutoutDataUrl: payload.cutout.neonDataUrl,
        scene,
        createdAt: Date.now(),
      };
      await saveNotebookPage(page);
      await refreshStore();
      applySceneTransition(scene, payload.rawCropDataUrl, payload.cutout.neonDataUrl);
    } finally {
      setBusyMsg('');
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setView('shelf')}>
          <span className="dot" />
          <strong>SKY</strong>MATE <small>v1.1</small>
        </button>
        <button
          className={`mode-pill ${online ? 'on' : 'off'}`}
          onClick={() => aiAvailable && setOnline((v) => !v)}
          disabled={!aiAvailable}
          title={aiAvailable ? 'Toggle Online Gemini Mode vs Local Offline Engine' : 'Online AI not configured on this deployment, running the Local Offline Engine'}
        >
          {online ? '● Online AI' : '○ Offline Mode'}
        </button>
      </header>

      {busyMsg && (
        <div className="busy-banner" role="status">
          {busyMsg}
        </div>
      )}

      <main>
        {view === 'shelf' && (
          <section className="panel">
            <div className="hero-card">
              <img className="hero-avatar" src={companion.textureDataUrl} alt={companion.name} />
              <div>
                <h1>Meet {companion.name}</h1>
                <p className="muted small">
                  Draw your friend on real paper, then snap any class note, equation, circuit, or doodle to bring your ink to life.
                </p>
              </div>
            </div>

            <div className="row wrap">
              <button className="btn primary grow" onClick={() => setView('snap_page')}>
                Snap / Draw Page
              </button>
              <button className="btn grow" onClick={() => setView('snap_companion')}>
                Draw / Redraw Friend
              </button>
            </div>

            <h3>Companion Voice & Persona</h3>
            <div className="persona-strip" role="radiogroup" aria-label="Companion persona">
              {BUILTIN_PERSONAS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={persona.id === p.id}
                  className={`chip-btn persona-chip ${persona.id === p.id ? 'active' : ''}`}
                  style={persona.id === p.id ? { borderColor: p.accentColor, color: p.accentColor } : undefined}
                  onClick={() => {
                    primeAudioContext();
                    setPersonaId(p.id);
                  }}
                >
                  <span>{p.name}</span>
                  <small className="muted">{p.voiceName}</small>
                </button>
              ))}
            </div>

            <h3>Try Sample Notebook Pages (1-Tap Demo)</h3>
            <div className="sample-grid">
              {SAMPLE_FIXTURES.map((fx) => (
                <button key={fx.id} className="sample-card" onClick={() => openSample(fx)}>
                  <img src={fx.paperSvgDataUrl} alt={fx.label} />
                  <strong>{fx.label}</strong>
                  <small className="muted">{fx.subtitle}</small>
                </button>
              ))}
            </div>

            {pages.length > 0 && (
              <>
                <h3>Your Living Notebook ({pages.length})</h3>
                <div className="sample-grid">
                  {pages.map((p) => (
                    <button
                      key={p.id}
                      className="sample-card"
                      onClick={() => applySceneTransition(p.scene, p.rawPhotoDataUrl, p.cutoutDataUrl, 'replace')}
                    >
                      <img src={p.cutoutDataUrl} alt={p.title} />
                      <strong>{p.title}</strong>
                      <small className="muted">{p.intent}</small>
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        )}

        {(view === 'snap_companion' || view === 'snap_page') && (
          <SnapCropper
            mode={view === 'snap_companion' ? 'companion' : 'page'}
            onCancel={() => setView('shelf')}
            onConfirm={(p) => void handleConfirmSnap(p)}
          />
        )}

        {view === 'stage' && active && (
          <LivingStage
            scene={active.scene}
            companion={companion}
            persona={persona}
            rawPhotoUrl={active.rawPhotoUrl}
            cutoutUrl={active.cutoutUrl}
            memories={memories}
            online={online}
            onBack={() => setView('shelf')}
          />
        )}
      </main>
    </div>
  );
}
