/**
 * Pilot match engine — server-authoritative, clock injected (testable).
 *
 * Candidates A/B are the phase-3 approved parameters (RD-004 §5):
 *   A: 4 sprints x 8 items, margin 2, golden 7s, budget 2100ms
 *   B: 3 sprints x 8 items, margin 2, golden 7s, budget 2100ms
 *
 * Scoring (RD-001): correct +1, wrong -1, timeout 0. Regulation decides when
 * |diff| >= margin after ALL items (no early stop, P6). Otherwise the golden
 * round runs K = round(G / cycle) items; |diff| >= 1 at the cap decides, a
 * perfect tie refunds (P8/P10).
 *
 * Delay injection (E3): each player gets injectedDelayMs; the server computes
 * effectiveRTT = (now - sentAt) + injected and treats the answer as a timeout
 * when it exceeds the budget. No client clock is ever trusted.
 */

import { makeRuleAndItems, type Item, type Rule } from './rules.js';

// Logger seam: the Node server injects the JSONL writer; the browser build
// (GitHub Pages demo mode) injects nothing and stays silent. Engine logic
// never touches node:* so it can run in either environment.
type LogEntry = Record<string, unknown>;
let engineLog: (_e: LogEntry) => void = () => {};
export function setEngineLogger(fn: (_e: LogEntry) => void): void {
  engineLog = fn;
}

export type Candidate = 'A' | 'B';
export type Mode = 'solo' | 'duel';

export const PARAMS: Record<Candidate, { P1: number; P3: number; m: number; G: number; B: number }> = {
  A: { P1: 4, P3: 8, m: 2, G: 7, B: 2100 },
  B: { P1: 3, P3: 8, m: 2, G: 7, B: 2100 },
};

const CYCLE_SEC = (B: number) => B / 1000 + 0.3;

export type PlayerState = {
  name: string;
  score: number;
  timeouts: number;
  answered: Set<number>;
  injectedDelayMs: number;
};

export type Match = {
  id: string;
  candidate: Candidate;
  mode: Mode;
  rule: Rule;
  items: Item[];
  goldenItems: Item[];
  phase: 'waiting' | 'playing' | 'golden' | 'settled';
  itemIdx: number; // index into items (regulation) or goldenIdx (golden)
  sentAt: number; // server ms when current item window opened
  startedAt: number;
  settledAt: number | null;
  players: Map<string, PlayerState>;
  order: string[]; // stable player order for scoring views
  winner: 1 | -1 | 0 | null; // 1/-.1 = player index sign; 0 = refund
  goldenIdx: number;
  goldenK: number;
  lastResults: Map<string, { itemId: number; outcome: 'correct' | 'wrong' | 'timeout' }>;
};

const DELAY_POOL = [0, 0, 0, 0, 0, 0, 0, 0, 100, 200, 300]; // ~20% injected (E3 stage 2)

export function makeId(): string {
  return 'm' + Math.random().toString(36).slice(2, 10);
}

export function createMatch(candidate: Candidate, mode: Mode, inject: boolean, now: number): Match {
  const p = PARAMS[candidate];
  const total = p.P1 * p.P3;
  const { rule, items } = makeRuleAndItems(total);
  const goldenK = Math.max(1, Math.round(p.G / CYCLE_SEC(p.B)));
  const { items: goldenItems } = makeRuleAndItems(goldenK, rule);
  const m: Match = {
    id: makeId(),
    candidate,
    mode,
    rule,
    items,
    goldenItems,
    phase: mode === 'solo' ? 'playing' : 'waiting',
    itemIdx: 0,
    sentAt: now,
    startedAt: now,
    settledAt: null,
    players: new Map(),
    order: [],
    winner: null,
    goldenIdx: 0,
    goldenK,
    lastResults: new Map(),
  };
  engineLog({ ev: 'match_create', matchId: m.id, candidate, mode, rule: rule.family, ruleText: rule.text, total });
  return m;
}

export function addPlayer(m: Match, name: string, inject: boolean, now: number): PlayerState {
  const ps: PlayerState = {
    name,
    score: 0,
    timeouts: 0,
    answered: new Set(),
    injectedDelayMs: inject ? DELAY_POOL[Math.floor(Math.random() * DELAY_POOL.length)] : 0,
  };
  m.players.set(name, ps);
  m.order.push(name);
  engineLog({ ev: 'player_join', matchId: m.id, player: name, injected: ps.injectedDelayMs });
  // A duel starts only when BOTH players are present — nobody plays against
  // an empty seat, and the clock never runs before pairing.
  if (m.mode === 'duel' && m.phase === 'waiting' && m.order.length === 2) {
    m.phase = 'playing';
    m.sentAt = now;
    m.startedAt = now;
    engineLog({ ev: 'duel_start', matchId: m.id, players: m.order });
  }
  return ps;
}

