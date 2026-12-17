/**
 * Pilot JSONL logging — append-only, never throws into the request path.
 * Logs are data (gitignored under data/), not artifacts to commit.
 */

import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const DIR = join(process.cwd(), 'data', 'pilot');

function fileFor(now: Date): string {
  const day = now.toISOString().slice(0, 10);
  return join(DIR, `pilot-${day}.jsonl`);
}

export function logPilot(entry: Record<string, unknown>): void {
  try {
    const f = fileFor(new Date());
    mkdirSync(dirname(f), { recursive: true });
    appendFileSync(f, JSON.stringify({ t: new Date().toISOString(), ...entry }) + '\n', 'utf8');
  } catch {
    // Logging must never break gameplay.
  }
}
