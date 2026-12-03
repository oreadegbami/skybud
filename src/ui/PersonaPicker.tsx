import React, { useState } from 'react';
import type { PersonaProfile } from '../core/personas';

export interface PersonaPickerProps {
  personas: PersonaProfile[];
  active: PersonaProfile;
  voiceEnabled: boolean;
  onSelect: (persona: PersonaProfile) => void;
  onToggleVoice: () => void;
}

export const PersonaPicker: React.FC<PersonaPickerProps> = ({
  personas,
  active,
  voiceEnabled,
  onSelect,
  onToggleVoice,
}) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="persona-header-controls">
      <button
        type="button"
        className={`header-pill ${voiceEnabled ? 'is-active' : ''}`}
        onClick={onToggleVoice}
        title={voiceEnabled ? 'Mute voice narration' : 'Enable voice narration'}
      >
        {voiceEnabled ? 'Voice on' : 'Muted'}
      </button>

      <div className="persona-dropdown-wrap">
        <button
          type="button"
          className="header-pill"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
        >
          <span className="persona-dot" style={{ backgroundColor: active.accentColor }} />
          <span>{active.name}</span>
          <span className="chevron" aria-hidden="true">▾</span>
        </button>

        {open && (
          <div className="persona-popover" role="menu">
            {personas.map((p) => (
              <button
                key={p.id}
                type="button"
                role="menuitem"
                className={`persona-option ${p.id === active.id ? 'is-selected' : ''}`}
                onClick={() => {
                  onSelect(p);
                  setOpen(false);
                }}
              >
                <span className="persona-dot" style={{ backgroundColor: p.accentColor }} />
                <span className="persona-option-text">
                  <strong>{p.name}</strong>
                  <small>{p.roleLabel} · {p.voiceName}</small>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
