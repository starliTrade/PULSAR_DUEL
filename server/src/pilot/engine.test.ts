import { describe, expect, it } from 'vitest';
import { addPlayer, createMatch, snapshot, submitAnswer } from './engine.js';

/**
 * Engine tests use an injected clock — no timers, no flakiness.
 * Golden K for A/B (G=7, cycle=2.4) = 3 items; regulation = P1*P3 items.
 */

const T0 = 1_000_000;

function soloCorrectMatch() {
  const m = createMatch('A', 'solo', false, T0);
  addPlayer(m, 'p1', false, T0);
  return m;
}

describe('pilot engine', () => {
  it('solo: answering every item correctly settles with score = item count', () => {
    const m = soloCorrectMatch();
    let now = T0 + 50;
    const total = m.items.length; // A: 4*8 = 32
    for (let i = 0; i < total; i++) {
      const snap = snapshot(m, 'p1', now);
      expect('error' in snap).toBe(false);
      if ('error' in snap) return;
      expect(snap.itemId).toBe(i);
      const res = submitAnswer(m, 'p1', snap.itemId!, m.items[i].correct, now);
      expect(res.ok).toBe(true);
      now += 100;
    }
    const end = snapshot(m, 'p1', now);
    expect('error' in end).toBe(false);
    if ('error' in end) return;
    expect(end.phase).toBe('settled');
    expect(end.myScore).toBe(total); // +1 each
    expect(end.result).not.toBeNull();
  });

  it('duel: does not start until the second player joins', () => {
    const m = createMatch('B', 'duel', false, T0);
    addPlayer(m, 'host', false, T0);
    expect(m.phase).toBe('waiting');
    const early = submitAnswer(m, 'host', 0, true, T0 + 100);
    expect(early.ok).toBe(false);
    expect(early.error).toBe('not_started');
    addPlayer(m, 'guest', false, T0 + 500);
    expect(m.phase).toBe('playing');
    expect(m.startedAt).toBe(T0 + 500);
  });

  it('duel: identical items for both players (same id + token)', () => {
    const m = createMatch('A', 'duel', false, T0);
    addPlayer(m, 'x', false, T0);
    addPlayer(m, 'y', false, T0);
    const a = snapshot(m, 'x', T0 + 100);
    const b = snapshot(m, 'y', T0 + 100);
    expect('error' in a || 'error' in b).toBe(false);
    if ('error' in a || 'error' in b) return;
    expect(a.itemId).toBe(b.itemId);
    expect(a.token).toBe(b.token);
    expect(a.ruleText).toBe(b.ruleText);
  });

  it('duel: one right + one wrong moves diff by 2 but does NOT end early (P6)', () => {
    const m = createMatch('A', 'duel', false, T0);
    addPlayer(m, 'right', false, T0);
    addPlayer(m, 'wrong', false, T0);
    let now = T0 + 50;
    // item 0: right answers correctly, wrong answers incorrectly
    submitAnswer(m, 'right', 0, m.items[0].correct, now);
    submitAnswer(m, 'wrong', 0, !m.items[0].correct, now);
    expect(m.phase).toBe('playing'); // no early stop even though |diff| = 2 >= m
    expect(m.players.get('right')!.score - m.players.get('wrong')!.score).toBe(2);
  });

  it('duel: regulation tie goes to golden with FRESH items, perfect tie refunds', () => {
    const m = createMatch('A', 'duel', false, T0);
    addPlayer(m, 'x', false, T0);
    addPlayer(m, 'y', false, T0);
    let now = T0 + 50;
    const total = m.items.length;
    for (let i = 0; i < total; i++) {
      // both answer identically → diff stays 0
      submitAnswer(m, 'x', i, m.items[i].correct, now);
      submitAnswer(m, 'y', i, m.items[i].correct, now);
      now += 100;
    }
    expect(m.phase).toBe('golden');
    // golden items are fresh (not the regulation ones)
    for (let g = 0; g < m.goldenK; g++) {
      const itemId = 1000 + g;
      submitAnswer(m, 'x', itemId, m.goldenItems[g].correct, now);
      submitAnswer(m, 'y', itemId, m.goldenItems[g].correct, now);
      now += 100;
    }
    expect(m.phase).toBe('settled');
    expect(m.winner).toBe(0); // refund — no millisecond tiebreak, by design
  });

  it('duel: injected delay turns an on-time-looking answer into a timeout', () => {
    const m = createMatch('B', 'duel', true, T0);
    const a = addPlayer(m, 'laggy', true, T0);
    addPlayer(m, 'fine', false, T0);
    a.injectedDelayMs = 3000; // deterministic for the test
    const now = T0 + 100; // real arrival is fast…
    const res = submitAnswer(m, 'laggy', 0, m.items[0].correct, now);
    expect(res.ok).toBe(true);
    // …but effective RTT = 100 + 3000 > 2100 → timeout, score unchanged
    expect(m.players.get('laggy')!.score).toBe(0);
    expect(m.players.get('laggy')!.timeouts).toBe(1);
  });

  it('rejects stale item ids', () => {
    const m = soloCorrectMatch();
    const res = submitAnswer(m, 'p1', 99, true, T0 + 100);
    expect(res.ok).toBe(false);
    expect(res.error).toBe('stale_item');
  });
});
