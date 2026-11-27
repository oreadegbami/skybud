import type { LivingScene, MoodTheme, MotionStyle, ParticleKind } from './schema';

/**
 * Compiles any expressive doodle note or short story prompt into a deterministic
 * 3-beat `LivingScene` (`intent: 'story_scene'`) for zero-latency offline playback.
 */
export function buildStoryVignette(prompt: string, titleOverride?: string): LivingScene {
  const p = prompt.trim();
  const lower = p.toLowerCase();

  const isWarmLove = /\b(love|friend|friendship|heart|hold|hand|together|hug|couple|smile)\b/.test(lower);
  const isRainy = /\b(rain|storm|sad|rough|tired|cry|alone|city)\b/.test(lower);
  const isVehicle = /\b(car|truck|drive|road|race|journey|cruise)\b/.test(lower);

  const theme: MoodTheme = isWarmLove
    ? 'warm_bloom'
    : isRainy
      ? 'soft_rain'
      : /\b(night|star|space|moon|dream)\b/.test(lower)
        ? 'starlight'
        : 'twilight';

  const particles: ParticleKind = isWarmLove
    ? 'hearts'
    : isRainy
      ? 'rain'
      : isVehicle
        ? 'sparks'
        : 'fireflies';

  const primaryMotion: MotionStyle = isVehicle ? 'glide' : isWarmLove ? 'sway' : 'breathe';
  const title = (titleOverride || p.slice(0, 48) || 'Notebook Vignette').trim();

  return {
    version: 1,
    intent: 'story_scene',
    visualAction: 'replace',
    title,
    objects: [
      { id: 'hero_sketch', label: 'Your Drawing', bbox: [0.16, 0.16, 0.68, 0.68], role: isWarmLove ? 'character' : 'subject' },
    ],
    steps: [
      // Beat 1: Establish mood & bring the lifted ink to life
      { op: 'setMood', theme, particles },
      { op: 'camera', zoom: 1.06, panX: 0, panY: -0.02, durationMs: 1400 },
      {
        op: 'animateObject',
        targetId: 'hero_sketch',
        motion: primaryMotion,
        intensity: 1,
        dx: isVehicle ? 0.18 : 0,
        durationMs: 2000,
      },
      {
        op: 'speak',
        text: isWarmLove
          ? 'Two lines on a page, leaning in — the quiet kind of loyalty that does not need noise.'
          : p
            ? `Scene opens: ${p.slice(0, 120)}.`
            : 'Your drawing steps off the lined paper and catches the light.',
        caption: 'Beat 1 · Opening',
        highlightTargetId: 'hero_sketch',
      },
      // Beat 2: Emotional/visual turn
      { op: 'camera', zoom: 1.16, panX: 0.04, panY: -0.03, durationMs: 1500 },
      {
        op: 'animateObject',
        targetId: 'hero_sketch',
        motion: isVehicle ? 'bounce' : 'pulse',
        intensity: 1.15,
        durationMs: 1800,
      },
      {
        op: 'speak',
        text: isWarmLove
          ? 'Even when the room gets heavy, holding on keeps both sides steady.'
          : 'Momentum builds across the page as the moment shifts.',
        caption: 'Beat 2 · The Moment',
      },
      // Beat 3: Resolution
      { op: 'setMood', theme: isRainy ? 'warm_bloom' : theme, particles: isRainy ? 'fireflies' : particles },
      { op: 'camera', zoom: 1.0, panX: 0, panY: 0, durationMs: 1400 },
      {
        op: 'speak',
        text: isWarmLove
          ? 'Small sketch, real warmth. Tell me where their story goes next.'
          : 'The frame settles cleanly. Tap to replay or steer the next scene.',
        caption: 'Beat 3 · Closing',
      },
    ],
    simulation: 'none',
    memorySummary: `Played a 3-beat animated vignette: "${title}".`,
  };
}
