import { describe, expect, it } from 'vitest';
import {
  classifyModelError,
  extractJsonObject,
  parseModelJson,
  repairInvalidEscapes,
} from '../api/_lib/parseModelJson';
import { AnimationTimelineClock, isSpecExtension } from '../src/anim/timeline';
import { appendTimelineChapter, buildLocalContinuousLesson } from '../src/anim/continuousDirector';
import { renderStudyMarkdown } from '../src/ui/StudyMarkdown';

describe('parseModelJson (LaTeX-in-JSON trap)', () => {
  it('parses invalid escapes like \\int and \\sqrt instead of throwing', () => {
    const raw = '{"deepExplanation":"Area is $\\int_0^1 x\\,dx$ and $\\sqrt{2}$"}';
    expect(() => JSON.parse(raw)).toThrow();
    const out = parseModelJson<{ deepExplanation: string }>(raw);
    expect(out.deepExplanation).toContain('\\int_0^1');
    expect(out.deepExplanation).toContain('\\sqrt{2}');
  });

  it('keeps \\frac, \\beta, \\tau, \\theta, \\rho, \\nabla, \\neq as LaTeX (not control chars)', () => {
    const raw = '{"t":"$\\frac{1}{2}$ $\\beta$ $\\tau$ $\\theta$ $\\rho$ $\\nabla f$ $a \\neq b$"}';
    const out = parseModelJson<{ t: string }>(raw);
    for (const cmd of ['\\frac', '\\beta', '\\tau', '\\theta', '\\rho', '\\nabla', '\\neq']) {
      expect(out.t).toContain(cmd);
    }
    expect(out.t).not.toMatch(/[\f\b\t\r]/);
  });

  it('keeps real newlines and already-doubled backslashes intact', () => {
    const raw = '{"t":"Line one\\nThe next line has $\\\\frac{a}{b}$"}';
    const out = parseModelJson<{ t: string }>(raw);
    expect(out.t).toBe('Line one\nThe next line has $\\frac{a}{b}$');
  });

  it('strips ```json fences and surrounding prose', () => {
    const raw = 'Sure!\n```json\n{"title":"Ohm"}\n```\nHope that helps';
    expect(extractJsonObject(raw)).toBe('{"title":"Ohm"}');
    expect(parseModelJson<{ title: string }>(raw).title).toBe('Ohm');
  });

  it('does not touch backslashes outside strings or valid unicode escapes', () => {
    expect(repairInvalidEscapes('{"a":"\\u00e9"}')).toBe('{"a":"\\u00e9"}');
  });

  it('classifies 503/429 as busy, 404 as not_found, bad escape as parse', () => {
    expect(classifyModelError('{"error":{"code":503,"status":"UNAVAILABLE"}}')).toBe('busy');
    expect(classifyModelError('429 RESOURCE_EXHAUSTED quota')).toBe('busy');
    expect(classifyModelError('404 NOT_FOUND models/gemini-2.5-flash')).toBe('not_found');
    expect(classifyModelError('Bad escaped character in JSON at position 160')).toBe('parse');
    expect(classifyModelError('This operation was aborted')).toBe('timeout');
  });
});

describe('continuous chapters', () => {
  const base = buildLocalContinuousLesson('Teach me calculus visually', 'ultra').spec;
  const incoming = base.beats.slice(0, 3).map((b) => ({ ...b, id: base.beats[0].id }));

  it('gives appended beats unique ids even when the model reuses "b1"', () => {
    const merged = appendTimelineChapter(base, incoming, { chapterIndex: 2 });
    const ids = merged.beats.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(merged.beats.length).toBe(base.beats.length + 3);
    expect(isSpecExtension(base, merged)).toBe(true);
    expect(isSpecExtension(merged, base)).toBe(false);
  });

  it('updateSpec keeps the playhead instead of snapping back to 0', () => {
    const clock = new AnimationTimelineClock(base, true);
    clock.tick(base.beats[0].durationMs + 200);
    const before = clock.tick(0).frame.activeBeatIndex;
    expect(before).toBeGreaterThanOrEqual(1);
    const merged = appendTimelineChapter(base, incoming, { chapterIndex: 2 });
    clock.updateSpec(merged);
    expect(clock.tick(0).frame.activeBeatIndex).toBe(before);
  });

  it('updateSpec resumes playback into new beats after the old chapter finished', () => {
    const clock = new AnimationTimelineClock(base, true);
    clock.tick(base.totalDurationMs + 1000);
    expect(clock.isPlaying()).toBe(false);
    clock.updateSpec(appendTimelineChapter(base, incoming, { chapterIndex: 2 }));
    expect(clock.isPlaying()).toBe(true);
  });
});

describe('StudyMarkdown', () => {
  it('renders headings, bold, lists and KaTeX instead of raw ### ** $$', () => {
    const html = renderStudyMarkdown('### Ohm\'s law\n\n**Voltage** is $V = IR$.\n\n- one\n- two\n\n$$\\frac{V}{R}$$');
    expect(html).toContain('<h');
    expect(html).toContain('<strong>Voltage</strong>');
    expect(html).toContain('<ul>');
    expect(html).toContain('katex');
    expect(html).not.toContain('###');
    expect(html).not.toContain('$$');
  });

  it('renders $$…$$ inline when it sits inside a sentence', () => {
    const html = renderStudyMarkdown('Formally stated as $$V = IR$$, it dictates the flow.');
    expect(html).not.toContain('katex-display');
    expect(html).toContain('katex');
    expect(renderStudyMarkdown('$$V = IR$$')).toContain('katex-display');
  });

  it('escapes HTML from model output', () => {
    expect(renderStudyMarkdown('<script>alert(1)</script>')).not.toContain('<script>');
  });
});
