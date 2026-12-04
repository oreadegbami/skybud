import { describe, expect, it } from 'vitest';
import { CREDIT_STORAGE_KEY, loadPersistedWallet, persistWallet } from '../src/anim/creditMeter';

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  } as unknown as Storage;
}

describe('shared demo wallet (/ and ?lab)', () => {
  it('falls back to the starting balance when nothing is stored', () => {
    (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
    expect(loadPersistedWallet(40).balance).toBe(40);
  });

  it('round-trips the balance through localStorage', () => {
    (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
    persistWallet({ balance: 26, totalSpent: 14, history: [] });
    expect(loadPersistedWallet(40).balance).toBe(26);
  });

  it('ignores corrupt storage', () => {
    const s = memoryStorage();
    s.setItem(CREDIT_STORAGE_KEY, '{not json');
    (globalThis as { localStorage?: Storage }).localStorage = s;
    expect(loadPersistedWallet(40).balance).toBe(40);
  });
});
