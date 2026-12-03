import React, { useRef } from 'react';

export interface ClaudeComposerProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  onOpenSketch: () => void;
  onOpenCamera: () => void;
  disabled?: boolean;
  placeholder?: string;
  attachedPreviewUrl?: string | null;
  onClearAttachment?: () => void;
}

/**
 * Warm, quiet Claude-inspired universal composer pill.
 * Replaces rigid mode tabs / category buttons with one natural entry point.
 */
export const ClaudeComposer: React.FC<ClaudeComposerProps> = ({
  value,
  onChange,
  onSubmit,
  onOpenSketch,
  onOpenCamera,
  disabled = false,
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
            title="Draw on expandable notebook pad"
          >
            <span className="tool-icon" aria-hidden="true">✎</span>
            <span>Draw</span>
          </button>
          <button
            type="button"
            className="tool-chip"
            onClick={onOpenCamera}
            disabled={disabled}
            title="Snap or upload any real notebook photo or diagram"
          >
            <span className="tool-icon" aria-hidden="true">◎</span>
            <span>Snap / Upload</span>
          </button>
        </div>

        <button
          type="button"
          className="send-btn"
          disabled={disabled || (!value.trim() && !attachedPreviewUrl)}
          onClick={onSubmit}
          aria-label="Send prompt"
        >
          {disabled ? '…' : '↑'}
        </button>
      </div>
    </div>
  );
};
