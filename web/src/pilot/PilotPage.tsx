import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  addPlayer as localAddPlayer,
  createMatch as localCreateMatch,
  snapshot as localSnapshot,
  submitAnswer as localAnswer,
  type Match as LocalMatch,
  type Snapshot,
} from '../../../server/src/pilot/engine';
import { FAMILY_IDS, FAMILY_LABELS, type FamilyId, type Payload } from '../../../server/src/pilot/rules';

/**
 * Pilot play page (testnet, no money) — phase 4 of docs/program.md.
 *
 * Two transports:
 *  - 'server': authoritative API (dev proxy / future hosting) — real data,
 *    two phones, queue matching.
 *  - 'local':  the SAME engine bundled into the page (GitHub Pages has no
 *    server) — solo demo, labeled as NOT research data.
 *
 * Owner fixes (17/12): sprint result screens, living/escalating rules,
 * 5 content families, live opponent feedback.
 * Access: /pilot (dev) or #/pilot (GitHub Pages).
 */

type Snap = Snapshot;

const BUDGET = 2100; // both approved candidates (RD-004)
const SPRINT_RESULT_MS = 2200;
const fa = (s: string | number) => String(s).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await r.json()) as T;
}

const signed = (n: number) => (n > 0 ? `+${fa(n)}` : fa(n));

function PayloadView({ payload }: { payload: Payload }) {
  if (payload.kind === 'sequence') {
    return (
      <div className="text-4xl sm:text-5xl font-black tracking-tight text-center leading-relaxed">
        {fa(payload.terms.join('، '))}، [ {fa(payload.candidate)} ]
      </div>
    );
  }
  if (payload.kind === 'pair') {
    return (
      <div className="flex flex-col items-center gap-3">
        <div className="text-5xl font-black">{payload.word}</div>
        <div className="text-7xl leading-none">{payload.arrow}</div>
      </div>
    );
  }
  if (payload.kind === 'expr') {
    return <div className="text-6xl font-black tracking-wider text-center" dir="ltr">{fa(payload.expr)}</div>;
  }
  return <div className="text-7xl font-black">{fa(payload.num)}</div>;
}

