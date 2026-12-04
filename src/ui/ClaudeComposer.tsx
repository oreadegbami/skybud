import React, { useRef } from 'react';
import { ANIMATION_TIERS, type AnimationMode } from '../anim';

export interface ClaudeComposerProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  onOpenSketch: () => void;
  onOpenCamera: () => void;
  animationMode: AnimationMode;
  onChangeMode: (mode: AnimationMode) => void;
  autoContinue: boolean;
  onToggleAutoContinue: () => void;
  disabled?: boolean;
  /** Current credit balance, shown next to the send button's cost. */
  balance?: number;
  placeholder?: string;
  attachedPreviewUrl?: string | null;
  onClearAttachment?: () => void;
}

const MODES: AnimationMode[] = ['plus', 'pro', 'ultra'];

export const ClaudeComposer: React.FC<ClaudeComposerProps> = ({
  value,
  onChange,
  onSubmit,
  onOpenSketch,
  onOpenCamera,
  animationMode,
  onChangeMode,
  autoContinue,
  onToggleAutoContinue,
  disabled = false,
  balance,
  placeholder = 'Ask anything, explain any diagram, or sketch on paper…',
  attachedPreviewUrl,
  onClearAttachment,
}) => {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && (value.trim() || attachedPreviewUrl)) {
        onSubmit();
      }
    }
  };

  return (
    <div className="claude-composer">
      {attachedPreviewUrl && (
        <div className="composer-attachment">
          <img src={attachedPreviewUrl} alt="Attached notebook sketch" className="composer-thumb" />
          <span className="composer-attach-label">Notebook sketch attached</span>
          {onClearAttachment && (
            <button
              type="button"
              className="composer-clear-btn"
              onClick={onClearAttachment}
              aria-label="Remove attachment"
            >
              ×
            </button>
          )}
        </div>
      )}

      <textarea
        ref={inputRef}
        rows={2}
        className="composer-textarea"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
      />

      <div className="composer-toolbar">
        <div className="composer-left-tools">
          <button
            type="button"
            className="tool-chip"
            onClick={onOpenSketch}
            disabled={disabled}
            title="Draw on obsidian graph pad"
          >
            <span aria-hidden="true">✎</span>
            <span>Draw</span>
          </button>
          <button
            type="button"
            className="tool-chip"
            onClick={onOpenCamera}
            disabled={disabled}
            title="Snap or upload any real notebook photo"
          >
            <span aria-hidden="true">◎</span>
            <span>Snap</span>
          </button>

          <div className="mode-pill-strip" role="group" aria-label="Animation tier">
            {MODES.map((m) => {
              const tier = ANIMATION_TIERS[m];
              const active = animationMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  className={`mode-mini-pill ${active ? 'is-selected' : ''}`}
                  onClick={() => onChangeMode(m)}
                  title={`${tier.label}: ${tier.subtitle} (${tier.creditCost} cr)`}
                >
                  <span className="mode-name">{tier.label}</span>
                  <span className="mode-cost">{tier.creditCost}cr</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className={`tool-chip ${autoContinue ? 'is-active-chip' : ''}`}
            onClick={onToggleAutoContinue}
            title="Automatically chain multi-chapter animations & voice explanations"
          >
            <span>{autoContinue ? '∞ Continuous' : '1 Part'}</span>
          </button>
        </div>

        <div className="send-cluster">
          <span
            className={`send-cost ${balance !== undefined && balance < ANIMATION_TIERS[animationMode].creditCost ? 'is-short' : ''}`}
            title={balance !== undefined ? `${balance} credits left` : undefined}
          >
            {ANIMATION_TIERS[animationMode].creditCost}cr
            {balance !== undefined && <small> / {balance}</small>}
          </span>
          <button
            type="button"
            className={`send-btn ${disabled ? 'is-busy' : ''}`}
            disabled={disabled || (!value.trim() && !attachedPreviewUrl)}
            onClick={onSubmit}
            aria-label="Send prompt"
          >
            {disabled ? <span className="send-spinner" aria-hidden="true" /> : '↑'}
          </button>
        </div>
      </div>
    </div>
  );
};
