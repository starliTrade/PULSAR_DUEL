/**
 * Content engine — 5 challenge families with escalating difficulty.
 *
 * Owner decisions (17/12): path A (fix the skeleton) with ALL FIVE families:
 *   sequence — pattern completion (no flip; level 3 = harder patterns)
 *   direction — word vs arrow (Stroop-like, NO colors → colorblind-safe)
 *   memory — rule preview then hidden
 *   math — mental arithmetic under a predicate
 *   logic — compound predicates (and/or)
 *
 * Escalation: sprint s uses level = min(s, 3):
 *   L1 simple → L2 compound/hidden → L3 hardest + mid-sprint flip
 *   (flip = rule negation at item 5 of sprint 3+, announced via toast;
 *    sequence is exempt — it gets harder patterns instead)
 *
 * Difficulty comes from cognitive load and rule changes (rule 3) — never
 * from finger speed. Items are balanced ~50/50 correct per sprint.
 */

export type FamilyId = 'sequence' | 'direction' | 'memory' | 'math' | 'logic';

export const FAMILY_IDS: FamilyId[] = ['sequence', 'direction', 'memory', 'math', 'logic'];

export const FAMILY_LABELS: Record<FamilyId, string> = {
  sequence: 'الگو و دنباله',
  direction: 'کلمه و جهت',
  memory: 'حافظهٔ قاعده',
  math: 'ریاضی ذهنی',
  logic: 'قاعدهٔ ترکیبی',
};

export type Payload =
  | { kind: 'sequence'; terms: string[]; candidate: string }
  | { kind: 'pair'; word: string; arrow: string }
  | { kind: 'expr'; expr: string }
  | { kind: 'num'; num: string };

export type Item = {
  id: number;
  family: FamilyId;
  payload: Payload;
  correct: boolean;
  ruleText: string;
  ruleVisible: boolean;
  announce?: string;
};

const randInt = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];

const DIRS = [
  { arrow: '↑', word: 'بالا' },
  { arrow: '→', word: 'راست' },
  { arrow: '↓', word: 'پایین' },
  { arrow: '←', word: 'چپ' },
] as const;

const faNum = (n: number | string): string =>
  String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

/** «… باشد» → «… نباشد» (the flip negation). */
const negate = (base: string): string => base.replace(/باشد$/, 'نباشد');

type Pred = { eval: (n: number) => boolean; base: string };

function predFor(family: 'memory' | 'logic' | 'math', level: number): Pred {
  if (family === 'math') {
    return Math.random() < 0.5
      ? { eval: (n) => n % 2 === 0, base: 'حاصل زوج باشد' }
      : { eval: (n) => n > 10, base: 'حاصل بزرگ‌تر از ۱۰ باشد' };
  }
  if (family === 'memory') {
    if (level >= 3) {
      const x = pick([3, 5, 7]);
      return { eval: (n) => n % 2 === 0 && n > x, base: `زوج و بزرگ‌تر از ${faNum(x)} باشد` };
    }
    return Math.random() < 0.5
      ? { eval: (n) => n % 2 === 0, base: 'عدد زوج باشد' }
      : { eval: (n) => n > 5, base: 'عدد بزرگ‌تر از ۵ باشد' };
  }
  // logic
  if (level === 1) {
    return Math.random() < 0.5
      ? { eval: (n) => n % 2 === 0, base: 'عدد زوج باشد' }
      : { eval: (n) => n > 5, base: 'عدد بزرگ‌تر از ۵ باشد' };
  }
  if (level === 2) {
    const x = pick([3, 5, 7]);
    return { eval: (n) => n % 2 === 0 && n > x, base: `زوج و بزرگ‌تر از ${faNum(x)} باشد` };
  }
  const x = pick([3, 5]);
  return { eval: (n) => n % 2 === 0 || n > x, base: `زوج یا بزرگ‌تر از ${faNum(x)} باشد` };
}

