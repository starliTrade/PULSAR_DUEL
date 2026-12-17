/**
 * فاز ۳ برنامه — شبیه‌سازی پارامتری مسابقه (E2 در RD-001)
 *
 * اجرا:  npx tsx scripts/simulate-match.ts
 * خروجی: docs/research/phase3-sim-results.json + خلاصه در stdout
 *
 * مدل (RD-004 §۱ — محدودیت‌هایش صادقانه ثبت شده):
 *  - هر بازیکن: مهارت p (دقتِ درون‌آیتمی) ~ N(μ,σ) بریده‌شده در [0.05,0.95]
 *  - هر آیتم: پاسخِ درست ⟺ U<p و RT≤بودجه (RT ~ LogNormal(650ms, 0.45))
 *  - امتیازِ آیتم: +۱ فقط درستِ A / −۱ فقط درستِ B / ۰ بقیه
 *  - مقررات: P1 اسپرینت × P3 آیتم؛ بدونِ پایانِ زودهنگام؛ اختلاف≥m → برنده
 *  - طلایی: اگر |diff|<m → K=round(G/1.5) آیتم تا سقف؛ |diff|≥1 در سقف → برنده؛ وگرنه بازگشتِ سهم
 *  - حساسیتِ تأخیر (S5): همان مسابقه با بودجهٔ A منهای 300ms (جفت‌شده با همان تصادفی‌ها)
 *  - چرخهٔ هر آیتم = بودجه(B) + ۳۰۰ms شکاف → مدت = 11s سرپرستی + N×چرخه + (طلایی: K×چرخه+2)
 */

import { writeFileSync } from "node:fs";

// ---------- PRNG ----------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gaussFrom(u1: number, u2: number): number {
  return Math.sqrt(-2 * Math.log(u1 + 1e-12)) * Math.cos(2 * Math.PI * u2);
}

// ---------- ثابت‌های مدل ----------
const GAP = 0.3;            // ثانیه شکافِ بین آیتمها (ثابت)؛ چرخه = B/1000 + GAP
const OVERHEAD = 11;        // ثانیه سرپرستی (فرض)
const GOLDEN_ANNOUNCE = 2;  // ثانیه اعلام طلایی
const LAG_MS = 300;         // تأخیر مصنوعیِ سنجه S5
const RT_MEDIAN = 650;      // ms
const RT_SIGMA = 0.45;
const N_GRID = 4000;        // مسابقه در هر سلولِ مرحله A
const N_REFINE = 15000;     // مسابقه در مرحله B/C

type Scenario = { name: string; muA: number; muB: number; sigma: number };
const SCENARIOS: Record<string, Scenario> = {
  main:    { name: "main (μ.65 σ.10)", muA: 0.65, muB: 0.65, sigma: 0.10 },
  tight:   { name: "tight (σ.08)",      muA: 0.65, muB: 0.65, sigma: 0.08 },
  wide:    { name: "wide (σ.18)",       muA: 0.65, muB: 0.65, sigma: 0.18 },
  mismatch:{ name: "mismatch (Δμ.15)",  muA: 0.72, muB: 0.57, sigma: 0.08 },
};

type Params = { P1: number; P3: number; m: number; G: number; B: number; rtM?: number };

type MatchResult = {
  duration: number;
  decidedReg: boolean;
  golden: boolean;
  winner: number;        // 1 = A, -1 = B, 0 = بازگشت/تسویه
  upset: boolean;        // برنده، بازیکنِ ضعیف‌تر بود؟
  timeouts: number;      // تایم‌آوت در مقررات (از 2×N فرصت)
  diff: number;          // diff نهایی برای مقایسه‌ی جفتی
};

