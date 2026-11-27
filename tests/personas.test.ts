import { describe, it, expect } from 'vitest';
import {
  ALLOWED_VOICE_NAMES,
  BUILTIN_PERSONAS,
  createCustomPersona,
  getPersonaById,
  inferPersonaDefaults,
  PersonaProfileSchema,
} from '../src/core/personas';

describe('Role 1 Persona Registry & Voice Casting', () => {
  it('validates every built-in persona and assigns distinct valid Gemini TTS voices', () => {
    const voices = new Set<string>();
    for (const p of BUILTIN_PERSONAS) {
      expect(PersonaProfileSchema.safeParse(p).success).toBe(true);
      expect(ALLOWED_VOICE_NAMES.has(p.voiceName)).toBe(true);
      voices.add(p.voiceName);
    }
    expect(voices.size).toBe(BUILTIN_PERSONAS.length);
  });

  it('auto-casts fitting voices for arbitrary custom personas and resolves from roster', () => {
    expect(inferPersonaDefaults('Queen Victoria', 'regal sharp').voiceName).toBe('Kore');
    expect(inferPersonaDefaults('Kakashi', 'quiet deadpan ninja').voiceName).toBe('Alnilam');
    const p1 = createCustomPersona('Kakashi', 'chill mentor', 'Alnilam');
    const p2 = createCustomPersona('Tony Stark', 'cocky genius');
    expect(p1.id).not.toBe(p2.id);
    expect(getPersonaById(p1.id, [p1, p2]).name).toBe('Kakashi');
    expect(getPersonaById(p2.id, [p1, p2]).name).toBe('Tony Stark');
  });
});
