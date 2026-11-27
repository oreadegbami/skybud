import type { PersonaId, PersonaProfile } from './personas';
import type { CompanionMood, VisualStagePayload } from './visualSchema';

export interface NotebookMessage {
  id: string;
  notebookId: string;
  role: 'user' | 'companion';
  text: string;
  feeling?: string;
  mood?: CompanionMood;
  attachmentUrl?: string;
  attachmentKind?: 'doodle' | 'photo';
  visual?: VisualStagePayload | null;
  voiceName?: string;
  createdAt: number;
}

export interface NotebookThread {
  id: string;
  title: string;
  personaId: PersonaId;
  activeVisual: VisualStagePayload | null;
  activeRawPhotoUrl?: string;
  activeCutoutUrl?: string;
  createdAt: number;
  updatedAt: number;
}

export interface StoredSettings {
  key: 'active_persona';
  personaId: PersonaId;
  /** Legacy single-slot custom persona (kept for seamless v0.3 -> v0.4 migration) */
  customPersona?: PersonaProfile;
  voiceEnabled: boolean;
}
