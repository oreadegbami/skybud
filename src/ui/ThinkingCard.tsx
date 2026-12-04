import React, { useEffect, useState } from 'react';

const STAGES = [
  { at: 0, label: 'Reading your question' },
  { at: 3, label: 'Writing the lesson with Live AI' },
  { at: 9, label: 'Directing the visual beats' },
  { at: 16, label: 'Typesetting the math' },
  { at: 24, label: 'Almost there, free-tier AI can be slow' },
];

/** Staged, timed progress so a 10–25 s Live AI wait never looks frozen. */
export const ThinkingCard: React.FC<{ personaName: string; modeLabel: string }> = ({
  personaName,
  modeLabel,
}) => {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => window.clearInterval(id);
  }, []);
  const stageIdx = STAGES.reduce((acc, s, i) => (elapsed >= s.at ? i : acc), 0);
  const pct = Math.min(94, Math.round((elapsed / 25) * 100));

  return (
    <div className="thinking-card" role="status" aria-live="polite">
      <div className="thinking-head">
        <span className="thinking-orb" aria-hidden="true" />
        <span className="thinking-who">{personaName}</span>
        <span className="msg-mode-tag">{modeLabel}</span>
        <span className="thinking-time">{elapsed}s</span>
      </div>
      <ol className="thinking-steps">
        {STAGES.map((s, i) => (
          <li key={s.label} className={i < stageIdx ? 'is-done' : i === stageIdx ? 'is-now' : ''}>
            {s.label}
          </li>
        ))}
      </ol>
      <div className="thinking-bar" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};

export default ThinkingCard;