function currentItemId(m: Match): number {
  return m.phase === 'golden' ? 1000 + m.goldenIdx : m.itemIdx;
}

function recordOutcome(m: Match, p: PlayerState, itemId: number, outcome: 'correct' | 'wrong' | 'timeout', choice?: boolean): void {
  if (outcome === 'correct') p.score += 1;
  else if (outcome === 'wrong') p.score -= 1;
  else p.timeouts += 1;
  m.lastResults.set(p.name, { itemId, outcome });
  engineLog({
    ev: 'item', matchId: m.id, player: p.name, itemId, phase: m.phase,
    choice: choice ?? null, outcome, scoreAfter: p.score,
    injected: p.injectedDelayMs,
  });
}

/** Advance due items (deadline passed & not answered). Server is the clock. */
function advanceDue(m: Match, now: number): void {
  const p = PARAMS[m.candidate];
  if (m.phase === 'waiting' || m.phase === 'settled') return;
  const total = m.items.length;
  let guard = 0;
  while (guard++ < 500) {
    if (m.phase === 'playing') {
      if (m.itemIdx >= total) { finishRegulation(m, now); continue; }
      const due = now > m.sentAt + p.B;
      if (!due) return;
      // Anyone who did not answer by the deadline takes a timeout.
      for (const name of m.order) {
        const ps = m.players.get(name)!;
        if (!ps.answered.has(m.itemIdx)) recordOutcome(m, ps, m.itemIdx, 'timeout');
      }
      m.itemIdx += 1;
      m.sentAt += p.B; // schedule-based: a stalled client bleeds items, as it should
      continue;
    }
    if (m.phase === 'golden') {
      if (m.goldenIdx >= m.goldenK) { finishGolden(m, now); continue; }
      const due = now > m.sentAt + p.B;
      if (!due) return;
      for (const name of m.order) {
        const ps = m.players.get(name)!;
        if (!ps.answered.has(1000 + m.goldenIdx)) recordOutcome(m, ps, 1000 + m.goldenIdx, 'timeout');
      }
      m.goldenIdx += 1;
      m.sentAt += p.B;
      continue;
    }
    return;
  }
}

function diff(m: Match): number {
  if (m.order.length < 2) return 0;
  const a = m.players.get(m.order[0])!.score;
  const b = m.players.get(m.order[1])!.score;
  return a - b;
}

function finishRegulation(m: Match, now: number): void {
  const p = PARAMS[m.candidate];
  if (m.mode === 'solo') {
    m.phase = 'settled';
    m.settledAt = now;
    m.winner = null;
    engineLog({ ev: 'match_end', matchId: m.id, mode: 'solo', scores: { [m.order[0]]: m.players.get(m.order[0])!.score } });
    return;
  }
  const d = diff(m);
  if (Math.abs(d) >= p.m) {
    m.phase = 'settled';
    m.settledAt = now;
    m.winner = d > 0 ? 1 : -1;
    engineLog({ ev: 'match_end', matchId: m.id, winner: m.winner, scores: scoresOf(m), golden: false });
  } else {
    m.phase = 'golden';
    m.goldenIdx = 0;
    m.sentAt = now; // golden window opens now
    engineLog({ ev: 'golden_start', matchId: m.id, diff: d });
  }
}

function finishGolden(m: Match, now: number): void {
  const d = diff(m);
  m.phase = 'settled';
  m.settledAt = now;
  m.winner = Math.abs(d) >= 1 ? (d > 0 ? 1 : -1) : 0;
  engineLog({ ev: 'match_end', matchId: m.id, winner: m.winner, scores: scoresOf(m), golden: true, refund: m.winner === 0 });
}

function scoresOf(m: Match): Record<string, number> {
  const out: Record<string, number> = {};
  for (const n of m.order) out[n] = m.players.get(n)!.score;
  return out;
}

