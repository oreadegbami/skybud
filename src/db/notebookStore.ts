import Dexie, { type Table } from 'dexie';
import type { CharacterRig, MemoryEntry, NotebookPage } from '../core/schema';
import type { PersonaId, PersonaProfile } from '../core/personas';

export interface StoredSettings {
  key: 'active_persona';
  personaId: PersonaId;
  voiceEnabled: boolean;
}

class SkyMateDB extends Dexie {
  companions!: Table<CharacterRig, string>;
  pages!: Table<NotebookPage, string>;
  memories!: Table<MemoryEntry, number>;
  customPersonas!: Table<PersonaProfile, string>;
  settings!: Table<StoredSettings, string>;

  constructor() {
    super('SkyMateNotebookDB');
    this.version(1).stores({
      companions: 'id, createdAt',
      pages: 'id, intent, createdAt',
      memories: '++id, pageId, createdAt',
    });
    this.version(2).stores({
      companions: 'id, createdAt',
      pages: 'id, intent, createdAt',
      memories: '++id, pageId, createdAt',
      customPersonas: 'id, createdAt',
      settings: 'key',
    });
  }
}

export const db = new SkyMateDB();

export async function saveCompanion(rig: CharacterRig): Promise<void> {
  await db.companions.put(rig);
}

export async function getLatestCompanion(): Promise<CharacterRig | undefined> {
  return db.companions.orderBy('createdAt').last();
}

export async function saveNotebookPage(page: NotebookPage): Promise<void> {
  await db.pages.put(page);
  await db.memories.add({
    pageId: page.id,
    summary: page.scene.memorySummary,
    mood: page.intent,
    createdAt: Date.now(),
  });
}

export async function listNotebookPages(): Promise<NotebookPage[]> {
  return db.pages.orderBy('createdAt').reverse().toArray();
}

export async function deleteNotebookPage(id: string): Promise<void> {
  await db.pages.delete(id);
}

export async function getRecentMemories(limit = 6): Promise<string[]> {
  const rows = await db.memories.orderBy('createdAt').reverse().limit(limit).toArray();
  return rows.map((r) => r.summary);
}

export async function addMemory(pageId: string, summary: string, mood = 'general'): Promise<void> {
  if (!summary.trim()) return;
  await db.memories.add({ pageId, summary: summary.trim().slice(0, 240), mood, createdAt: Date.now() });
}

export async function listCustomPersonas(): Promise<PersonaProfile[]> {
  return db.customPersonas.orderBy('createdAt').reverse().toArray();
}

export async function saveCustomPersona(persona: PersonaProfile): Promise<void> {
  await db.customPersonas.put({ ...persona, isCustom: true, createdAt: persona.createdAt ?? Date.now() });
}

export async function deleteCustomPersona(id: string): Promise<void> {
  await db.customPersonas.delete(id);
}

export async function loadSettings(): Promise<StoredSettings> {
  const row = await db.settings.get('active_persona');
  return row ?? { key: 'active_persona', personaId: 'sky', voiceEnabled: true };
}

export async function saveSettings(personaId: PersonaId, voiceEnabled: boolean): Promise<void> {
  await db.settings.put({ key: 'active_persona', personaId, voiceEnabled });
}