export const PilotPage: React.FC<{ onNavigate: (p: string) => void }> = ({ onNavigate }) => {
  const [screen, setScreen] = useState<'lobby' | 'game'>('lobby');
  const [name, setName] = useState('');
  const [candidate, setCandidate] = useState<'A' | 'B'>('A');
  const [mode, setMode] = useState<'solo' | 'duel'>('solo');
  const [family, setFamily] = useState<FamilyId | 'random'>('random');
  const [inject, setInject] = useState(false);
  const [matchId, setMatchId] = useState<string | null>(null);
  const [snap, setSnap] = useState<Snap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [transport, setTransport] = useState<'unknown' | 'server' | 'local'>('unknown');
  const [toast, setToast] = useState<string | null>(null);
  const seenItem = useRef<number | null>(null);
  const toastedItem = useRef<number | null>(null);
  const localMatch = useRef<LocalMatch | null>(null);

  const isLocal = (id: string | null) => !!id && id.startsWith('local-');

  // Probe once: is the authoritative API reachable?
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
        /* no server */
      }
      if (alive) setTransport('local');
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Server transport polling.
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
        /* transient */
      }
    };
    tick();
    const id = window.setInterval(tick, 150);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [matchId, name]);

  // Local transport polling (same engine, this tab).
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

  // Per-item UI resets + announce toast.
  useEffect(() => {
    if (!snap) return;
    if (snap.itemId !== seenItem.current) {
      seenItem.current = snap.itemId;
      setPending(false);
    }
    if (snap.announce && snap.itemId !== toastedItem.current) {
      toastedItem.current = snap.itemId;
      setToast(snap.announce);
      const t = window.setTimeout(() => setToast(null), 1900);
      return () => window.clearTimeout(t);
    }
  }, [snap]);

  const start = useCallback(async () => {
    const n = name.trim();
    if (n.length < 1) return setError('یک نام بنویس');
    if (transport === 'unknown') return setError('هنوز بررسی اتصال تمام نشده');
    setError(null);
    seenItem.current = null;
    toastedItem.current = null;
    setSnap(null);

    if (transport === 'local') {
      if (mode === 'duel') return setError('دوئل نیاز به سرور دارد (دو گوشی) — فعلاً تک‌نفره');
      const m = localCreateMatch(candidate, 'solo', false, Date.now(), family);
      localAddPlayer(m, n, false, Date.now());
      localMatch.current = m;
      setMatchId('local-' + m.id);
      setScreen('game');
      return;
    }

    try {
      const res = await post<{ matchId?: string; error?: string }>('/api/pilot/queue', {
        player: n,
        candidate,
        mode,
        inject,
        family,
      });
      if (res.error || !res.matchId)
        return setError(res.error === 'already_in_match' ? 'قبلاً در مسابقه‌ای' : 'خطا در شروع');
      setMatchId(res.matchId);
      setScreen('game');
    } catch {
      setError('سرور در دسترس نیست');
    }
  }, [name, candidate, mode, inject, family, transport]);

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
    setToast(null);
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
          {fa(Math.round(r.durationMs / 1000))} ثانیه · {FAMILY_LABELS[snap.family]}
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
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center gap-4 p-6" dir="rtl">
        <div className="text-2xl font-black text-emerald-400">پایلوت تحقیق — فاز ۴</div>
        <div className="text-gray-400 text-sm max-w-md text-center">تستِ موتورِ مسابقه (بدون پول).</div>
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
              {c === 'A' ? 'A — ۴ اسپرینت (~۸۸ ث)' : 'B — ۳ اسپرینت (~۶۹ ث)'}
            </button>
          ))}
        </div>

        {/* content family picker */}
        <div className="flex flex-wrap gap-2 justify-center max-w-md">
          {(['random', ...FAMILY_IDS] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFamily(f as FamilyId | 'random')}
              className={`px-3 py-2 rounded-lg border text-xs ${
                family === f ? 'border-emerald-500 bg-emerald-500/10 text-emerald-300' : 'border-gray-800 text-gray-400'
              }`}
            >
              {f === 'random' ? '🎲 تصادفی' : FAMILY_LABELS[f as FamilyId]}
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
              {m === 'solo' ? 'تک‌نفره' : 'دوئل (دو نفره)'}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-sm text-gray-400 cursor-pointer">
          <input type="checkbox" checked={inject} onChange={(e) => setInject(e.target.checked)} />
          تزریق تأخیر شبکه (تست عدالت E3)
        </label>

        {error && <div className="text-red-400 text-sm">{error}</div>}

        <button
          onClick={start}
          disabled={transport === 'unknown'}
          className="bg-emerald-600 hover:bg-emerald-500 px-10 py-4 rounded-xl font-bold text-lg disabled:opacity-40"
        >
          {transport === 'unknown' ? 'صبر…' : 'شروع'}
        </button>
        <button onClick={() => onNavigate('/')} className="text-gray-600 text-xs mt-2">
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
          کاندیدای {snap.candidate} · {FAMILY_LABELS[snap.family]}
        </div>
        <div className="animate-pulse text-4xl">⚔️</div>
        <button onClick={leave} className="text-red-400 text-sm mt-6">
          انصراف
        </button>
      </div>
    );
  }

  // ---------- sprint result break ----------
  if (snap.phase === 'sprint_result' && snap.sprintResult) {
    const r = snap.sprintResult;
    const pct = Math.max(0, Math.min(100, (r.remainingMs / SPRINT_RESULT_MS) * 100));
    const winnerLine =
      snap.mode === 'solo'
        ? `امتیاز این اسپرینت: ${signed(r.deltas[name] ?? 0)}`
        : r.winner === 0
          ? 'اسپرینت مساوی شد'
          : r.winner === snap.mySign
            ? '🎉 برندهٔ اسپرینت: تو'
            : 'برندهٔ اسپرینت: حریف';
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center gap-5 p-6" dir="rtl">
        <div className="text-sm text-gray-500">{FAMILY_LABELS[snap.family]}</div>
        <div className="text-3xl font-black">پایان اسپرینت {fa(r.sprint)}</div>
        <div className="bg-gray-900 rounded-2xl p-5 min-w-64">
          {Object.entries(r.deltas).map(([p, d]) => (
            <div key={p} className="flex justify-between py-2 border-b border-gray-800 last:border-0 gap-8">
              <span className={p === name ? 'text-emerald-400 font-bold' : ''}>{p}</span>
              <span className="font-bold">{signed(d)} {r.scores[p] !== undefined && <span className="text-gray-500 font-normal">({fa(r.scores[p])})</span>}</span>
            </div>
          ))}
        </div>
        <div className={`text-xl font-black ${winnerLine.includes('تو') ? 'text-emerald-400' : 'text-gray-300'}`}>
          {winnerLine}
        </div>
        {r.nextRule && (
          <div className="bg-emerald-950/60 border border-emerald-800 rounded-xl px-4 py-3 text-center max-w-sm">
            <div className="text-xs text-emerald-400 mb-1">قانون اسپرینت بعد</div>
            <div className="font-bold text-emerald-100">{r.nextRule}</div>
          </div>
        )}
        <div className="w-56 h-2 bg-gray-800 rounded-full overflow-hidden">
          <div className="h-full bg-emerald-500 transition-all duration-150" style={{ width: `${pct}%` }} />
        </div>
        <button onClick={leave} className="text-gray-600 text-xs mt-4">
          خروج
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
  const sprintsDone = snap.phase === 'golden' ? snap.sprints : Math.floor(snap.itemIdx / (snap.totalItems / snap.sprints));

  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center p-4 gap-3" dir="rtl">
      {/* header: sprint segments + scores */}
      <div className="w-full max-w-lg flex justify-between items-center text-sm text-gray-400">
        <div className="flex gap-1 items-center">
          {Array.from({ length: snap.sprints }).map((_, i) => (
            <span
              key={i}
              className={`w-6 h-1.5 rounded-full ${i < sprintsDone ? 'bg-emerald-500' : 'bg-gray-800'}`}
            />
          ))}
          <span className="mr-2">
            {snap.phase === 'golden' ? '🔥 طلایی' : `اسپرینت ${fa(Math.min(snap.sprints, Math.floor(snap.itemIdx / (snap.totalItems / snap.sprints)) + 1))} از ${fa(snap.sprints)}`}
          </span>
        </div>
        <span className="font-bold text-white text-base">
          {fa(snap.myScore)}
          {snap.mode === 'duel' && oppName ? ` — ${fa(snap.scores[oppName])}` : ''}
        </span>
      </div>

      {/* live competition: marks */}
      {snap.mode === 'duel' && (
        <div className="w-full max-w-lg flex flex-col gap-1 text-xs">
          {[name, oppName].filter(Boolean).map((p) => (
            <div key={p} className="flex justify-between items-center bg-gray-900/70 rounded-lg px-3 py-1.5">
              <span className={p === name ? 'text-emerald-400 font-bold' : 'text-gray-400'}>{p}</span>
              <span className="tracking-widest">
                {(snap.marks[p] ?? []).map((mk, i) => (
                  <span
                    key={i}
                    className={
                      mk === '✓' ? 'text-emerald-400' : mk === '✗' ? 'text-rose-400' : 'text-amber-400'
                    }
                  >
                    {mk}{' '}
                  </span>
                ))}
                {(snap.marks[p] ?? []).length === 0 && <span className="text-gray-700">—</span>}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* rule (living rule) */}
      {snap.ruleVisible ? (
        <div className="w-full max-w-lg bg-emerald-950/60 border border-emerald-800 rounded-2xl p-3 text-center">
          <div className="text-xs text-emerald-400 mb-1">قانون این اسپرینت</div>
          <div className="text-lg font-black text-emerald-100">{snap.ruleText}</div>
        </div>
      ) : (
        <div className="w-full max-w-lg bg-gray-900/60 border border-dashed border-gray-700 rounded-2xl p-3 text-center">
          <div className="text-sm font-bold text-gray-400">قانون پنهان است — به یاد بیاور 👻</div>
        </div>
      )}

      {/* item */}
      <div className="w-full max-w-lg bg-gray-900 rounded-3xl py-8 flex flex-col items-center gap-3 relative">
        {snap.payload ? (
          <PayloadView payload={snap.payload} />
        ) : (
          <div className="text-7xl font-black text-gray-700">…</div>
        )}
        <div className="text-xs text-gray-500">
          {snap.itemId !== null && !snap.answered
            ? `آیتم ${fa(snap.itemIdx + 1)} از ${fa(snap.totalItems)}`
            : snap.answered
              ? snap.mode === 'duel' && snap.waitingForOpponent
                ? 'منتظر پاسخ حریف…'
                : 'پاسخ ثبت شد'
              : ''}
        </div>
        <div className="w-4/5 h-2 bg-gray-800 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-150 ${pct > 30 ? 'bg-emerald-500' : 'bg-red-500'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        {/* announce toast */}
        {toast && (
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-amber-500 text-black font-black px-4 py-1.5 rounded-full text-sm shadow-lg animate-pulse">
            {toast}
          </div>
        )}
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
