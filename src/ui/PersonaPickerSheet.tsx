import { useState } from 'react';
import {
  BUILTIN_PERSONAS,
  createCustomPersona,
  GEMINI_VOICES,
  inferPersonaDefaults,
  type GeminiVoiceName,
  type PersonaId,
  type PersonaProfile,
} from '../core/personas';
import { primeAudioContext, speakCompanion } from '../ai/client';

interface Props {
  activePersonaId: PersonaId;
  customPersonas: PersonaProfile[];
  voiceEnabled: boolean;
  online: boolean;
  onClose: () => void;
  onSelect: (persona: PersonaProfile, voiceEnabled: boolean) => void;
  onDeleteCustom: (id: string) => void;
}

export function PersonaPickerSheet({
  activePersonaId,
  customPersonas,
  voiceEnabled: initialVoice,
  online,
  onClose,
  onSelect,
  onDeleteCustom,
}: Props) {
  const [nameInput, setNameInput] = useState('');
  const [vibeInput, setVibeInput] = useState('');
  const [manualVoice, setManualVoice] = useState<GeminiVoiceName | 'auto'>('auto');
  const [voiceEnabled, setVoiceEnabled] = useState(initialVoice);

  const inferred = inferPersonaDefaults(nameInput || 'Mate', vibeInput);
  const effectiveVoice: GeminiVoiceName = manualVoice === 'auto' ? inferred.voiceName : manualVoice;

  const previewVoice = (text: string, voice: string) => {
    primeAudioContext();
    speakCompanion(text, online, voice);
  };

  const castCustom = () => {
    if (!nameInput.trim()) return;
    const p = createCustomPersona(nameInput, vibeInput, effectiveVoice);
    onSelect(p, voiceEnabled);
    setNameInput('');
    setVibeInput('');
    setManualVoice('auto');
    onClose();
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="row between mb-10">
          <strong className="sheet-title">Cast Companion &amp; Voice</strong>
          <button type="button" className="mini-btn" onClick={onClose}>
            Done
          </button>
        </div>

        {/* Open-ended character creator right at the top */}
        <div className="custom-persona-box">
          <div className="row between mb-6">
            <strong className="small">Cast Anyone or Any Role</strong>
            <span className="xsmall muted">
              Voice: <b>{effectiveVoice}</b> {manualVoice === 'auto' ? '(auto)' : ''}
            </span>
          </div>

          <input
            type="text"
            className="composer-text full"
            placeholder="Type anyone — Tony Stark, Kakashi, Ruthless Staff Eng, Rick…"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
          />

          <input
            type="text"
            className="composer-text full mt-6"
            placeholder="Optional vibe (e.g. blunt, sarcastic, calm mentor, dramatic)"
            value={vibeInput}
            onChange={(e) => setVibeInput(e.target.value)}
          />

          <div className="row gap-6 mt-8">
            <select
              className="voice-select grow"
              value={manualVoice}
              onChange={(e) => setManualVoice(e.target.value as GeminiVoiceName | 'auto')}
              aria-label="Voice selection"
            >
              <option value="auto">Auto Voice ({inferred.voiceName})</option>
              {GEMINI_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="mini-btn preview-btn"
              onClick={() =>
                previewVoice(
                  `${nameInput.trim() || 'Hey'} here. Ready when you are.`,
                  effectiveVoice,
                )
              }
              title="Preview voice"
            >
              ▶ Test
            </button>
            <button
              type="button"
              className="btn primary small"
              disabled={!nameInput.trim()}
              onClick={castCustom}
            >
              Cast
            </button>
          </div>
        </div>

        {/* Voice on/off toggle */}
        <label className="voice-toggle-row mt-10">
          <span>
            <strong className="small">Speak Replies Aloud</strong>{' '}
            <small className="muted">({voiceEnabled ? 'On' : 'Muted'})</small>
          </span>
          <input
            type="checkbox"
            checked={voiceEnabled}
            onChange={(e) => setVoiceEnabled(e.target.checked)}
          />
        </label>

        {/* Saved Custom Roster */}
        {customPersonas.length > 0 && (
          <>
            <div className="section-kicker mt-10 mb-6">Your Saved Cast ({customPersonas.length})</div>
            <div className="persona-grid">
              {customPersonas.map((p) => {
                const active = activePersonaId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`persona-card ${active ? 'active' : ''}`}
                    style={active ? { borderColor: p.accentColor } : undefined}
                    onClick={() => {
                      onSelect(p, voiceEnabled);
                      onClose();
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelect(p, voiceEnabled);
                        onClose();
                      }
                    }}
                  >
                    <div className="row between gap-6">
                      <span className="row gap-6 min-w-0">
                        <span className="p-dot" style={{ background: p.accentColor }} />
                        <strong className="truncate">{p.name}</strong>
                      </span>
                      <span className="row gap-4">
                        <button
                          type="button"
                          className="card-mini-act"
                          title={`Preview ${p.voiceName}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            previewVoice(p.greeting, p.voiceName);
                          }}
                        >
                          ▶
                        </button>
                        <button
                          type="button"
                          className="card-mini-act del"
                          title={`Remove ${p.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCustom(p.id);
                          }}
                        >
                          ×
                        </button>
                      </span>
                    </div>
                    <small className="muted truncate">
                      {p.roleLabel} · {p.voiceName}
                    </small>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Starter Presets */}
        <div className="section-kicker mt-10 mb-6">Starter Presets</div>
        <div className="persona-grid">
          {BUILTIN_PERSONAS.map((p) => {
            const active = activePersonaId === p.id;
            return (
              <div
                key={p.id}
                className={`persona-card ${active ? 'active' : ''}`}
                style={active ? { borderColor: p.accentColor } : undefined}
                onClick={() => {
                  onSelect(p, voiceEnabled);
                  onClose();
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(p, voiceEnabled);
                    onClose();
                  }
                }}
              >
                <div className="row between gap-6">
                  <span className="row gap-6 min-w-0">
                    <span className="p-dot" style={{ background: p.accentColor }} />
                    <strong className="truncate">{p.name}</strong>
                  </span>
                  <button
                    type="button"
                    className="card-mini-act"
                    title={`Preview ${p.voiceName}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      previewVoice(p.greeting, p.voiceName);
                    }}
                  >
                    ▶
                  </button>
                </div>
                <small className="muted truncate">
                  {p.roleLabel} · {p.voiceName}
                </small>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
