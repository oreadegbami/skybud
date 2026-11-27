import Dexie, { type Table } from 'dexie';
import type { CharacterRig, MemoryEntry, NotebookPage } from '../core/schema';
import type { NotebookMessage, NotebookThread, StoredSettings } from '../core/notebookTypes';
import type { PersonaId, PersonaProfile } from '../core/personas';

class SkyMateDB extends Dexie {
  companions!: Table<CharacterRig, string>;
  pages!: Table<NotebookPage, string>;
  memories!: Table<MemoryEntry, number>;
  notebooks!: Table<NotebookThread, string>;
  messages!: Table<NotebookMessage, string>;
  settings!: Table<StoredSettings, string>;
  customPersonas!: Table<PersonaProfile, string>;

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
      notebooks: 'id, updatedAt, createdAt',
      messages: 'id, notebookId, createdAt',
      settings: 'key',
    });
    this.version(3).stores({
      companions: 'id, createdAt',
      pages: 'id, intent, createdAt',
      memories: '++id, pageId, createdAt',
      notebooks: 'id, updatedAt, createdAt',
      messages: 'id, notebookId, createdAt',
      settings: 'key',
      customPersonas: 'id, createdAt',
    });
  }
}

export const db = new SkyMateDB();

// --- Legacy v0.1/v0.2 exports kept intact ---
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

// --- v0.3/v0.4 Notebook Threads, Settings & Custom Persona Roster ---
export async function listNotebooks(): Promise<NotebookThread[]> {
  return db.notebooks.orderBy('updatedAt').reverse().toArray();
}

export async function saveNotebook(nb: NotebookThread): Promise<void> {
  await db.notebooks.put(nb);
}

export async function deleteNotebook(id: string): Promise<void> {
  await db.messages.where('notebookId').equals(id).delete();
  await db.notebooks.delete(id);
}

export async function listMessages(notebookId: string): Promise<NotebookMessage[]> {
  return db.messages.where('notebookId').equals(notebookId).sortBy('createdAt');
}

export async function addMessage(msg: NotebookMessage): Promise<void> {
  await db.messages.put(msg);
}

export async function loadSettings(): Promise<StoredSettings> {
  const row = await db.settings.get('active_persona');
  return row ?? { key: 'active_persona', personaId: 'sky', voiceEnabled: true };
}

export async function saveSettings(
  personaId: PersonaId,
  voiceEnabled: boolean,
  customPersona?: PersonaProfile,
): Promise<void> {
  await db.settings.put({ key: 'active_persona', personaId, customPersona, voiceEnabled });
}

export async function listCustomPersonas(): Promise<PersonaProfile[]> {
  const list = await db.customPersonas.orderBy('createdAt').reverse().toArray();
  if (list.length > 0) return list;
  // Seamless migration from v0.3 single customPersona slot
  const legacy = (await db.settings.get('active_persona'))?.customPersona;
  if (legacy) {
    const migrated: PersonaProfile = { ...legacy, isCustom: true, createdAt: legacy.createdAt ?? Date.now() };
    await db.customPersonas.put(migrated);
    return [migrated];
  }
  return [];
}

export async function saveCustomPersona(persona: PersonaProfile): Promise<void> {
  await db.customPersonas.put({ ...persona, isCustom: true, createdAt: persona.createdAt ?? Date.now() });
}

export async function deleteCustomPersona(id: string): Promise<void> {
  await db.customPersonas.delete(id);
}
