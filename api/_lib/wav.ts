/**
 * Minimal RIFF/WAVE helpers for Gemini TTS output.
 * Gemini TTS returns headerless 16-bit little-endian mono PCM (audio/L16, 24 kHz) that browsers can't play directly.
 */
export function isRiff(bytes: Uint8Array): boolean {
  return bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && // "RIFF"
    bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45; // "WAVE"
}

/** Parse "audio/L16;codec=pcm;rate=24000" style mime types. Defaults: 24000 Hz, 1 channel. */
export function parsePcmMime(mime: string | undefined): { sampleRate: number; channels: number } {
  const m = (mime || '').toLowerCase();
  const rate = Number(/rate=(\d+)/.exec(m)?.[1]);
  const ch = Number(/channels=(\d+)/.exec(m)?.[1]);
  return {
    sampleRate: Number.isFinite(rate) && rate > 0 ? rate : 24000,
    channels: Number.isFinite(ch) && ch > 0 ? ch : 1,
  };
}

/** Build the canonical 44-byte PCM WAV header. */
export function wavHeader(dataLength: number, sampleRate = 24000, channels = 1, bitsPerSample = 16): Uint8Array {
  const blockAlign = (channels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const buf = new ArrayBuffer(44);
  const v = new DataView(buf);
  const str = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + dataLength, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true); // PCM fmt chunk size
  v.setUint16(20, 1, true); // audio format 1 = PCM
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, byteRate, true);
  v.setUint16(32, blockAlign, true);
  v.setUint16(34, bitsPerSample, true);
  str(36, 'data');
  v.setUint32(40, dataLength, true);
  return new Uint8Array(buf);
}

/** Return playable WAV bytes: passthrough if already RIFF, else prepend a PCM header. */
export function ensureWav(pcmOrWav: Uint8Array, mime?: string): Uint8Array {
  if (isRiff(pcmOrWav)) return pcmOrWav;
  const { sampleRate, channels } = parsePcmMime(mime);
  const out = new Uint8Array(44 + pcmOrWav.length);
  out.set(wavHeader(pcmOrWav.length, sampleRate, channels, 16), 0);
  out.set(pcmOrWav, 44);
  return out;
}
