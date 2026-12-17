/**
 * In-memory pilot store + queue (persistence seam comes later, behind its
 * own audit card). Matches are pruned after 2 hours.
 */

import { addPlayer, createMatch, setEngineLogger, type Candidate, type Match, type Mode } from './engine.js';
import type { FamilyId } from './rules.js';
import { logPilot } from './log.js';

// Server side: every engine event lands in the JSONL pilot log.
setEngineLogger(logPilot);

const matches = new Map<string, Match>();
const byPlayer = new Map<string, string>(); // player -> matchId
const duelQueue = new Map<string, string>(); // candidate -> waiting matchId

const TTL_MS = 2 * 60 * 60 * 1000;

function prune(now: number): void {
  for (const [id, m] of matches) {
    if (m.phase === 'settled' && m.settledAt !== null && now - m.settledAt > TTL_MS) {
      matches.delete(id);
      for (const [p, mid] of byPlayer) if (mid === id) byPlayer.delete(p);
    }
  }
}

export type QueueResult = { matchId: string; waiting: boolean; role: 'solo' | 'host' | 'joiner' };

export function enqueue(
  player: string,
  candidate: Candidate,
  mode: Mode,
  inject: boolean,
  now: number,
  family?: FamilyId | 'random',
): QueueResult | { error: string } {
  prune(now);
  if (byPlayer.has(player)) {
    const prev = matches.get(byPlayer.get(player)!);
    if (prev && prev.phase !== 'settled') return { error: 'already_in_match' };
    byPlayer.delete(player);
  }

  if (mode === 'solo') {
    const m = createMatch(candidate, 'solo', inject, now, family);
    addPlayer(m, player, inject, now);
    matches.set(m.id, m);
    byPlayer.set(player, m.id);
    return { matchId: m.id, waiting: false, role: 'solo' };
  }

  const key = `${candidate}:${inject ? 'i' : 'n'}:${family ?? 'random'}`;
  const waitingId = duelQueue.get(key);
  if (waitingId) {
    const m = matches.get(waitingId);
    if (m && m.phase === 'waiting' && m.order.length === 1) {
      duelQueue.delete(key);
      addPlayer(m, player, inject, now);
      byPlayer.set(player, m.id);
      logPilot({ ev: 'duel_paired', matchId: m.id, players: m.order });
      return { matchId: m.id, waiting: false, role: 'joiner' };
    }
    duelQueue.delete(key);
  }
  const m = createMatch(candidate, 'duel', inject, now, family);
  addPlayer(m, player, inject, now);
  matches.set(m.id, m);
  byPlayer.set(player, m.id);
  duelQueue.set(key, m.id);
  return { matchId: m.id, waiting: true, role: 'host' };
}

export function getMatch(id: string): Match | undefined {
  return matches.get(id);
}

export function matchOfPlayer(player: string): Match | undefined {
  const id = byPlayer.get(player);
  return id ? matches.get(id) : undefined;
}

export function leave(player: string): boolean {
  const id = byPlayer.get(player);
  if (!id) return false;
  const m = matches.get(id);
  byPlayer.delete(player);
  if (m) {
    for (const [key, mid] of duelQueue) if (mid === id) duelQueue.delete(key);
    logPilot({ ev: 'player_leave', matchId: id, player });
  }
  return true;
}
