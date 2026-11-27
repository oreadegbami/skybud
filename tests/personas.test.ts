import { describe, it, expect } from 'vitest';
import {
  ALLOWED_VOICE_NAMES,
  BUILTIN_PERSONAS,
  createCustomPersona,
  getPersonaById,
  PersonaProfileSchema,
} from '../src/core/personas';
import { buildHonestCompanionPrompt } from '../api/_lib/personaPrompt';

describe('Character Personas & Voice Mapping', () => {
  it('validates every built-in persona and assigns distinct valid Gemini TTS voices', () => {
    const voices = new Set<string>();
    for (const p of BUILTIN_PERSONAS) {
      expect(PersonaProfileSchema.safeParse(p).success).toBe(true);
      expect(ALLOWED_VOICE_NAMES.has(p.voiceName)).toBe(true);
      voices.add(p.voiceName);
    }
    // Every built-in character (Sky, Gojo, Charlotte, Thor, Thanos, Wick, Haaland) has its own voice!
    expect(voices.size).toBe(BUILTIN_PERSONAS.length);
  });

  it('builds custom personas safely and injects radical honesty + unknown-term rules into prompt', () => {
    const custom = createCustomPersona('Kakashi', 'chill, sarcastic mentor', 'Alnilam');
    expect(PersonaProfileSchema.safeParse(custom).success).toBe(true);
    expect(getPersonaById('custom', custom).name).toBe('Kakashi');
    const prompt = buildHonestCompanionPrompt(custom);
    expect(prompt).toContain('Kakashi');
    expect(prompt).toContain('ADMIT WHEN YOU DON\'T UNDERSTAND A TERM');
    expect(prompt).toContain('BE HONEST OVER AGREEABLE');
  });
});