function playMatch(seed: number, sc: Scenario, p: Params, lagA: boolean): MatchResult {
  const rng = mulberry32(seed);
  const clip = (x: number) => Math.min(0.95, Math.max(0.05, x));
  const pA = clip(sc.muA + sc.sigma * gaussFrom(rng(), rng()));
  const pB = clip(sc.muB + sc.sigma * gaussFrom(rng(), rng()));
  const budgetA = lagA ? p.B - LAG_MS : p.B;

  let diff = 0;
  let timeouts = 0;
  const N = p.P1 * p.P3;
  const cycle = p.B / 1000 + GAP;
  const rtM = p.rtM ?? RT_MEDIAN;
  for (let i = 0; i < N; i++) {
    const uA = rng(), uB = rng();
    const rtA = rtM * Math.exp(RT_SIGMA * gaussFrom(rng(), rng()));
    const rtB = rtM * Math.exp(RT_SIGMA * gaussFrom(rng(), rng()));
    const okA = uA < pA && rtA <= budgetA;
    const okB = uB < pB && rtB <= p.B;
    if (rtA > budgetA) timeouts++;
    if (rtB > p.B) timeouts++;
    diff += (okA ? 1 : 0) - (okB ? 1 : 0);
  }
  const decidedReg = Math.abs(diff) >= p.m;
  let golden = false;
  if (!decidedReg) {
    golden = true;
    const K = Math.max(1, Math.round(p.G / cycle));
    for (let i = 0; i < K; i++) {
      const uA = rng(), uB = rng();
      const rtA = rtM * Math.exp(RT_SIGMA * gaussFrom(rng(), rng()));
      const rtB = rtM * Math.exp(RT_SIGMA * gaussFrom(rng(), rng()));
      const okA = uA < pA && rtA <= budgetA;
      const okB = uB < pB && rtB <= p.B;
      diff += (okA ? 1 : 0) - (okB ? 1 : 0);
    }
    // قاعده P8: اختلاف ≥1 در سقفِ طلایی → برنده؛ وگرنه تسویه
    if (Math.abs(diff) < 1) diff = 0; // نتیجه: تسویه
  }
  const winner = decidedReg || Math.abs(diff) >= 1 ? Math.sign(diff) : 0;
  const duration = OVERHEAD + N * cycle + (golden ? Math.max(1, Math.round(p.G / cycle)) * cycle + GOLDEN_ANNOUNCE : 0);
  const upset = winner !== 0 && (winner === 1 ? pA < pB : pB < pA);
  return { duration, decidedReg, golden, winner, upset, timeouts, diff };
}

// ---------- معیارها و امتیاز (RD-003 §1.4 — فقط سنجه‌های شبیه‌پذیر) ----------
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
function scoreOf(row: { p50: number; normal: number; goldenEntry: number; upset: number; timeout: number }): number {
  const u1 = row.p50 >= 45 && row.p50 <= 90 ? 1 : clamp01(1 - Math.abs(row.p50 < 45 ? 45 - row.p50 : row.p50 - 90) / 45);
  const u2 = clamp01(1 - Math.abs(row.normal - 0.75) / 0.75);
  const u3 = clamp01(1 - Math.abs(row.goldenEntry - 0.15) / 0.15);
  const u4 = clamp01(1 - Math.abs(row.upset - 0.35) / 0.35);
  const u6 = clamp01(1 - row.timeout);
  return (0.1 * u1 + 0.1 * u2 + 0.18 * u3 + 0.18 * u4 + 0.06 * u6) / 0.62;
}

type Row = {
  P1: number; P3: number; m: number; G: number; B: number; scenario: string;
  p50: number; normal: number; goldenEntry: number; refund: number; upset: number;
  timeout: number; shift: number; dScore: number; score: number; pass: boolean;
};

function percentile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

