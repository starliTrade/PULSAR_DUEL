import { describe, expect, it } from 'vitest';
import { handleRequest } from './router.js';

describe('handleRequest', () => {
  it('answers /healthz with a real status', () => {
    const res = handleRequest('GET', '/healthz');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('spark-duel-server');
    expect(typeof res.body.serverTime).toBe('string');
  });

  it('answers the proxied /api/health path too', () => {
    const res = handleRequest('GET', '/api/health?ping=1');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('returns 404 for unknown GET routes', () => {
    const res = handleRequest('GET', '/definitely/not/here');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('not_found');
  });

  it('rejects non-GET methods with 405 (no write routes exist yet)', () => {
    const res = handleRequest('POST', '/api/match');
    expect(res.status).toBe(405);
    expect(res.body.error).toBe('method_not_allowed');
  });

  it('handles CORS preflight without a body payload', () => {
    const res = handleRequest('OPTIONS', '/api/health');
    expect(res.status).toBe(204);
  });
});
