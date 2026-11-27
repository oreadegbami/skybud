import type { StoryBeat, VisualStagePayload } from './visualSchema';

export function buildStoryFromPrompt(prompt: string, accent = '#60a5fa'): VisualStagePayload {
  const p = prompt.trim();
  const lower = p.toLowerCase();

  const setting: StoryBeat['setting'] = /\b(forest|woods|tree|jungle)\b/.test(lower)
    ? 'forest'
    : /\b(mountain|hill|peak|cliff|summit)\b/.test(lower)
      ? 'mountains'
      : /\b(ocean|sea|wave|ship|coast|beach)\b/.test(lower)
        ? 'ocean'
        : /\b(space|star|orbit|planet|galaxy|moon)\b/.test(lower)
          ? 'space'
          : /\b(room|desk|hostel|house|late night|bed)\b/.test(lower)
            ? 'room'
            : 'city';

  const sky: StoryBeat['sky'] = /\b(dawn|sunrise|morning)\b/.test(lower)
    ? 'dawn'
    : /\b(sunset|dusk|evening|twilight)\b/.test(lower)
      ? 'twilight'
      : /\b(storm|thunder|dark|shadow)\b/.test(lower)
        ? 'storm'
        : /\b(day|sun|bright)\b/.test(lower)
          ? 'day'
          : 'night';

  const weather: StoryBeat['weather'] = /\b(rain|rainy|raining|rainstorm|storm|stormy)\b/.test(lower)
    ? 'rain'
    : /\b(fire|ember|spark|lava|lightning)\b/.test(lower)
      ? 'sparks'
      : /\b(space|star|portal|magic|glow)\b/.test(lower)
        ? 'stars'
        : 'none';

  const isVehicle = /\b(car|truck|drive|race|ship|plane)\b/.test(lower);
  const subjectRole: StoryBeat['subjectRole'] = isVehicle ? 'vehicle' : 'traveler';
  const subjectMotion: StoryBeat['subjectMotion'] = isVehicle ? 'drive' : 'walk';

  const beats: StoryBeat[] = [
    {
      sceneLabel: 'Scene 1 · Opening',
      narration: p ? `Setting the scene: ${p.slice(0, 110)}` : 'A quiet spark appears as the scene opens.',
      setting,
      sky,
      weather,
      subjectRole,
      subjectMotion,
      accent,
    },
    {
      sceneLabel: 'Scene 2 · Turning Point',
      narration: 'Something shifts ahead — motion picks up and the atmosphere tightens.',
      setting,
      sky: sky === 'night' ? 'twilight' : sky,
      weather: weather === 'none' ? 'sparks' : weather,
      subjectRole,
      subjectMotion: isVehicle ? 'drive' : 'float',
      accent: '#f59e0b',
    },
    {
      sceneLabel: 'Scene 3 · Aftermath',
      narration: 'The dust settles, leaving a clear trace behind on the stage.',
      setting,
      sky,
      weather,
      subjectRole: 'spark',
      subjectMotion: 'pulse',
      accent: '#34d399',
    },
  ];

  return {
    kind: 'story_board',
    title: p ? p.slice(0, 48) : 'Animated Story',
    mood: 'curious',
    story: {
      beats,
      caption: 'Multi-beat animated storyboard · tap stage to step beat',
    },
  };
}
