import { describe, it, expect } from 'vitest';
import { ensureWav, isRiff, parsePcmMime, wavHeader } from '../api/_lib/wav';

const ascii = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.slice(o, o + n));

describe('Gemini TTS WAV wrapper', () => {
  it('writes the exact 44-byte RIFF/WAVE/fmt/data header for 24 kHz 16-bit mono PCM', () => {
    const h = wavHeader(48000, 24000, 1, 16);
    const v = new DataView(h.buffer);
    expect(h.length).toBe(44);
    expect(ascii(h, 0, 4)).toBe('RIFF');
    expect(v.getUint32(4, true)).toBe(36 + 48000);
    expect(ascii(h, 8, 4)).toBe('WAVE');
    expect(ascii(h, 12, 4)).toBe('fmt ');
    expect(v.getUint32(16, true)).toBe(16);
    expect(v.getUint16(20, true)).toBe(1);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(24000);
    expect(v.getUint32(28, true)).toBe(48000);
    expect(v.getUint16(32, true)).toBe(2);
    expect(v.getUint16(34, true)).toBe(16);
    expect(ascii(h, 36, 4)).toBe('data');
    expect(v.getUint32(40, true)).toBe(48000);
  });

  it('wraps headerless audio/L16 PCM and passes real WAV through untouched', () => {
    const pcm = new Uint8Array([1, 2, 3, 4, 5, 6]);
    const wav = ensureWav(pcm, 'audio/L16;codec=pcm;rate=24000');
    expect(isRiff(wav)).toBe(true);
    expect(wav.length).toBe(50);
    expect(Array.from(wav.slice(44))).toEqual([1, 2, 3, 4, 5, 6]);
    expect(ensureWav(wav)).toBe(wav);
  });

  it('reads the sample rate from the mime type and defaults to 24 kHz mono', () => {
    expect(parsePcmMime('audio/L16;rate=16000')).toEqual({ sampleRate: 16000, channels: 1 });
    expect(parsePcmMime(undefined)).toEqual({ sampleRate: 24000, channels: 1 });
  });
});