type Gen = {
  family: FamilyId;
  level: number;
  flip: boolean;
  wantCorrect: boolean;
  indexInSprint: number;
};

function makeSequence(level: number, wantCorrect: boolean, id: number): Item {
  let terms: number[];
  let next: number;
  if (level === 1) {
    const start = randInt(2, 9);
    const mul = Math.random() < 0.5;
    const k = mul ? randInt(2, 3) : randInt(2, 6);
    terms = [start];
    for (let i = 1; i < 4; i++) terms.push(mul ? terms[i - 1] * k : terms[i - 1] + k);
    next = mul ? terms[3] * k : terms[3] + k;
  } else if (level === 2) {
    // +a, ×b, +a, ×b … → 5th term continues with +a
    const start = randInt(2, 6);
    const a = randInt(1, 5);
    const b = randInt(2, 3);
    terms = [start];
    for (let i = 1; i < 4; i++) terms.push(i % 2 === 1 ? terms[i - 1] + a : terms[i - 1] * b);
    next = terms[3] + a;
  } else {
    // ×k + c chain
    const start = randInt(2, 5);
    const k = randInt(2, 3);
    const c = randInt(1, 4);
    terms = [start];
    for (let i = 1; i < 4; i++) terms.push(terms[i - 1] * k + c);
    next = terms[3] * k + c;
  }
  let cand = next;
  if (!wantCorrect) {
    do {
      cand = next + randInt(1, 4) * (Math.random() < 0.5 ? 1 : -1);
    } while (cand === next || cand < 0);
  }
  return {
    id,
    family: 'sequence',
    payload: { kind: 'sequence', terms: terms.map(String), candidate: String(cand) },
    correct: wantCorrect,
    ruleText: 'ادامهٔ دنباله درست باشد',
    ruleVisible: true,
  };
}

function makeDirection(flip: boolean, wantCorrect: boolean, index: number, id: number): Item {
  const d = pick(DIRS);
  // Under a flipped rule the player must answer the OPPOSITE of raw match,
  // so pick the displayed pair that makes the FINAL answer equal wantCorrect.
  const desiredMatches = flip ? !wantCorrect : wantCorrect;
  const shown = desiredMatches ? d : pick(DIRS.filter((x) => x.arrow !== d.arrow));
  const displayedMatches = shown.arrow === d.arrow;
  const correct = flip ? !displayedMatches : displayedMatches;
  const base = 'جهت با کلمه یکی باشد';
  return {
    id,
    family: 'direction',
    payload: { kind: 'pair', word: d.word, arrow: shown.arrow },
    correct,
    ruleText: flip ? negate(base) : base,
    ruleVisible: true,
    ...(flip && index === 4 ? { announce: '⚡ قانون عوض شد!' } : {}),
  };
}

/** Generate a math expression whose value satisfies eff(value) === wantCorrect. */
function makeMath(level: number, flip: boolean, wantCorrect: boolean, index: number, id: number): Item {
  const pred = predFor('math', level);
  const eff = flip ? (n: number) => !pred.eval(n) : pred.eval;
  const ruleText = flip ? negate(pred.base) : pred.base;

  let expr = '';
  let truthValue = 0;
  let found = false;
  for (let t = 0; t < 80 && !found; t++) {
    let v: number;
    if (level === 1) {
      const a = randInt(2, 9);
      const b = randInt(2, 9);
      const sub = Math.random() < 0.4;
      v = sub ? a - b : a + b;
      expr = sub ? `${a} − ${b}` : `${a} + ${b}`;
    } else if (level === 2) {
      const a = randInt(2, 6);
      const b = randInt(2, 6);
      const c = randInt(1, Math.max(1, a * b - 1));
      v = a * b - c;
      expr = `${a} × ${b} − ${c}`;
    } else {
      const a = randInt(2, 7);
      const b = randInt(2, 7);
      const c = randInt(1, 6);
      v = (a + b) * c;
      expr = `(${a} + ${b}) × ${c}`;
    }
    truthValue = v;
    if (eff(v) === wantCorrect) found = true;
  }
  if (!found) {
    // Dense fallback: any small value with the right truth (displayed bare).
    for (let v = 0; v < 300 && !found; v++) {
      if (eff(v) === wantCorrect) {
        expr = String(v);
        truthValue = v;
        found = true;
      }
    }
  }
  return {
    id,
    family: 'math',
    payload: { kind: 'expr', expr },
    correct: eff(truthValue), // the rule's truth always wins over balance
    ruleText,
    ruleVisible: true,
    ...(flip && index === 4 ? { announce: '⚡ قانون عوض شد!' } : {}),
  };
}

