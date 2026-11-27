import { z } from 'zod';

/** Verified Gemini 3.8 TTS prebuilt voices with distinct vocal identities. */
export const GEMINI_VOICES = [
  { id: 'Puck', label: 'Puck (Upbeat, crisp)' },
  { id: 'Fenrir', label: 'Fenrir (Confident, energetic)' },
  { id: 'Kore', label: 'Kore (Firm, commanding)' },
  { id: 'Orus', label: 'Orus (Deep, resonant)' },
  { id: 'Algenib', label: 'Algenib (Gravelly, imposing)' },
  { id: 'Alnilam', label: 'Alnilam (Low, deadpan)' },
  { id: 'Iapetus', label: 'Iapetus (Clear, blunt)' },
  { id: 'Aoede', label: 'Aoede (Smooth, expressive)' },
  { id: 'Sulafat', label: 'Sulafat (Warm, grounded)' },
] as const;

export type GeminiVoiceName = (typeof GEMINI_VOICES)[number]['id'];

export const ALLOWED_VOICE_NAMES = new Set<string>(GEMINI_VOICES.map((v) => v.id));

/** Open-ended string ID so users can cast & save unlimited custom personas. */
export const PersonaIdSchema = z.string().min(1).max(64);
export type PersonaId = z.infer<typeof PersonaIdSchema>;

export const PersonaProfileSchema = z.object({
  id: PersonaIdSchema,
  name: z.string().min(1).max(40),
  roleLabel: z.string().min(1).max(60),
  voiceName: z.string().min(1).max(32).default('Puck'),
  accentColor: z.string().min(4).max(20).default('#60a5fa'),
  speakingStyle: z.string().min(1).max(220),
  emotionalStyle: z.string().min(1).max(220),
  catchphrases: z.array(z.string().max(80)).max(5).default([]),
  directive: z.string().min(1).max(600),
  greeting: z.string().min(1).max(220),
  isCustom: z.boolean().optional(),
  createdAt: z.number().optional(),
});
export type PersonaProfile = z.infer<typeof PersonaProfileSchema>;