function runCell(sc: Scenario, p: Params, N: number, scenarioName: string): Row {
  const durs: number[] = [];
  let nReg = 0, nGold = 0, nRefund = 0, nUpset = 0, nDecided = 0;
  let to = 0, toOpp = 0, shift = 0, dSum = 0;
  const baseSeed0 = (p.P1 * 1e5 + p.P3 * 1e3 + p.m * 1e2 + p.G * 10 + p.B + scenarioName.charCodeAt(0) * 7) >>> 0;
  for (let i = 0; i < N; i++) {
    const seed = (baseSeed0 + i * 2654435761) >>> 0;
    const a = playMatch(seed, sc, p, false);
    const b = playMatch(seed, sc, p, true);
    durs.push(a.duration);
    if (a.decidedReg) nReg++;
    if (a.golden) nGold++;
    if (a.winner === 0) nRefund++;
    else { nDecided++; if (a.upset) nUpset++; }
    to += a.timeouts; toOpp += 2 * p.P1 * p.P3;
    if (a.winner !== b.winner) shift++;
    dSum += Math.abs(a.diff - b.diff);
  }
  durs.sort((x, y) => x - y);
  const row: Row = {
    P1: p.P1, P3: p.P3, m: p.m, G: p.G, B: p.B, scenario: scenarioName,
    p50: percentile(durs, 0.5),
    normal: nReg / N,
    goldenEntry: nGold / N,
    refund: nRefund / N,
    upset: nDecided ? nUpset / nDecided : 0,
    timeout: to / toOpp,
    shift: shift / N,
    dScore: dSum / N,
    score: 0, pass: false,
  };
  row.score = scoreOf(row);
  row.pass =
    row.p50 >= 45 && row.p50 <= 90 &&
    row.normal >= 0.65 && row.normal <= 0.85 &&
    row.goldenEntry <= 0.25 &&
    row.timeout < 0.12 &&
    row.shift < 0.03 &&
    row.dScore <= 0.5;
  return row;
}

// ---------- erf برای جدولِ تایم‌آوتِ تحلیلی ----------
function erf(x: number): number {
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}
const phi = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
const timeoutProb = (B: number) => 1 - phi(Math.log(B / RT_MEDIAN) / RT_SIGMA);