function makePredicate(family: 'memory' | 'logic', level: number, flip: boolean, wantCorrect: boolean, index: number, id: number): Item {
  const pred = predFor(family, level);
  const eff = flip ? (n: number) => !pred.eval(n) : pred.eval;
  const ruleText = flip ? negate(pred.base) : pred.base;
  const pool: number[] = [];
  for (let n = 1; n <= 14; n++) if (eff(n) === wantCorrect) pool.push(n);
  const num = pool.length ? pick(pool) : wantCorrect ? '2' : '3';
  return {
    id,
    family,
    payload: { kind: 'num', num: String(num) },
    correct: eff(Number(num)), // the rule's truth always wins over balance
    ruleText,
    ruleVisible:
      family !== 'memory'
        ? true
        : level === 1
          ? true
          : level === 2
            ? index < 2
            : false,
    ...(flip && index === 4 ? { announce: '⚡ قانون عوض شد!' } : {}),
  };
}

function makeItem(g: Gen, id: number): Item {
  if (g.family === 'sequence') return makeSequence(g.level, g.wantCorrect, id);
  if (g.family === 'direction') return makeDirection(g.flip, g.wantCorrect, g.indexInSprint, id);
  if (g.family === 'math') return makeMath(g.level, g.flip, g.wantCorrect, g.indexInSprint, id);
  return makePredicate(g.family, g.level, g.flip, g.wantCorrect, g.indexInSprint, id);
}

/** Shuffled [4×true, 4×false] so every sprint is balanced. */
function balancePlan(n: number): boolean[] {
  const arr: boolean[] = [];
  for (let i = 0; i < n; i++) arr.push(i < Math.ceil(n / 2));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Build the full item plan for a match: regulation sprints (escalating
 * levels) + a hardest-level golden set. Flip fires at item 5 of every
 * level-3 sprint (except sequence).
 */
export function buildMatchItems(
  sprints: number,
  perSprint: number,
  goldenCount: number,
  familyOpt?: FamilyId | 'random',
): { family: FamilyId; items: Item[]; goldenItems: Item[] } {
  const family: FamilyId =
    familyOpt && familyOpt !== 'random' && FAMILY_IDS.includes(familyOpt)
      ? familyOpt
      : pick(FAMILY_IDS);

  const items: Item[] = [];
  let id = 0;
  for (let s = 1; s <= sprints; s++) {
    const level = Math.min(s, 3);
    const balance = balancePlan(perSprint);
    for (let i = 0; i < perSprint; i++) {
      const flip = level === 3 && i >= 4 && family !== 'sequence';
      items.push(
        makeItem({ family, level, flip, wantCorrect: balance[i], indexInSprint: i }, id++),
      );
    }
  }

  const gBalance = balancePlan(goldenCount);
  const goldenItems: Item[] = [];
  for (let i = 0; i < goldenCount; i++) {
    // Golden = hardest level, no flip (keep the climax clean).
    goldenItems.push(
      makeItem({ family, level: 3, flip: false, wantCorrect: gBalance[i], indexInSprint: i }, 1000 + i),
    );
  }

  return { family, items, goldenItems };
}
