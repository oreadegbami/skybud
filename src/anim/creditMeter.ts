import { ANIMATION_TIERS, type AnimationMode, type AnimationTierSpec } from './types.js';

export interface CreditTransaction {
  id: string;
  mode: AnimationMode;
  amount: number;
  title: string;
  timestamp: number;
  status: 'charged' | 'refunded';
}

export interface CreditWallet {
  balance: number;
  totalSpent: number;
  history: CreditTransaction[];
}

export interface ChargeResult {
  ok: boolean;
  wallet: CreditWallet;
  transaction?: CreditTransaction;
  reason?: string;
}

export function createCreditWallet(initialBalance = 30): CreditWallet {
  const safeBalance = Number.isFinite(initialBalance) ? Math.max(0, Math.floor(initialBalance)) : 0;
  return {
    balance: safeBalance,
    totalSpent: 0,
    history: [],
  };
}

export function getModeCreditCost(mode: AnimationMode): number {
  return ANIMATION_TIERS[mode].creditCost;
}

export function canAffordMode(wallet: CreditWallet, mode: AnimationMode): boolean {
  return wallet.balance >= ANIMATION_TIERS[mode].creditCost;
}

/**
 * Pure immutable debit when a user launches a Plus (1cr), Pro (3cr), or Ultra (7cr)
 * animation run. Refuses without modifying balance when funds are insufficient.
 */
export function chargeAnimationMode(
  wallet: CreditWallet,
  mode: AnimationMode,
  title: string,
  nowMs = Date.now(),
): ChargeResult {
  const cost = ANIMATION_TIERS[mode].creditCost;
  if (wallet.balance < cost) {
    return {
      ok: false,
      wallet,
      reason: `Need ${cost} credits for ${ANIMATION_TIERS[mode].label} mode (balance: ${wallet.balance}).`,
    };
  }

  const tx: CreditTransaction = {
    id: `tx_${nowMs.toString(36)}_${wallet.history.length + 1}`,
    mode,
    amount: cost,
    title: title.slice(0, 80) || `${ANIMATION_TIERS[mode].label} Animation`,
    timestamp: nowMs,
    status: 'charged',
  };

  return {
    ok: true,
    transaction: tx,
    wallet: {
      balance: wallet.balance - cost,
      totalSpent: wallet.totalSpent + cost,
      history: [tx, ...wallet.history].slice(0, 40),
    },
  };
}

/**
 * Pure immutable refund (e.g. if an upstream AI call fails and falls back offline).
 */
export function refundTransaction(wallet: CreditWallet, transactionId: string): CreditWallet {
  const target = wallet.history.find((t) => t.id === transactionId);
  if (!target || target.status === 'refunded') {
    return wallet;
  }
  return {
    balance: wallet.balance + target.amount,
    totalSpent: Math.max(0, wallet.totalSpent - target.amount),
    history: wallet.history.map((t) =>
      t.id === transactionId ? { ...t, status: 'refunded' } : t,
    ),
  };
}

export function addCredits(wallet: CreditWallet, amount: number): CreditWallet {
  const add = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  return {
    ...wallet,
    balance: wallet.balance + add,
  };
}

export interface TierOptionCard {
  tier: AnimationTierSpec;
  affordable: boolean;
}

export function getTierOptionsForWallet(wallet: CreditWallet): TierOptionCard[] {
  const order: AnimationMode[] = ['plus', 'pro', 'ultra'];
  return order.map((mode) => ({
    tier: ANIMATION_TIERS[mode],
    affordable: canAffordMode(wallet, mode),
  }));
}

/** Shared localStorage key so `/` and `?lab` see the same demo balance. */
export const CREDIT_STORAGE_KEY = 'skybud.wallet.v1';

export function loadPersistedWallet(initialBalance = 40): CreditWallet {
  try {
    if (typeof localStorage === 'undefined') return createCreditWallet(initialBalance);
    const raw = localStorage.getItem(CREDIT_STORAGE_KEY);
    if (!raw) return createCreditWallet(initialBalance);
    const parsed = JSON.parse(raw) as Partial<CreditWallet>;
    if (typeof parsed.balance !== 'number' || !Number.isFinite(parsed.balance)) {
      return createCreditWallet(initialBalance);
    }
    return {
      balance: Math.max(0, Math.floor(parsed.balance)),
      totalSpent: Math.max(0, Math.floor(parsed.totalSpent ?? 0)),
      history: Array.isArray(parsed.history) ? parsed.history.slice(-30) : [],
    };
  } catch {
    return createCreditWallet(initialBalance);
  }
}

export function persistWallet(wallet: CreditWallet): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      CREDIT_STORAGE_KEY,
      JSON.stringify({ ...wallet, history: wallet.history.slice(-30) }),
    );
  } catch {
    /* storage full or blocked: keep the in-memory wallet */
  }
}
