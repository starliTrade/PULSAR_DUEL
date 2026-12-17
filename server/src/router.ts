/**
 * Spark Duel server — pure request router (unit-testable).
 *
 * SERVER-AUTHORITATIVE (rule 4 of docs/audit-protocol.md): the server owns
 * the match, the items, the answers and the clock. The browser only ever
 * asks; it never tells.
 *
 * GET  — health + pilot state (read-only views)
 * POST — /api/pilot/* only (testnet pilot, no money routes without gates)
 */

import { submitAnswer, snapshot, type Candidate, type Mode } from './pilot/engine.js';
import { FAMILY_IDS, type FamilyId } from './pilot/rules.js';
import { enqueue, getMatch, leave, matchOfPlayer } from './pilot/store.js';

export interface HttpResult {
  status: number;
  body: Record<string, unknown>;
}

const json = (status: number, body: Record<string, unknown>): HttpResult => ({ status, body });

type Json = Record<string, unknown>;

function parseBody(rawBody: string | undefined): Json | null {
  if (!rawBody) return null;
  try {
    const v = JSON.parse(rawBody);
    return v && typeof v === 'object' ? (v as Json) : null;
  } catch {
    return null;
  }
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

function pilotPost(pathname: string, body: Json | null): HttpResult {
  if (!body) return json(400, { error: 'bad_json' });
  const now = Date.now();

  if (pathname === '/api/pilot/queue') {
    const player = str(body.player);
    const candidate = str(body.candidate) as Candidate;
    const mode = str(body.mode) as Mode;
    const inject = body.inject === true;
    const familyRaw = str(body.family) || 'random';
    const family = familyRaw as FamilyId | 'random';
    if (player.length < 1 || player.length > 24) return json(400, { error: 'bad_player' });
    if (candidate !== 'A' && candidate !== 'B') return json(400, { error: 'bad_candidate' });
    if (mode !== 'solo' && mode !== 'duel') return json(400, { error: 'bad_mode' });
    if (family !== 'random' && !FAMILY_IDS.includes(family as FamilyId)) {
      return json(400, { error: 'bad_family' });
    }
    const res = enqueue(player, candidate, mode, inject, now, family);
    if ('error' in res) return json(409, res);
    return json(200, res);
  }

  if (pathname === '/api/pilot/answer') {
    const matchId = str(body.matchId);
    const player = str(body.player);
    const itemId = Number(body.itemId);
    const choice = body.choice;
    if (!matchId || !player || !Number.isInteger(itemId) || typeof choice !== 'boolean') {
      return json(400, { error: 'bad_answer' });
    }
    const m = getMatch(matchId);
    if (!m) return json(404, { error: 'match_not_found' });
    const res = submitAnswer(m, player, itemId, choice, now);
    return res.ok ? json(200, res) : json(409, res);
  }

  if (pathname === '/api/pilot/leave') {
    const player = str(body.player);
    if (!player) return json(400, { error: 'bad_player' });
    return json(200, { ok: leave(player) });
  }

  return json(404, { error: 'not_found', path: pathname });
}

function pilotState(pathname: string): HttpResult {
  const qs = pathname.split('?')[1] ?? '';
  const params = new URLSearchParams(qs);
  const matchId = params.get('m') ?? '';
  const player = params.get('p') ?? '';
  const m = matchId ? getMatch(matchId) : matchOfPlayer(player);
  if (!m) return json(404, { error: 'match_not_found' });
  if (!player) return json(400, { error: 'bad_player' });
  const snap = snapshot(m, player, Date.now());
  return 'error' in snap ? json(409, snap) : json(200, snap);
}

export function handleRequest(method: string, rawPath: string, rawBody?: string): HttpResult {
  // Strip query string for routing; pilot state re-parses it.
  const pathname = rawPath.split('?')[0] || '/';

  if (method === 'OPTIONS') {
    return json(204, {});
  }

  if (method === 'GET') {
    if (pathname === '/healthz' || pathname === '/api/health') {
      return json(200, {
        status: 'ok',
        service: 'spark-duel-server',
        serverTime: new Date().toISOString(),
      });
    }
    if (pathname === '/api/pilot/state') return pilotState(rawPath);
    return json(404, { error: 'not_found', path: pathname });
  }

  if (method === 'POST') {
    if (pathname.startsWith('/api/pilot/')) return pilotPost(pathname, parseBody(rawBody));
    return json(405, { error: 'method_not_allowed' });
  }

  return json(405, { error: 'method_not_allowed' });
}
