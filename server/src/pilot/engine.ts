/**
 * Pilot match engine — server-authoritative, clock injected (testable).
 *
 * Candidates A/B = phase-3 approved parameters (RD-004 §5):
 *   A: 4 sprints × 8 items, margin 2, golden 7s, budget 2100ms
 *   B: 3 sprints × 8 items, margin 2, golden 7s, budget 2100ms
 *
 * Owner feedback (17/12, RD-001): sprint flow with visible results, living
 * rules that escalate, serious content (5 families), live competition.
 * → Between sprints the match enters 'sprint_result' (~2.2s): per-sprint
 *   deltas, sprint winner, preview of the next rule, then resumes.
 *
 * Scoring: correct +1, wrong -1, timeout 0. Regulation decides when
 * |diff| >= margin after ALL items (no early stop, P6). Otherwise golden
 * runs K = round(G / cycle) items; |diff| >= 1 at the cap decides, else
 * refund (P8/P10).
 *
 * Delay injection (E3): effectiveRTT = (now - sentAt) + injected > budget
 * → timeout. No client clock is ever trusted.
 */

import { buildMatchItems, type FamilyId, type Item, type Payload } from './rules.js';

// Logger seam: the Node server injects the JSONL writer; the browser build
// (GitHub Pages demo mode) injects nothing and stays silent. No node:*
// imports here — this module must bundle for the browser.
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
const SPRINT_RESULT_MS = 2200;

export type PlayerState = {
  name: string;
  score: number;
  timeouts: number;
  answered: Set<number>;
  injectedDelayMs: number;
  marks: string[]; // ✓ ✗ ⏱ per item in the CURRENT sprint
  sprintBase: number; // score at the start of the current sprint
};

export type SprintResult = {
  sprint: number;
  deltas: Record<string, number>;
  scores: Record<string, number>;
  winner: 1 | -1 | 0 | null; // per-sprint (duel); null in solo
  nextRule: string | null;
};

export type Match = {
  id: string;
  candidate: Candidate;
  mode: Mode;
  family: FamilyId;
  items: Item[];
  goldenItems: Item[];
  phase: 'waiting' | 'playing' | 'sprint_result' | 'golden' | 'settled';
  itemIdx: number;
  sentAt: number;
  startedAt: number;
  settledAt: number | null;
  players: Map<string, PlayerState>;
  order: string[];
  winner: 1 | -1 | 0 | null;
  goldenIdx: number;
  goldenK: number;
  lastResults: Map<string, { itemId: number; outcome: 'correct' | 'wrong' | 'timeout' }>;
  sprintResult: SprintResult | null;
  sprintUntil: number;
};

const DELAY_POOL = [0, 0, 0, 0, 0, 0, 0, 0, 100, 200, 300]; // ~20% injected (E3)

export function makeId(): string {
  return 'm' + Math.random().toString(36).slice(2, 10);
}

export function createMatch(
  candidate: Candidate,
  mode: Mode,
  inject: boolean,
  now: number,
  family?: FamilyId | 'random',
): Match {
  const p = PARAMS[candidate];
  const total = p.P1 * p.P3;
  const goldenK = Math.max(1, Math.round(p.G / CYCLE_SEC(p.B)));
  const plan = buildMatchItems(p.P1, p.P3, goldenK, family);
  const m: Match = {
    id: makeId(),
    candidate,
    mode,
    family: plan.family,
    items: plan.items,
    goldenItems: plan.goldenItems,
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
    sprintResult: null,
    sprintUntil: 0,
  };
  engineLog({
    ev: 'match_create',
    matchId: m.id,
    candidate,
    mode,
    family: m.family,
    total,
    goldenK,
  });
  return m;
}

