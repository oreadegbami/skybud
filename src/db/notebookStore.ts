import Dexie, { type Table } from 'dexie';
import type { CharacterRig, MemoryEntry, NotebookPage } from '../core/schema';

class SkyMateDB extends Dexie {
  companions!: Table<CharacterRig, string>;
  pages!: Table<NotebookPage, string>;
  memories!: Table<MemoryEntry, number>;

  constructor() {
    super('SkyMateNotebookDB');
    this.version(1).stores({
      companions: 'id, createdAt',
      pages: 'id, intent, createdAt',
      memories: '++id, pageId, createdAt',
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