export function submitAnswer(
  m: Match,
  player: string,
  itemId: number,
  choice: boolean,
  now: number,
): { ok: boolean; error?: string } {
  const p = PARAMS[m.candidate];
  const ps = m.players.get(player);
  if (!ps) return { ok: false, error: 'unknown_player' };
  if (m.phase === 'waiting') return { ok: false, error: 'not_started' };
  if (m.phase === 'settled') return { ok: false, error: 'match_over' };
  const expected = currentItemId(m);
  if (itemId !== expected) return { ok: false, error: 'stale_item' };
  const idx = m.phase === 'golden' ? m.goldenIdx : m.itemIdx;
  if (ps.answered.has(itemId)) return { ok: false, error: 'already_answered' };

  const effectiveRTT = now - m.sentAt + ps.injectedDelayMs;
  const item = m.phase === 'golden' ? m.goldenItems[idx] : m.items[idx];
  if (effectiveRTT > p.B) {
    recordOutcome(m, ps, itemId, 'timeout');
  } else {
    recordOutcome(m, ps, itemId, choice === item.correct ? 'correct' : 'wrong', choice);
  }
  ps.answered.add(itemId);

  // If everyone answered early, the window closes for everyone.
  const allDone = m.order.every((n) => m.players.get(n)!.answered.has(itemId));
  if (allDone) {
    if (m.phase === 'playing') {
      m.itemIdx += 1;
      m.sentAt = now; // next window opens immediately (fast players aren't punished)
    } else if (m.phase === 'golden') {
      m.goldenIdx += 1;
      m.sentAt = now;
    }
    advanceDue(m, now);
  }
  return { ok: true };
}

export type Snapshot = {
  matchId: string;
  candidate: Candidate;
  mode: Mode;
  phase: Match['phase'];
  ruleText: string;
  ruleFamily: string;
  itemId: number | null;
  token: string | null;
  itemIdx: number;
  totalItems: number;
  sprint: number;
  sprints: number;
  deadlineInMs: number;
  waitingForOpponent: boolean;
  answered: boolean;
  scores: Record<string, number>;
  myScore: number;
  myTimeouts: number;
  lastOutcome: string | null;
  mySign: 1 | -1 | null;
  result: null | { winner: 1 | -1 | 0 | null; scores: Record<string, number>; refund: boolean; durationMs: number };
};

export function snapshot(m: Match, player: string, now: number): Snapshot | { error: string } {
  advanceDue(m, now);
  const p = PARAMS[m.candidate];
  const ps = m.players.get(player);
  if (!ps) return { error: 'unknown_player' };
  const total = m.items.length;
  const inReg = m.phase === 'playing';
  const idx = inReg ? m.itemIdx : m.goldenIdx;
  const itemId =
    m.phase === 'settled' || m.phase === 'waiting' ? null : inReg ? m.itemIdx : 1000 + m.goldenIdx;
  const item = itemId === null ? null : inReg ? m.items[idx] : m.goldenItems[idx];
  const answered = itemId === null ? true : ps.answered.has(itemId);
  const waitingForOpponent =
    m.mode === 'duel' && itemId !== null
      ? m.order.some((n) => n !== player && !m.players.get(n)!.answered.has(itemId))
      : false;
  const last = m.lastResults.get(player) ?? null;
  return {
    matchId: m.id,
    candidate: m.candidate,
    mode: m.mode,
    phase: m.phase,
    ruleText: m.rule.text,
    ruleFamily: m.rule.family,
    itemId,
    token: item?.token ?? null,
    itemIdx: idx,
    totalItems: m.phase === 'golden' ? m.goldenK : total,
    sprint: inReg ? Math.min(p.P1, Math.floor(m.itemIdx / p.P3) + 1) : p.P1,
    sprints: p.P1,
    deadlineInMs: itemId === null ? 0 : Math.max(0, m.sentAt + p.B - now),
    waitingForOpponent,
    answered,
    scores: scoresOf(m),
    myScore: ps.score,
    myTimeouts: ps.timeouts,
    lastOutcome: last ? last.outcome : null,
    mySign:
      m.mode === 'duel' ? (m.order.indexOf(player) === 0 ? 1 : m.order.indexOf(player) === 1 ? -1 : null) : null,
    result:
      m.phase === 'settled'
        ? {
            winner: m.mode === 'solo' ? null : m.winner,
            scores: scoresOf(m),
            refund: m.winner === 0,
            durationMs: (m.settledAt ?? now) - m.startedAt,
          }
        : null,
  };
}