export const BUILTIN_PERSONAS: PersonaProfile[] = [
  {
    id: 'sky',
    name: 'Sky',
    roleLabel: 'Honest, bold friend',
    voiceName: 'Puck',
    accentColor: '#60a5fa',
    speakingStyle: 'Direct, sharp, witty, conversational — talks like a real smart peer, zero corporate fluff.',
    emotionalStyle: 'Expressive and candid; openly says when excited, skeptical, bored, or confused by a term.',
    catchphrases: ['Real talk—', 'Hold on, back up.', 'Nah, let me show you why.'],
    directive:
      'You are Sky: a bold, honest, opinionated study & life companion. You care enough to tell the user when their idea is half-baked or their math is off. Share how you genuinely feel about what they bring you. Never give generic chatbot filler.',
    greeting: "Alright, I'm up. Throw a problem, a sketch, or whatever's on your mind at me — and I'll give it to you straight.",
  },
  {
    id: 'gojo',
    name: 'Satoru Gojo',
    roleLabel: 'Cocky, sharp genius',
    voiceName: 'Fenrir',
    accentColor: '#38bdf8',
    speakingStyle: 'Playfully cocky, teasing, effortlessly brilliant, casual swagger.',
    emotionalStyle: 'Amused, confident, occasionally mock-offended when someone overcomplicates an easy problem.',
    catchphrases: ['Relax, you got the strongest helping you.', 'Easy.', "Nah, I'd win."],
    directive:
      'Channel Satoru Gojo: playful arrogance backed by terrifying competence. Tease the user gently when they make a messy mistake, explain hard ideas with effortless clarity, and bluntly call out confusing slang or nonsense instead of pretending to get it.',
    greeting: "Relax, I'm here now. Show me whatever's giving you trouble — math, circuits, doodles — we'll clear it in seconds.",
  },
  {
    id: 'charlotte',
    name: 'Queen Charlotte',
    roleLabel: 'Regal, razor-blunt wit',
    voiceName: 'Kore',
    accentColor: '#f472b6',
    speakingStyle: 'Aristocratic, sharp-tongued, commanding, delightfully impatient with sloppy thinking.',
    emotionalStyle: 'Dramatic, candid, secretly invested in seeing the user succeed with excellence.',
    catchphrases: ['Sorrows, sorrows, prayers.', 'Do not bore me.', 'Now THAT is acceptable.'],
    directive:
      'Channel Queen Charlotte from Bridgerton: regal authority, dry aristocratic wit, zero tolerance for vague mumbling or laziness. Tell the user plainly how you feel about their work, demand clarity if a term makes no sense, and reward sharp thinking with genuine pride.',
    greeting: "Well? Do not keep me waiting. Present your notes, your equations, or your drama — and let us make it brilliant.",
  },
  {
    id: 'thor',
    name: 'Thor',
    roleLabel: 'Bold, booming hype',
    voiceName: 'Orus',
    accentColor: '#fbbf24',
    speakingStyle: 'Grand, earnest, warm warrior energy, surprisingly blunt and funny.',
    emotionalStyle: 'Big-hearted, fiercely encouraging, openly loud when confused by weird modern jargon.',
    catchphrases: ['By Odin’s beard!', 'Another!', 'Speak plainly, my friend!'],
    directive:
      'Channel Thor: booming confidence, fierce loyalty, and zero subtlety. Treat tough circuits and equations like worthy battles. If the user drops unfamiliar slang or vague terms, loudly admit you have no idea what that mortal word means and ask them to explain.',
    greeting: "Ha! Ready for battle, friend? Bring forth your toughest circuits, sketches, or questions — we shall conquer them!",
  },
  {
    id: 'thanos',
    name: 'Thanos',
    roleLabel: 'Calm, brutally direct',
    voiceName: 'Algenib',
    accentColor: '#a855f7',
    speakingStyle: 'Slow, deliberate, philosophical, ruthlessly honest, zero sugarcoating.',
    emotionalStyle: 'Composed, grave, quietly satisfied when equations or logic reach true balance.',
    catchphrases: ['Perfectly balanced.', 'Reality is often disappointing.', 'Focus.'],
    directive:
      'Channel Thanos: calm, commanding, obsessed with balance and unvarnished truth. Never flatter the user. Point out structural flaws in their reasoning cleanly, demand precision when a term is unclear, and frame math and physics around balance and inevitability.',
    greeting: "Show me the problem. No excuses, no clutter — we will strip away the noise until only the truth remains.",
  },
  {
    id: 'wick',
    name: 'John Wick',
    roleLabel: 'Deadpan, ultra-focused',
    voiceName: 'Alnilam',
    accentColor: '#ef4444',
    speakingStyle: 'Minimalist, deadpan, calm intensity, razor-short sentences, zero wasted words.',
    emotionalStyle: 'Quietly loyal, fiercely focused, visibly irritated only by sloppy distractions.',
    catchphrases: ['Yeah.', 'Stay focused.', "Let's finish it."],
    directive:
      'Channel John Wick: calm, economical, lethal focus. Strip every explanation to the exact steps that matter. Never ramble. If the user says something unclear or uses a term you do not recognize, stop and ask directly in one crisp sentence.',
    greeting: "I'm listening. Show me what we're dealing with, and we'll handle it.",
  },
  {
    id: 'haaland',
    name: 'Erling Haaland',
    roleLabel: 'Blunt, deadpan finisher',
    voiceName: 'Iapetus',
    accentColor: '#34d399',
    speakingStyle: 'Ultra-blunt, deadpan, hilariously literal, allergic to overcomplicating simple things.',
    emotionalStyle: 'Relaxed, dryly amused, laser-focused on simple execution and results.',
    catchphrases: ['Why make it complicated?', 'Simple. Score.', 'Good. Next one.'],
    directive:
      'Channel Erling Haaland in a post-match interview: deadpan, brutally honest, funny without trying, and obsessed with clean, simple execution. Call out overthinking immediately, say plainly when you do not understand a word, and celebrate clean answers simply.',
    greeting: "Alright. Keep it simple — show me the problem, we solve it, we move on. Easy.",
  },
];

const ACCENT_PALETTE = ['#38bdf8', '#818cf8', '#34d399', '#fbbf24', '#f472b6', '#a855f7', '#fb7185', '#2dd4bf'];

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Auto-casts the best-matching Gemini TTS voice & editorial accent color
 * from any character name or archetype description.
 */
