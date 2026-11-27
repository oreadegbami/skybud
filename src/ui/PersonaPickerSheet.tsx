import { useState } from 'react';
import {
  BUILTIN_PERSONAS,
  createCustomPersona,
  GEMINI_VOICES,
  type GeminiVoiceName,
  type PersonaId,
  type PersonaProfile,
} from '../core/personas';

interface Props {
  activePersonaId: PersonaId;
  customPersona?: PersonaProfile;
  voiceEnabled: boolean;
  onClose: () => void;
  onSelect: (persona: PersonaProfile, voiceEnabled: boolean) => void;
}

/**
 * Open-ended Persona & Voice Picker:
 * - Type ANY character name or role at the top (infinite open cast, not just preset sidekicks)
 * - Quick chips for instant testing (Sky, Gojo, Queen Charlotte, Thor, Thanos, John Wick, Haaland)
 * - Toggle companion voice on/off cleanly
 */
export function PersonaPickerSheet({
  activePersonaId,
  customPersona,
  voiceEnabled: initialVoice,
  onClose,
  onSelect,
}: Props) {
  const [nameInput, setNameInput] = useState(customPersona?.name || '');
  const [vibeInput, setVibeInput] = useState(customPersona?.speakingStyle || '');
  const [voiceName, setVoiceName] = useState<GeminiVoiceName>(
    (customPersona?.voiceName as GeminiVoiceName) || 'Fenrir',
  );
  const [voiceEnabled, setVoiceEnabled] = useState(initialVoice);

  const applyCustom = () => {
    if (!nameInput.trim()) return;
    const p = createCustomPersona(nameInput, vibeInput, voiceName);
    onSelect(p, voiceEnabled);
    onClose();
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="row between mb-8">
          <h3>Companion &amp; Voice</h3>
          <button type="button" className="mini-btn" onClick={onClose}>
            Done
          </button>
        </div>

        <label className="voice-toggle-row mb-10">
          <span>
            <strong>Character Voice</strong> <small className="muted">({voiceEnabled ? 'On' : 'Muted'})</small>
          </span>
          <input
            type="checkbox"
            checked={voiceEnabled}
            onChange={(e) => setVoiceEnabled(e.target.checked)}
          />
        </label>

        {/* Open-ended character creator */}
        <div className="custom-persona-box">
          <strong className="small">Cast Anyone or Any Archetype</strong>
          <div className="stack gap-6">
            <input
              type="text"
              className="composer-text grow"
              placeholder="Name (e.g. Tony Stark, Kakashi, Ruthless Staff Eng)"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
            />
            <select
              className="voice-select"
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value as GeminiVoiceName)}
              aria-label="Gemini Voice"
            >
              {GEMINI_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div className="row gap-6 mt-6">
            <input
              type="text"
              className="composer-text grow"
              placeholder="Optional attitude / vibe (e.g. blunt, sarcastic, calm mentor)"
              value={vibeInput}
              onChange={(e) => setVibeInput(e.target.value)}
            />
            <button
              type="button"
              className="btn primary small"
              disabled={!nameInput.trim()}
              onClick={applyCustom}
            >
              Use
            </button>
          </div>
        </div>

        <div className="small muted mt-10 mb-6">Quick Cast</div>
        <div className="persona-grid">
          {customPersona && (
            <button
              type="button"
              className={`persona-card ${activePersonaId === 'custom' ? 'active' : ''}`}
              style={{ borderColor: activePersonaId === 'custom' ? customPersona.accentColor : undefined }}
              onClick={() => {
                onSelect(customPersona, voiceEnabled);
                onClose();
              }}
            >
              <div className="row between">
                <strong>{customPersona.name}</strong>
                <span className="voice-tag">{customPersona.voiceName}</span>
              </div>
              <small className="muted">{customPersona.roleLabel}</small>
            </button>
          )}

          {BUILTIN_PERSONAS.map((p) => {
            const active = activePersonaId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                className={`persona-card ${active ? 'active' : ''}`}
                style={{ borderColor: active ? p.accentColor : undefined }}
                onClick={() => {
                  onSelect(p, voiceEnabled);
                  onClose();
                }}
              >
                <div className="row between">
                  <strong>{p.name}</strong>
                  <span className="voice-tag">{p.voiceName}</span>
                </div>
                <small className="muted">{p.roleLabel}</small>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
