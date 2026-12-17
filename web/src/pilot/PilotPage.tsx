import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  addPlayer as localAddPlayer,
  createMatch as localCreateMatch,
  snapshot as localSnapshot,
  submitAnswer as localAnswer,
  type Match as LocalMatch,
} from '../../../server/src/pilot/engine';

/**
 * Pilot play page (testnet, no money) — phase 4 of docs/program.md.
 *
 * Two transports:
 *  - 'server': authoritative Node API (dev proxy / future hosting) — real
 *    data, two phones, queue matching.
 *  - 'local':  the SAME engine bundled into the page (GitHub Pages has no
 *    server) — solo demo only, clearly labeled as NOT research data.
 * Access: /pilot or #/pilot.
 */

type Snap = {
  matchId: string;
  candidate: 'A' | 'B';
  mode: 'solo' | 'duel';
  phase: 'waiting' | 'playing' | 'golden' | 'settled';
  ruleText: string;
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
  result: null | {
    winner: 1 | -1 | 0 | null;
    scores: Record<string, number>;
    refund: boolean;
    durationMs: number;
  };
};

const BUDGET = 2100; // both approved candidates (RD-004)
const fa = (s: string | number) => String(s).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await r.json()) as T;
}

export const PilotPage: React.FC<{ onNavigate: (p: string) => void }> = ({ onNavigate }) => {
  const [screen, setScreen] = useState<'lobby' | 'game'>('lobby');
  const [name, setName] = useState('');
  const [candidate, setCandidate] = useState<'A' | 'B'>('A');
  const [mode, setMode] = useState<'solo' | 'duel'>('solo');
  const [inject, setInject] = useState(false);
  const [matchId, setMatchId] = useState<string | null>(null);
  const [snap, setSnap] = useState<Snap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [transport, setTransport] = useState<'unknown' | 'server' | 'local'>('unknown');
  const seenItem = useRef<number | null>(null);
  const localMatch = useRef<LocalMatch | null>(null);

  // Probe once: is the authoritative API reachable? (GitHub Pages → 404 → local)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch('/api/health', { signal: AbortSignal.timeout(1500) });
        const j = (await r.json()) as { status?: string };
        if (alive && j?.status === 'ok') {
          setTransport('server');
          return;
        }
      } catch {
        /* no server — fall through */
      }
      if (alive) setTransport('local');
    })();
    return () => {
      alive = false;
    };
  }, []);

  const isLocal = (id: string | null) => !!id && id.startsWith('local-');

  // Poll server state while in a match (server transport).
  useEffect(() => {
    if (!matchId || !name || isLocal(matchId)) return;
    let alive = true;
    const tick = async () => {
      try {
        const r = await fetch(`/api/pilot/state?m=${matchId}&p=${encodeURIComponent(name)}`);
        const data = (await r.json()) as Snap | { error: string };
        if (!alive) return;
        if ('error' in data) {
          if (data.error === 'match_not_found') setError('مسابقه پیدا نشد (منقضی شده؟)');
        } else {
          setSnap(data);
          setError(null);
        }
      } catch {
        /* transient network error — keep polling */
      }
    };
    tick();
    const id = window.setInterval(tick, 150);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [matchId, name]);

  // Local transport: same engine, same clock — inside this tab.
  useEffect(() => {
    if (!matchId || !name || !isLocal(matchId)) return;
    const id = window.setInterval(() => {
      const m = localMatch.current;
      if (!m) return;
      const s = localSnapshot(m, name, Date.now());
      if (!('error' in s)) setSnap(s as Snap);
    }, 150);
    return () => window.clearInterval(id);
  }, [matchId, name]);

  // Reset per-item UI state when the item changes.
  useEffect(() => {
    if (snap && snap.itemId !== seenItem.current) {
      seenItem.current = snap.itemId;
      setPending(false);
    }
  }, [snap]);

  const start = useCallback(async () => {
    const n = name.trim();
    if (n.length < 1) return setError('یک نام بنویس');
    if (transport === 'unknown') return setError('هنوز بررسی اتصال تمام نشده');
    setError(null);
    seenItem.current = null;
    setSnap(null);

    if (transport === 'local') {
      if (mode === 'duel') return setError('دوئل نیاز به سرور دارد (دو گوشی) — فعلاً تک‌نفره');
      const m = localCreateMatch(candidate, 'solo', false, Date.now());
      localAddPlayer(m, n, false, Date.now());
      localMatch.current = m;
      setMatchId('local-' + m.id);
      setScreen('game');
      return;
    }

    try {
      const res = await post<{ matchId?: string; waiting?: boolean; error?: string }>(
        '/api/pilot/queue',
        { player: n, candidate, mode, inject },
      );
      if (res.error || !res.matchId) return setError(res.error === 'already_in_match' ? 'قبلاً در مسابقه‌ای' : 'خطا در شروع');
      setMatchId(res.matchId);
      setScreen('game');
    } catch {
      setError('سرور در دسترس نیست');
    }
  }, [name, candidate, mode, inject, transport]);

  const answer = useCallback(
    async (choice: boolean) => {
      if (!snap || snap.itemId === null || snap.answered || pending) return;
      setPending(true);
      try {
        if (isLocal(matchId)) {
          const m = localMatch.current;
          if (m) localAnswer(m, name, snap.itemId, choice, Date.now());
        } else {
          const res = await post<{ ok?: boolean; error?: string }>('/api/pilot/answer', {
            matchId: snap.matchId,
            player: name,
            itemId: snap.itemId,
            choice,
          });
          if (!res.ok && res.error !== 'already_answered') setError(res.error ?? 'خطا در ارسال');
        }
      } catch {
        setError('ارسال ناموفق — دوباره');
      } finally {
        setPending(false);
      }
    },
    [snap, name, pending, matchId],
  );

  const leave = useCallback(async () => {
    if (isLocal(matchId)) {
      localMatch.current = null;
    } else {
      try {
        await post('/api/pilot/leave', { player: name });
      } catch {
        /* ignore */
      }
    }
    setMatchId(null);
    setSnap(null);
    setScreen('lobby');
  }, [name, matchId]);

  // ---------- result screen ----------
  if (screen === 'game' && snap?.result) {
    const r = snap.result;
    const title =
      snap.mode === 'solo'
        ? `امتیاز نهایی: ${fa(snap.myScore)}`
        : r.winner === 0
          ? 'تسویه — بازگشت سهم'
          : r.winner === snap.mySign
            ? '🏆 بردی!'
            : 'باختی';
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center gap-6 p-6" dir="rtl">
        <div className="text-4xl font-black">{title}</div>
        <div className="text-gray-400">
          {fa(Math.round(r.durationMs / 1000))} ثانیه · {snap.mode === 'solo' ? '' : `کاندیدای ${snap.candidate}`}
        </div>
        <div className="bg-gray-900 rounded-2xl p-6 min-w-72">
          {Object.entries(r.scores).map(([p, s]) => (
            <div key={p} className="flex justify-between py-2 border-b border-gray-800 last:border-0">
              <span>{p}</span>
              <span className="font-bold">{fa(s)}</span>
            </div>
          ))}
        </div>
        <button onClick={leave} className="bg-emerald-600 hover:bg-emerald-500 px-8 py-3 rounded-xl font-bold">
          بازی جدید
        </button>
        <button onClick={() => onNavigate('/')} className="text-gray-500 text-sm">
          بازگشت به صفحه اصلی
        </button>
      </div>
    );
  }

  // ---------- lobby ----------
  if (screen === 'lobby' || !snap) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center gap-5 p-6" dir="rtl">
        <div className="text-2xl font-black text-emerald-400">پایلوت تحقیق — فاز ۴</div>
        <div className="text-gray-400 text-sm max-w-md text-center">
          تستِ موتورِ مسابقه (بدون پول).
        </div>
        <div
          className={`text-xs px-3 py-1.5 rounded-full border ${
            transport === 'server'
              ? 'border-emerald-700 text-emerald-400 bg-emerald-950/50'
              : transport === 'local'
                ? 'border-amber-700 text-amber-400 bg-amber-950/50'
                : 'border-gray-700 text-gray-500'
          }`}
        >
          {transport === 'server'
            ? 'اتصال: سرور ✓ — دادهٔ تحقیق ثبت می‌شود · دوئل دوگوشی فعال'
            : transport === 'local'
              ? 'حالت محلی (دمو) — فقط تک‌نفره · دادهٔ تحقیق نیست'
              : 'در حال بررسی اتصال…'}
        </div>

        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="نام (مثلاً علی)"
          maxLength={24}
          className="bg-gray-900 border border-gray-800 rounded-xl px-4 py-3 w-72 text-center focus:outline-none focus:border-emerald-500"
        />

        <div className="flex gap-3">
          {(['A', 'B'] as const).map((c) => (
            <button
              key={c}
              onClick={() => setCandidate(c)}
              className={`px-4 py-3 rounded-xl border text-sm ${
                candidate === c ? 'border-emerald-500 bg-emerald-500/10' : 'border-gray-800 text-gray-400'
              }`}
            >
              {c === 'A' ? 'کاندیدای A — ۴ اسپرینت (~۸۸ ثانیه)' : 'کاندیدای B — ۳ اسپرینت (~۶۹ ثانیه)'}
            </button>
          ))}
        </div>

        <div className="flex gap-3">
          {(['solo', 'duel'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              disabled={transport === 'local' && m === 'duel'}
              title={transport === 'local' && m === 'duel' ? 'دوئل به سرورِ زنده نیاز دارد' : undefined}
              className={`px-4 py-3 rounded-xl border text-sm disabled:opacity-30 disabled:cursor-not-allowed ${
                mode === m ? 'border-emerald-500 bg-emerald-500/10' : 'border-gray-800 text-gray-400'
              }`}
            >
              {m === 'solo' ? 'تک‌نفره (تست موتور)' : 'دوئل (دو نفره)'}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-sm text-gray-400 cursor-pointer">
          <input type="checkbox" checked={inject} onChange={(e) => setInject(e.target.checked)} />
          تزریق تأخیر شبکه (تست عدالت E3 — ۲۰٪ بازی‌ها)
        </label>

        {error && <div className="text-red-400 text-sm">{error}</div>}

        <button
          onClick={start}
          disabled={transport === 'unknown'}
          className="bg-emerald-600 hover:bg-emerald-500 px-10 py-4 rounded-xl font-bold text-lg disabled:opacity-40"
        >
          {transport === 'unknown' ? 'صبر…' : 'شروع'}
        </button>

        <button onClick={() => onNavigate('/')} className="text-gray-600 text-xs mt-4">
          انصراف
        </button>
      </div>
    );
  }

  // ---------- waiting for opponent ----------
  if (snap.phase === 'waiting') {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center gap-4 p-6" dir="rtl">
        <div className="text-xl">در انتظار حریف…</div>
        <div className="text-gray-500 text-sm">
          کاندیدای {snap.candidate} · {mode === 'duel' ? 'دوئل' : ''}
        </div>
        <div className="animate-pulse text-4xl">⚔️</div>
        <button onClick={leave} className="text-red-400 text-sm mt-6">
          انصراف
        </button>
      </div>
    );
  }

  // ---------- play ----------
  const pct = Math.max(0, Math.min(100, (snap.deadlineInMs / BUDGET) * 100));
  const outcomeLabel =
    snap.lastOutcome === 'correct'
      ? '✓ درست'
      : snap.lastOutcome === 'wrong'
        ? '✗ غلط'
        : snap.lastOutcome === 'timeout'
          ? '⏱ تایم‌آوت'
          : '';
  const oppName = Object.keys(snap.scores).find((p) => p !== name);

  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center p-4 gap-4" dir="rtl">
      {/* header */}
      <div className="w-full max-w-lg flex justify-between items-center text-sm text-gray-400">
        <span>
          {snap.phase === 'golden' ? '🔥 طلایی' : `اسپرینت ${fa(snap.sprint)} از ${fa(snap.sprints)}`}
        </span>
        <span className="font-bold text-white text-base">
          {fa(snap.myScore)}
          {snap.mode === 'duel' && oppName ? ` — ${fa(snap.scores[oppName])}` : ''}
          {snap.mode === 'duel' && oppName ? ` :${name}` : ''}
        </span>
      </div>

      {/* rule (living rule) */}
      <div className="w-full max-w-lg bg-emerald-950/60 border border-emerald-800 rounded-2xl p-4 text-center">
        <div className="text-xs text-emerald-400 mb-1">قانون این مسابقه</div>
        <div className="text-lg font-black text-emerald-100">{snap.ruleText}</div>
      </div>

      {/* item */}
      <div className="w-full max-w-lg bg-gray-900 rounded-3xl py-10 flex flex-col items-center gap-3">
        <div className="text-7xl font-black tracking-widest select-none">
          {snap.token ? fa(snap.token) : '…'}
        </div>
        <div className="text-xs text-gray-500">
          {snap.itemId !== null && !snap.answered
            ? `آیتم ${fa(snap.itemIdx + 1)} از ${fa(snap.totalItems)}`
            : snap.answered
              ? snap.mode === 'duel' && snap.waitingForOpponent
                ? 'منتظر پاسخ حریف…'
                : 'پاسخ ثبت شد'
              : ''}
        </div>
        {/* timer */}
        <div className="w-4/5 h-2 bg-gray-800 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-150 ${pct > 30 ? 'bg-emerald-500' : 'bg-red-500'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* answer buttons */}
      <div className="flex gap-4 w-full max-w-lg">
        <button
          onClick={() => answer(true)}
          disabled={snap.answered || snap.itemId === null || pending}
          className="flex-1 py-5 rounded-2xl text-xl font-black bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          درست ✓
        </button>
        <button
          onClick={() => answer(false)}
          disabled={snap.answered || snap.itemId === null || pending}
          className="flex-1 py-5 rounded-2xl text-xl font-black bg-rose-600 hover:bg-rose-500 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          غلط ✗
        </button>
      </div>

      <div className="text-sm h-6 text-gray-400">{outcomeLabel}</div>
      {error && <div className="text-red-400 text-sm">{error}</div>}

      <button onClick={leave} className="text-gray-600 text-xs mt-auto mb-4">
        خروج از مسابقه
      </button>
    </div>
  );
};
