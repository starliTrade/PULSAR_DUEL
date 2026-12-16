/**
 * chain.ts invariants — the economy numbers and the honest-config checks.
 * Rule 1 of the audit protocol: no number may drift silently.
 */

import { describe, expect, it } from 'vitest';
import {
  CHAIN,
  ECONOMY,
  ESCROW,
  isEscrowConfigured,
  prizeForStake,
} from '../lib/chain';
import { escrowStatus, gasFloorWei } from '../lib/escrowFlow';

describe('economy (provisional 98/2 — re-audit pending, rule 5)', () => {
  it('splits the pool in exactly 10000 bps, no hidden third cut', () => {
    expect(ECONOMY.platformFeeBps + ECONOMY.winnerShareBps).toBe(10_000);
    expect(ECONOMY.platformFeeBps).toBe(200); // 2% treasury
  });

  it('prize = 2×stake − 2% rake', () => {
    expect(prizeForStake(10)).toBeCloseTo(19.6, 10);
    expect(prizeForStake(0.5)).toBeCloseTo(0.98, 10);
    expect(prizeForStake(0)).toBe(0);
  });
});

describe('configuration honesty', () => {
  it('real-money mode is OFF until every address is configured', () => {
    // Tests run without VITE_ESCROW_ADDRESS / TREASURY / ORACLE env vars.
    expect(isEscrowConfigured()).toBe(false);
    expect(ESCROW.source).toBe('unset');
    const status = escrowStatus();
    expect(status.configured).toBe(false);
    expect(status.message).toContain('not configured');
  });

  it('defaults to the testnet chain, never mainnet by accident', () => {
    expect(CHAIN.chainId).toBe(80002);
  });
});

describe('per-chain gas floors (audit M41)', () => {
  it('floors Polygon mainnet at 30 gwei (node minimum is real)', () => {
    expect(gasFloorWei(137)).toBe(30_000_000_000n);
  });

  it('floors Amoy testnet much lower', () => {
    expect(gasFloorWei(80002)).toBe(30_000_000n);
  });

  it('uses a conservative 1 gwei for unknown chains, not 30', () => {
    expect(gasFloorWei(424_242)).toBe(1_000_000_000n);
  });
});