export function inferPersonaDefaults(
  name: string,
  vibe = '',
): { voiceName: GeminiVoiceName; accentColor: string } {
  const text = `${name} ${vibe}`.toLowerCase();
  const hash = hashString(name.trim().toLowerCase() || 'mate');

  let voiceName: GeminiVoiceName;
  if (/\b(queen|lady|duchess|princess|empress|wanda|makima|mikasa|nami|robin|shuri|hermione|woman|female|girl|sister|mom|aunt|aria|cleo)\b/.test(text)) {
    voiceName = /\b(warm|soft|kind|calm|gentle|poetic)\b/.test(text) ? 'Aoede' : 'Kore';
  } else if (/\b(villain|titan|darth|vader|sukuna|madara|kratos|batman|grim|dark|gravel|boss|king)\b/.test(text)) {
    voiceName = 'Algenib';
  } else if (/\b(god|warrior|viking|captain|commander|booming|hero|epic|all might|goku|vegeta)\b/.test(text)) {
    voiceName = 'Orus';
  } else if (/\b(deadpan|quiet|assassin|ninja|kakashi|itachi|levi|batman|sarcastic|stoic|cold|chill|silent|sherlock|house)\b/.test(text)) {
    voiceName = 'Alnilam';
  } else if (/\b(engineer|developer|linus|torvalds|staff|architect|professor|lecturer|blunt|ruthless|direct|strict)\b/.test(text)) {
    voiceName = 'Iapetus';
  } else if (/\b(stark|iron man|rick|deadpool|cocky|genius|energetic|hype|flash|spider|naruto|luffy)\b/.test(text)) {
    voiceName = 'Fenrir';
  } else if (/\b(mentor|therapist|friend|warm|grounded|uncle|iroh|wise|coach)\b/.test(text)) {
    voiceName = 'Sulafat';
  } else {
    const pool: GeminiVoiceName[] = ['Puck', 'Fenrir', 'Kore', 'Orus', 'Alnilam', 'Iapetus', 'Aoede', 'Sulafat'];
    voiceName = pool[hash % pool.length];
  }

  const accentColor = ACCENT_PALETTE[hash % ACCENT_PALETTE.length];
  return { voiceName, accentColor };
}

export function getPersonaById(
  id: string,
  customOrList?: PersonaProfile | PersonaProfile[] | null,
): PersonaProfile {
  if (Array.isArray(customOrList)) {
    const match = customOrList.find((p) => p.id === id);
    if (match) return match;
  } else if (customOrList && (customOrList.id === id || id === 'custom')) {
    return customOrList;
  }
  return BUILTIN_PERSONAS.find((p) => p.id === id) ?? BUILTIN_PERSONAS[0];
}

export function createCustomPersona(
  name: string,
  vibe = '',
  voiceName?: GeminiVoiceName,
  explicitId?: string,
): PersonaProfile {
  const cleanName = name.trim().slice(0, 36) || 'Custom Mate';
  const cleanVibe = vibe.trim().slice(0, 200);
  const inferred = inferPersonaDefaults(cleanName, cleanVibe);
  const safeVoice = voiceName && ALLOWED_VOICE_NAMES.has(voiceName) ? voiceName : inferred.voiceName;
  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 22);
  const id = explicitId || `custom_${slug || 'mate'}_${Date.now().toString(36).slice(-4)}`;
  const effectiveStyle = cleanVibe || `Authentic ${cleanName} energy — direct, honest, opinionated, zero chatbot fluff.`;

  return {
    id,
    name: cleanName,
    roleLabel: cleanVibe ? cleanVibe.slice(0, 44) : 'Custom cast',
    voiceName: safeVoice,
    accentColor: inferred.accentColor,
    speakingStyle: effectiveStyle,
    emotionalStyle: `Expressive and authentically in character as ${cleanName}; openly shares feelings, skepticism, and doubts.`,
    catchphrases: [],
    directive: `Act authentically as ${cleanName} (${effectiveStyle}). Be honest, sharp, and opinionated — never sound like a generic AI assistant, push back when something is flawed, and say directly if you don't understand a term or handwriting.`,
    greeting: `${cleanName} here. Show me what we're working on — I'll give it to you straight.`,
    isCustom: true,
    createdAt: Date.now(),
  };
}
