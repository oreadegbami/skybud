import React, { useEffect, useMemo, useState } from 'react';
import {
  addCredits,
  chargeAnimationMode,
  loadPersistedWallet,
  persistWallet,
  getTierOptionsForWallet,
  type CreditWallet,
} from './creditMeter';
import {
  buildShowcaseSpec,
  SHOWCASE_TOPICS,
  type ShowcaseTopicId,
} from './showcaseSpecs';
import type { AnimationMode } from './types';
import { UnifiedAnimationStage } from './UnifiedAnimationStage';

export interface AnimationLabProps {
  initialCredits?: number;
  initialTopic?: ShowcaseTopicId;
  initialMode?: AnimationMode;
}

const PERSONA_OPTIONS = [
  { id: 'sky', label: 'Sky' },
  { id: 'gojo', label: 'Gojo' },
  { id: 'charlotte', label: 'Charlotte' },
  { id: 'thor', label: 'Thor' },
] as const;

/**
 * Milestone 8 Standalone Mode Switcher & Credit Metering Lab:
 * Mount anywhere in SkyBud (or on a `/anim-lab` route) to preview the exact same
 * topic rendered across Plus (1 cr), Pro (3 cr), and Ultra (7 cr) tiers with live
 * credit metering, persona puppet switching, and voice preview.
 */
export const AnimationLab: React.FC<AnimationLabProps> = ({
  initialCredits = 30,
  initialTopic = 'calculus',
  initialMode = 'ultra',
}) => {
  const [topic, setTopic] = useState<ShowcaseTopicId>(initialTopic);
  const [mode, setMode] = useState<AnimationMode>(initialMode);
  const [personaId, setPersonaId] = useState<string>('sky');
  const [voiceOn, setVoiceOn] = useState<boolean>(false);
  const [wallet, setWallet] = useState<CreditWallet>(() => loadPersistedWallet(Math.max(initialCredits, 40)));
  useEffect(() => persistWallet(wallet), [wallet]);
  const [notice, setNotice] = useState<string | null>(null);

  const spec = useMemo(() => buildShowcaseSpec(topic, mode), [topic, mode]);
  const tierOptions = useMemo(() => getTierOptionsForWallet(wallet), [wallet]);

  const handleSelectMode = (nextMode: AnimationMode) => {
    if (nextMode === mode) return;
    const topicLabel = SHOWCASE_TOPICS.find((t) => t.id === topic)?.label ?? topic;
    const res = chargeAnimationMode(wallet, nextMode, `${topicLabel} (${nextMode})`);
    if (!res.ok) {
      setNotice(res.reason ?? 'Insufficient credits.');
      return;
    }
    setWallet(res.wallet);
    setMode(nextMode);
    setNotice(null);
  };

  return (
    <section
      className="anim-lab-root"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        background: '#141311',
        color: '#f3f1ea',
        border: '1px solid rgba(243, 241, 234, 0.12)',
        borderRadius: 18,
        padding: 14,
      }}
    >
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div>
          <strong style={{ fontSize: 15 }}>SkyBud Animation Engine Lab</strong>
          <div style={{ fontSize: 12, color: '#a8a49a' }}>
            Compare Plus (Whiteboard), Pro (Puppet Cutaway), and Ultra (IK Physics + Live Sim)
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: 12,
              padding: '4px 10px',
              borderRadius: 999,
              border: '1px solid rgba(217, 119, 87, 0.45)',
              background: 'rgba(217, 119, 87, 0.12)',
              color: '#f3f1ea',
            }}
          >
            Credits: <strong>{wallet.balance}</strong>
          </span>
          <button
            type="button"
            className="ghost-btn"
            onClick={() => {
              setWallet((w) => addCredits(w, 20));
              setNotice(null);
            }}
          >
            +20 cr
          </button>
          <button
            type="button"
            className={`ghost-btn ${voiceOn ? 'is-active' : ''}`}
            onClick={() => setVoiceOn((v) => !v)}
          >
            {voiceOn ? 'Voice Preview On' : 'Voice Muted'}
          </button>
        </div>
      </header>

      {/* Topic Selector */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {SHOWCASE_TOPICS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`ghost-btn ${topic === t.id ? 'is-active' : ''}`}
            onClick={() => {
              setTopic(t.id);
              setNotice(null);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Plus / Pro / Ultra Tier Switcher with Credit Badges */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: 8,
        }}
      >
        {tierOptions.map(({ tier, affordable }) => {
          const selected = mode === tier.mode;
          return (
            <button
              key={tier.mode}
              type="button"
              disabled={!selected && !affordable}
              onClick={() => handleSelectMode(tier.mode)}
              style={{
                textAlign: 'left',
                padding: '9px 12px',
                borderRadius: 12,
                border: selected
                  ? '1px solid #d97757'
                  : '1px solid rgba(243, 241, 234, 0.14)',
                background: selected ? 'rgba(217, 119, 87, 0.16)' : '#1c1b18',
                color: '#f3f1ea',
                cursor: !selected && !affordable ? 'not-allowed' : 'pointer',
                opacity: !selected && !affordable ? 0.45 : 1,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13 }}>{tier.label}</strong>
                <span style={{ fontSize: 11, color: '#d97757', fontWeight: 600 }}>
                  {tier.creditCost} cr
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: '#a8a49a', marginTop: 2 }}>{tier.subtitle}</div>
            </button>
          );
        })}
      </div>

      {/* Pro Persona Puppet Selector */}
      {mode === 'pro' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11.5, color: '#a8a49a' }}>Narrator Puppet:</span>
          {PERSONA_OPTIONS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`ghost-btn ${personaId === p.id ? 'is-active' : ''}`}
              onClick={() => setPersonaId(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      {notice && (
        <div
          role="alert"
          style={{
            fontSize: 12,
            color: '#fca5a5',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            borderRadius: 10,
            padding: '7px 11px',
          }}
        >
          {notice}
        </div>
      )}

      <UnifiedAnimationStage
        spec={spec}
        personaId={personaId}
        voicePreviewEnabled={voiceOn}
      />
    </section>
  );
};
