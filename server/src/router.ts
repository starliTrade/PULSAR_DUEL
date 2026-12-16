/**
 * Spark Duel server — pure request router (no sockets, fully unit-testable).
 *
 * This is the seed of the SERVER-AUTHORITATIVE core (rule 4 of
 * docs/audit-protocol.md): the server owns the match, the items, the answers
 * and the clock. The browser only ever asks; it never tells.
 *
 * Planned layout as features land — each behind its own audit card:
 *   match/        match lifecycle, sprints, scoring (RD-001 format)
 *   items/        per-match item generation, never-repeat (rule 2)
 *   settlement/   signed score proofs for escrow (ADR pending)
 *   anticheat/    behavioral signal collection & scoring (rule 4)
 *   store/        persistence seam (swap-in memory → real DB)
 */

export interface HttpResult {
  status: number;
  body: Record<string, unknown>;
}

const json = (status: number, body: Record<string, unknown>): HttpResult => ({
  status,
  body,
});

export function handleRequest(method: string, rawPath: string): HttpResult {
  // Strip query string; the skeleton has no query-based routes.
  const pathname = rawPath.split('?')[0] || '/';

  if (method === 'OPTIONS') {
    return json(204, {});
  }

  if (method !== 'GET') {
    return json(405, { error: 'method_not_allowed' });
  }

  if (pathname === '/healthz' || pathname === '/api/health') {
    return json(200, {
      status: 'ok',
      service: 'spark-duel-server',
      // No fabricated metrics: only what is actually known.
      serverTime: new Date().toISOString(),
    });
  }

  return json(404, { error: 'not_found', path: pathname });
}