// ---------- اجرا ----------
function main() {
  const t0 = Date.now();

  // مرحله A — گرید کامل روی P1×P3×m×B با G=7 و سناریوی main
  const stageA: Row[] = [];
  for (const P1 of [2, 3, 4])
    for (const P3 of [6, 8, 10])
      for (const m of [1, 2, 3])
        for (const B of [1200, 1500, 1800, 2100])
          stageA.push(runCell(SCENARIOS.main, { P1, P3, m, G: 7, B }, N_GRID, "main"));

  const passers = stageA.filter((r) => r.pass).sort((a, b) => b.score - a.score);
  const ranked = [...stageA].sort((a, b) => b.score - a.score);

  // مرحله B — حساسیتِ توزیع مهارت روی ۱۰ کاندیدای برتر
  const top = ranked.slice(0, 10);
  const stageB: Row[] = [];
  for (const r of top)
    for (const key of ["tight", "wide", "mismatch"])
      stageB.push(runCell(SCENARIOS[key], { P1: r.P1, P3: r.P3, m: r.m, G: r.G, B: r.B }, N_REFINE, key));

  // مرحله C — حساسیتِ G روی ۳ کاندیدای برترِ اصلی
  const stageC: Row[] = [];
  for (const r of top.slice(0, 3))
    for (const G of [5, 7, 10])
      stageC.push(runCell(SCENARIOS.main, { P1: r.P1, P3: r.P3, m: r.m, G, B: r.B }, N_REFINE, "main"));

  // مرحله D — حساسیتِ توزیع مهارت روی خودِ پاس‌شده‌ها (تکمیل 3.4)
  const stageD: Row[] = [];
  for (const r of passers)
    for (const key of ["tight", "wide", "mismatch"])
      stageD.push(runCell(SCENARIOS[key], { P1: r.P1, P3: r.P3, m: r.m, G: r.G, B: r.B }, N_REFINE, key));

  // مرحله E — نگاشتِ بودجه × سرعتِ واقعیِ تصمیم (rtM) روی ۲ کاندیدای اصلی
  const stageE: Row[] = [];
  const main2 = passers.slice().sort((a, b) => b.score - a.score).slice(0, 2);
  for (const r of main2)
    for (const rtM of [500, 650, 800])
      for (const B of [1500, 1800, 2100]) {
        const row = runCell(SCENARIOS.main, { P1: r.P1, P3: r.P3, m: r.m, G: r.G, B, rtM }, N_REFINE, "main");
        (row as Row & { rtM: number }).rtM = rtM;
        stageE.push(row);
      }

  const budgetTable = [1200, 1500, 1800, 2100].map((B) => ({
    B,
    timeoutBase: +timeoutProb(B).toFixed(4),
    timeoutLag300: +timeoutProb(B - LAG_MS).toFixed(4),
  }));

  const out = {
    meta: {
      date: "2026-12-17",
      model: { GAP, OVERHEAD, GOLDEN_ANNOUNCE, LAG_MS, RT_MEDIAN, RT_SIGMA, N_GRID, N_REFINE },
      note: "S7/S8/S9/S10 در شبیه‌سازی نمی‌آیند (نوشته‌شده در RD-004 §2)",
      runtimeSec: +((Date.now() - t0) / 1000).toFixed(1),
    },
    budgetTable,
    stageA,
    stageB,
    stageC,
    stageD,
    stageE,
    passers: passers.map((r) => ({ ...r })),
    top10: ranked.slice(0, 10).map((r) => ({ ...r })),
  };
  writeFileSync("docs/research/phase3-sim-results.json", JSON.stringify(out, null, 1));

  // خلاصهٔ stdout
  const fmt = (r: Row) =>
    `P1=${r.P1} P3=${r.P3} m=${r.m} G=${r.G} B=${r.B} | p50=${r.p50}s نرمال=${(r.normal * 100).toFixed(0)}% طلایی=${(r.goldenEntry * 100).toFixed(0)}% ناعادلانه=${(r.upset * 100).toFixed(0)}% تایم‌آوت=${(r.timeout * 100).toFixed(1)}% جابجایی=${(r.shift * 100).toFixed(1)}% Δ=${r.dScore.toFixed(2)} | score=${r.score.toFixed(3)} ${r.pass ? "✅" : "❌"}`;
  console.log(`\n=== مرحله A: ${stageA.length} سلول | پاس‌شده‌ها: ${passers.length} | ${out.meta.runtimeSec}s ===`);
  console.log("--- ۱۰ برتر (مرحله A) ---");
  ranked.slice(0, 10).forEach((r, i) => console.log(`${i + 1}. ${fmt(r)}`));
  console.log("--- جدول تایم‌آوتِ تحلیلی (بودجه / پایه / با 300ms تأخیر) ---");
  budgetTable.forEach((b) => console.log(`B=${b.B}ms → پایه ${(b.timeoutBase * 100).toFixed(1)}% | لگ300 ${(b.timeoutLag300 * 100).toFixed(1)}%`));
  console.log("--- حساسیتِ توزیع مهارت (مرحله B، ۱۰ کاندیدا × ۳ سناریو) ---");
  stageB.slice(0, 12).forEach((r) => console.log(`${r.scenario}: ${fmt(r)}`));
  console.log("--- حساسیتِ G (مرحله C) ---");
  stageC.forEach((r) => console.log(`G=${r.G}: ${fmt(r)}`));
  console.log("--- حساسیتِ توزیع مهارت روی پاس‌شده‌ها (مرحله D) ---");
  stageD.forEach((r) => console.log(`P1=${r.P1} P3=${r.P3} [${r.scenario}]: ${fmt(r)}`));
  console.log("--- نگاشتِ بودجه × RT (مرحله E) ---");
  stageE.forEach((r) => {
    const e = r as Row & { rtM: number };
    console.log(`P1=${e.P1} P3=${e.P3} rtM=${e.rtM} B=${e.B}: shift=${(e.shift * 100).toFixed(1)}% timeout=${(e.timeout * 100).toFixed(1)}% p50=${e.p50}s ${e.pass ? "✅" : "❌"}`);
  });
  console.log(`\nخروجی: docs/research/phase3-sim-results.json`);
}

main();
