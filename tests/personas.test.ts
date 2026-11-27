import { describe, it, expect } from 'vitest';
import {
  ALLOWED_VOICE_NAMES,
  BUILTIN_PERSONAS,
  createCustomPersona,
  getPersonaById,
  inferPersonaDefaults,
  PersonaProfileSchema,
} from '../src/core/personas';
import { buildHonestCompanionPrompt } from '../api/_lib/personaPrompt';

describe('Batch 5: Open-Ended Character Personas, Auto-Voice & Multi-Roster', () => {
  it('validates every built-in persona and assigns distinct valid Gemini TTS voices', () => {
    const voices = new Set<string>();
    for (const p of BUILTIN_PERSONAS) {
      expect(PersonaProfileSchema.safeParse(p).success).toBe(true);
      expect(ALLOWED_VOICE_NAMES.has(p.voiceName)).toBe(true);
      voices.add(p.voiceName);
    }
    expect(voices.size).toBe(BUILTIN_PERSONAS.length);
  });

  it('auto-casts fitting voices & accent colors for any arbitrary character or role', () => {
    expect(inferPersonaDefaults('Queen Victoria', 'regal sharp').voiceName).toBe('Kore');
    expect(inferPersonaDefaults('Linus Torvalds', 'blunt staff engineer').voiceName).toBe('Iapetus');
    expect(inferPersonaDefaults('Tony Stark', 'cocky genius').voiceName).toBe('Fenrir');
    expect(inferPersonaDefaults('Kakashi', 'quiet deadpan ninja').voiceName).toBe('Alnilam');
  });

  it('supports unlimited saved custom personas with unique IDs and resolves them from a roster', () => {
    const p1 = createCustomPersona('Kakashi', 'chill, sarcastic mentor', 'Alnilam');
    const p2 = createCustomPersona('Tony Stark', 'cocky engineering genius');
    expect(p1.id).not.toBe(p2.id);
    expect(PersonaProfileSchema.safeParse(p1).success).toBe(true);
    expect(PersonaProfileSchema.safeParse(p2).success).toBe(true);

    const roster = [p1, p2];
    expect(getPersonaById(p1.id, roster).name).toBe('Kakashi');
    expect(getPersonaById(p2.id, roster).name).toBe('Tony Stark');
    // Legacy single-object lookup still works
    expect(getPersonaById('custom', p1).name).toBe('Kakashi');

    const prompt = buildHonestCompanionPrompt(p1);
    expect(prompt).toContain('Kakashi');
    expect(prompt).toContain("ADMIT WHEN YOU DON'T UNDERSTAND A TERM");
    expect(prompt).toContain('HONEST OVER AGREEABLE');
  });
});
