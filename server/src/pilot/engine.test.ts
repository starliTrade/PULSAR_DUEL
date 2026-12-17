import { describe, expect, it } from 'vitest';
import { addPlayer, createMatch, snapshot, submitAnswer, type Match, type Snapshot } from './engine.js';
import { buildMatchItems } from './rules.js';

/**
 * Engine tests use an injected clock — no timers, no flakiness.
 * Between sprints the match parks in 'sprint_result' (~2.2s); the helper
 * walks the clock forward until the next item is live.
 */

const T0 = 1_000_000;

function soloCorrectMatch() {
  const m = createMatch('A', 'solo', false, T0, 'logic');
  addPlayer(m, 'p1', false, T0);
  return m;
}

/** Snapshot, stepping the clock until an item is actually playable. */
function nextItem(m: Match, player: string, from: number): { snap: Snapshot; now: number } {
  let now = from;
  for (let g = 0; g < 60; g++) {
    const s = snapshot(m, player, now);
    if ('error' in s) throw new Error(s.error);
    if (s.itemId !== null) return { snap: s, now };
    now += 300; // walks through sprint_result (2200ms) in ~8 steps
  }
  throw new Error('no item became available');
}

describe('pilot engine', () => {
  it('solo: answers every item correctly, survives sprint breaks, settles with score = count', () => {
    const m = soloCorrectMatch();
    let now = T0 + 50;
    const total = m.items.length; // A: 4*8 = 32
    for (let i = 0; i < total; i++) {
      const { snap, now: t } = nextItem(m, 'p1', now);
      expect(snap.itemId).toBe(i);
      const res = submitAnswer(m, 'p1', snap.itemId!, m.items[i].correct, t);
      expect(res.ok).toBe(true);
      now = t + 100;
    }
    const end = snapshot(m, 'p1', now + 3000);
    expect('error' in end).toBe(false);
    if ('error' in end) return;
    expect(end.phase).toBe('settled');
    expect(end.myScore).toBe(total);
    expect(end.result).not.toBeNull();
  });

  it('duel: does not start until the second player joins', () => {
    const m = createMatch('B', 'duel', false, T0, 'random');
    addPlayer(m, 'host', false, T0);
    expect(m.phase).toBe('waiting');
    const early = submitAnswer(m, 'host', 0, true, T0 + 100);
    expect(early.ok).toBe(false);
    expect(early.error).toBe('not_started');
    addPlayer(m, 'guest', false, T0 + 500);
    expect(m.phase).toBe('playing');
    expect(m.startedAt).toBe(T0 + 500);
  });

  it('duel: identical items for both players (same id + payload)', () => {
    const m = createMatch('A', 'duel', false, T0, 'sequence');
    addPlayer(m, 'x', false, T0);
    addPlayer(m, 'y', false, T0);
    const a = snapshot(m, 'x', T0 + 100);
    const b = snapshot(m, 'y', T0 + 100);
    expect('error' in a || 'error' in b).toBe(false);
    if ('error' in a || 'error' in b) return;
    expect(a.itemId).toBe(b.itemId);
    expect(JSON.stringify(a.payload)).toBe(JSON.stringify(b.payload));
    expect(a.ruleText).toBe(b.ruleText);
    expect(a.family).toBe('sequence');
  });

  it('duel: one right + one wrong moves diff by 2 but does NOT end early (P6)', () => {
    const m = createMatch('A', 'duel', false, T0, 'logic');
    addPlayer(m, 'right', false, T0);
    addPlayer(m, 'wrong', false, T0);
    const now = T0 + 50;
    submitAnswer(m, 'right', 0, m.items[0].correct, now);
    submitAnswer(m, 'wrong', 0, !m.items[0].correct, now);
    expect(m.phase).toBe('playing'); // no early stop even though |diff| = 2 >= m
    expect(m.players.get('right')!.score - m.players.get('wrong')!.score).toBe(2);
  });

  it('sprint flow: result screen between sprints with deltas, then resumes', () => {
    const m = createMatch('A', 'duel', false, T0, 'math');
    addPlayer(m, 'a', false, T0);
    addPlayer(m, 'b', false, T0);
    let now = T0 + 50;
    // play sprint 1 (items 0..7): a always right, b always wrong
    for (let i = 0; i < 8; i++) {
      const { snap, now: t } = nextItem(m, 'a', now);
      expect(snap.itemId).toBe(i);
      submitAnswer(m, 'a', i, m.items[i].correct, t);
      submitAnswer(m, 'b', i, !m.items[i].correct, t);
      now = t + 100;
    }
    expect(m.phase).toBe('sprint_result');
    const s = snapshot(m, 'a', now);
    expect('error' in s).toBe(false);
    if ('error' in s) return;
    expect(s.sprintResult).not.toBeNull();
    expect(s.sprintResult!.sprint).toBe(1);
    expect(s.sprintResult!.deltas.a).toBeGreaterThan(s.sprintResult!.deltas.b);
    expect(s.sprintResult!.winner).toBe(1);
    expect(s.itemId).toBeNull();
    // reject answers during the break
    const early = submitAnswer(m, 'a', 8, true, now);
    expect(early.error).toBe('between_sprints');
    // after ~2.3s the next sprint is live
    const after = snapshot(m, 'a', now + 2400);
    expect('error' in after).toBe(false);
    if ('error' in after) return;
    expect(after.phase).toBe('playing');
    expect(after.itemId).toBe(8);
  });

  it('duel: regulation tie goes to golden with FRESH items, perfect tie refunds', () => {
    const m = createMatch('A', 'duel', false, T0, 'logic');
    addPlayer(m, 'x', false, T0);
    addPlayer(m, 'y', false, T0);
    let now = T0 + 50;
    const total = m.items.length;
    for (let i = 0; i < total; i++) {
      const { snap, now: t } = nextItem(m, 'x', now);
      expect(snap.itemId).toBe(i);
      submitAnswer(m, 'x', i, m.items[i].correct, t);
      submitAnswer(m, 'y', i, m.items[i].correct, t);
      now = t + 100;
    }
    expect(m.phase).toBe('golden');
    for (let g = 0; g < m.goldenK; g++) {
      const itemId = 1000 + g;
      const { now: t } = nextItem(m, 'x', now);
      submitAnswer(m, 'x', itemId, m.goldenItems[g].correct, t);
      submitAnswer(m, 'y', itemId, m.goldenItems[g].correct, t);
      now = t + 100;
    }
    expect(m.phase).toBe('settled');
    expect(m.winner).toBe(0); // refund — no millisecond tiebreak, by design
  });

  it('duel: injected delay turns an on-time-looking answer into a timeout', () => {
    const m = createMatch('B', 'duel', true, T0, 'random');
    const a = addPlayer(m, 'laggy', true, T0);
    addPlayer(m, 'fine', false, T0);
    a.injectedDelayMs = 3000; // deterministic for the test
    const res = submitAnswer(m, 'laggy', 0, m.items[0].correct, T0 + 100);
    expect(res.ok).toBe(true);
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

describe('content plan (5 families)', () => {
  it('builds the right shape: sprints × items + golden, one family per match', () => {
    const plan = buildMatchItems(3, 8, 3, 'direction');
    expect(plan.family).toBe('direction');
    expect(plan.items).toHaveLength(24);
    expect(plan.goldenItems).toHaveLength(3);
    for (const it of [...plan.items, ...plan.goldenItems]) {
      expect(it.ruleText.length).toBeGreaterThan(3);
      expect(typeof it.correct).toBe('boolean');
    }
  });

  it('sprint 1 is balanced (4 correct / 4 wrong) for predicate families', () => {
    const plan = buildMatchItems(3, 8, 3, 'logic');
    const s1 = plan.items.slice(0, 8);
    expect(s1.filter((i) => i.correct)).toHaveLength(4);
  });

  it('level-3 sprint flips the rule with an announce (except sequence)', () => {
    const plan = buildMatchItems(3, 8, 3, 'math');
    const s3 = plan.items.slice(16, 24);
    const flipped = s3.filter((i) => i.ruleText.includes('نباشد'));
    expect(flipped.length).toBe(4); // items 5..8 (index 4..7)
    expect(s3[4].announce).toContain('قانون عوض شد');
    expect(s3[0].ruleText.includes('نباشد')).toBe(false);

    const seq = buildMatchItems(3, 8, 3, 'sequence');
    const seqS3 = seq.items.slice(16, 24);
    expect(seqS3.every((i) => !i.announce)).toBe(true); // no flip for sequences
  });

  it('memory family hides the rule as levels escalate', () => {
    const plan = buildMatchItems(3, 8, 3, 'memory');
    expect(plan.items.slice(0, 8).every((i) => i.ruleVisible)).toBe(true); // L1
    const s2 = plan.items.slice(8, 16);
    expect(s2.slice(0, 2).every((i) => i.ruleVisible)).toBe(true);
    expect(s2.slice(2).every((i) => !i.ruleVisible)).toBe(true);
    expect(plan.items.slice(16, 24).every((i) => !i.ruleVisible)).toBe(true); // L3 hidden
  });
});