export function addPlayer(m: Match, name: string, inject: boolean, now: number): PlayerState {
  const ps: PlayerState = {
    name,
    score: 0,
    timeouts: 0,
    answered: new Set(),
    injectedDelayMs: inject ? DELAY_POOL[Math.floor(Math.random() * DELAY_POOL.length)] : 0,
    marks: [],
    sprintBase: 0,
  };
  m.players.set(name, ps);
  m.order.push(name);
  engineLog({ ev: 'player_join', matchId: m.id, player: name, injected: ps.injectedDelayMs });
  // A duel starts only when BOTH players are present.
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

function recordOutcome(
  m: Match,
  p: PlayerState,
  itemId: number,
  outcome: 'correct' | 'wrong' | 'timeout',
  choice?: boolean,
): void {
  if (outcome === 'correct') p.score += 1;
  else if (outcome === 'wrong') p.score -= 1;
  else p.timeouts += 1;
  p.marks.push(outcome === 'correct' ? '✓' : outcome === 'wrong' ? '✗' : '⏱');
  m.lastResults.set(p.name, { itemId, outcome });
  engineLog({
    ev: 'item',
    matchId: m.id,
    player: p.name,
    itemId,
    phase: m.phase,
    choice: choice ?? null,
    outcome,
    scoreAfter: p.score,
    injected: p.injectedDelayMs,
  });
}

function enterSprintResult(m: Match, now: number): void {
  const p = PARAMS[m.candidate];
  const sprint = m.itemIdx / p.P3; // completed sprints (1-based)
  const deltas: Record<string, number> = {};
  const scores: Record<string, number> = {};
  for (const n of m.order) {
    const ps = m.players.get(n)!;
    deltas[n] = ps.score - ps.sprintBase;
    ps.sprintBase = ps.score;
    scores[n] = ps.score;
    ps.marks = []; // fresh dots for the next sprint
  }
  let winner: 1 | -1 | 0 | null = null;
  if (m.mode === 'duel' && m.order.length === 2) {
    const d = deltas[m.order[0]] - deltas[m.order[1]];
    winner = d > 0 ? 1 : d < 0 ? -1 : 0;
  }
  const nextRule = m.items[m.itemIdx]?.ruleText ?? null;
  m.phase = 'sprint_result';
  m.sprintResult = { sprint, deltas, scores, winner, nextRule };
  m.sprintUntil = now + SPRINT_RESULT_MS;
  engineLog({ ev: 'sprint_end', matchId: m.id, sprint, deltas, scores, winner });
}

/** Central boundary check after any regulation item advance. */
function afterItemAdvance(m: Match, now: number): boolean {
  const p = PARAMS[m.candidate];
  if (
    m.phase === 'playing' &&
    m.itemIdx > 0 &&
    m.itemIdx % p.P3 === 0 &&
    m.itemIdx < m.items.length
  ) {
    enterSprintResult(m, now);
    return true;
  }
  return false;
}

function advanceDue(m: Match, now: number): void {
  const p = PARAMS[m.candidate];
  if (m.phase === 'waiting' || m.phase === 'settled') return;

  if (m.phase === 'sprint_result') {
    if (now < m.sprintUntil) return;
    m.phase = 'playing';
    m.sentAt = m.sprintUntil;
    m.sprintResult = null;
  }

  let guard = 0;
  while (guard++ < 500) {
    if (m.phase === 'playing') {
      if (m.itemIdx >= m.items.length) {
        finishRegulation(m, now);
        continue;
      }
      if (!(now > m.sentAt + p.B)) return;
      for (const name of m.order) {
        const ps = m.players.get(name)!;
        if (!ps.answered.has(m.itemIdx)) recordOutcome(m, ps, m.itemIdx, 'timeout');
      }
      m.itemIdx += 1;
      m.sentAt += p.B; // schedule-based: a stalled client bleeds items
      if (afterItemAdvance(m, now)) return;
      continue;
    }
    if (m.phase === 'golden') {
      if (m.goldenIdx >= m.goldenK) {
        finishGolden(m, now);
        continue;
      }
      if (!(now > m.sentAt + p.B)) return;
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
    engineLog({ ev: 'match_end', matchId: m.id, mode: 'solo', scores: scoresOf(m) });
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
    m.sentAt = now;
    engineLog({ ev: 'golden_start', matchId: m.id, diff: d });
  }
}

function finishGolden(m: Match, now: number): void {
  const d = diff(m);
  m.phase = 'settled';
  m.settledAt = now;
  m.winner = Math.abs(d) >= 1 ? (d > 0 ? 1 : -1) : 0;
  engineLog({
    ev: 'match_end',
    matchId: m.id,
    winner: m.winner,
    scores: scoresOf(m),
    golden: true,
    refund: m.winner === 0,
  });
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
  if (m.phase === 'sprint_result') return { ok: false, error: 'between_sprints' };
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
      m.sentAt = now;
      if (afterItemAdvance(m, now)) return { ok: true };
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
  family: FamilyId;
  phase: Match['phase'];
  ruleText: string | null;
  ruleVisible: boolean;
  announce: string | null;
  itemId: number | null;
  payload: Payload | null;
  itemIdx: number;
  totalItems: number;
  sprint: number;
  sprints: number;
  deadlineInMs: number;
  waitingForOpponent: boolean;
  answered: boolean;
  scores: Record<string, number>;
  marks: Record<string, string[]>;
  myScore: number;
  myTimeouts: number;
  lastOutcome: string | null;
  mySign: 1 | -1 | null;
  sprintResult: (SprintResult & { remainingMs: number }) | null;
  result: null | {
    winner: 1 | -1 | 0 | null;
    scores: Record<string, number>;
    refund: boolean;
    durationMs: number;
  };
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
    m.phase === 'settled' || m.phase === 'waiting' || m.phase === 'sprint_result'
      ? null
      : inReg
        ? m.itemIdx
        : 1000 + m.goldenIdx;
  const item: Item | null =
    itemId === null ? null : inReg ? m.items[idx] : m.goldenItems[idx];
  const answered = itemId === null ? true : ps.answered.has(itemId);
  const waitingForOpponent =
    m.mode === 'duel' && itemId !== null
      ? m.order.some((n) => n !== player && !m.players.get(n)!.answered.has(itemId))
      : false;
  const last = m.lastResults.get(player) ?? null;
  const marks: Record<string, string[]> = {};
  for (const n of m.order) marks[n] = [...(m.players.get(n)!.marks ?? [])];

  return {
    matchId: m.id,
    candidate: m.candidate,
    mode: m.mode,
    family: m.family,
    phase: m.phase,
    ruleText: item?.ruleText ?? null,
    ruleVisible: item?.ruleVisible ?? true,
    announce: item?.announce ?? null,
    itemId,
    payload: item?.payload ?? null,
    itemIdx: idx,
    totalItems: m.phase === 'golden' ? m.goldenK : total,
    sprint: inReg ? Math.min(p.P1, Math.floor(m.itemIdx / p.P3) + 1) : p.P1,
    sprints: p.P1,
    deadlineInMs: itemId === null ? 0 : Math.max(0, m.sentAt + p.B - now),
    waitingForOpponent,
    answered,
    scores: scoresOf(m),
    marks,
    myScore: ps.score,
    myTimeouts: ps.timeouts,
    lastOutcome: last ? last.outcome : null,
    mySign:
      m.mode === 'duel' ? (m.order.indexOf(player) === 0 ? 1 : m.order.indexOf(player) === 1 ? -1 : null) : null,
    sprintResult:
      m.phase === 'sprint_result' && m.sprintResult
        ? { ...m.sprintResult, remainingMs: Math.max(0, m.sprintUntil - now) }
        : null,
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
