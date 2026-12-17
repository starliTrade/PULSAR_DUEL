/**
 * Pilot item generation — server-owned rules and answers (rule 4: the server
 * owns the match, the items and the answers; the browser never computes
 * correctness).
 *
 * Living-rule family (AC-001 direction): each match picks one family and one
 * predicate; BOTH players receive the identical item sequence.
 */

export type Item = { id: number; token: string; correct: boolean };
export type Rule = { family: string; text: string; check: (token: string) => boolean };

const SHAPES = ['■', '●', '▲', '◆'];
const ARROWS = ['↑', '→', '↓', '←'];

function numbersRule(): Rule {
  const even = Math.random() < 0.5;
  return even
    ? { family: 'numbers', text: 'عدد زوج است', check: (t) => Number(t) % 2 === 0 }
    : { family: 'numbers', text: 'عدد بزرگ‌تر از ۵ است', check: (t) => Number(t) > 5 };
}

function shapesRule(): Rule {
  const target = SHAPES[Math.floor(Math.random() * SHAPES.length)];
  const label: Record<string, string> = {
    '■': 'مربع', '●': 'دایره', '▲': 'مثلث', '◆': 'لوزی',
  };
  return { family: 'shapes', text: `شکل ${label[target]} است`, check: (t) => t === target };
}

function arrowsRule(): Rule {
  const target = ARROWS[Math.floor(Math.random() * ARROWS.length)];
  const label: Record<string, string> = { '↑': 'بالا', '→': 'راست', '↓': 'پایین', '←': 'چپ' };
  return { family: 'arrows', text: `جهت ${label[target]} است`, check: (t) => t === target };
}

function tokenFor(rule: Rule, wantCorrect: boolean): string {
  const pool =
    rule.family === 'numbers'
      ? Array.from({ length: 12 }, (_, i) => String(i + 1))
      : rule.family === 'shapes'
        ? SHAPES
        : ARROWS;
  // Draw until the predicate matches what we want (pools are small & dense).
  for (let i = 0; i < 200; i++) {
    const t = pool[Math.floor(Math.random() * pool.length)];
    if (rule.check(t) === wantCorrect) return t;
  }
  return pool[0];
}

/** Build a balanced (~50/50) item sequence — under a given rule (golden round
 * reuses the match rule with FRESH items) or a new random one. */
export function makeRuleAndItems(count: number, existingRule?: Rule): { rule: Rule; items: Item[] } {
  const rules = [numbersRule, shapesRule, arrowsRule];
  const rule = existingRule ?? rules[Math.floor(Math.random() * rules.length)]();
  const items: Item[] = [];
  for (let i = 0; i < count; i++) {
    const wantCorrect = i % 2 === 0 ? Math.random() < 0.5 : !(items[i - 1].correct ? Math.random() < 0.75 : Math.random() < 0.25);
    items.push({ id: i, token: tokenFor(rule, wantCorrect), correct: rule.check(tokenFor(rule, wantCorrect)) });
  }
  // Recompute correctness from the rule itself — never trust generation flow.
  for (const it of items) it.correct = rule.check(it.token);
  // Balance pass: flip target count toward 50/50 by regenerating tokens.
  let positives = items.filter((i) => i.correct).length;
  for (const it of items) {
    if (positives > Math.ceil(count / 2) && it.correct) {
      const t = tokenFor(rule, false);
      it.token = t; it.correct = rule.check(t); positives--;
    } else if (positives < Math.floor(count / 2) && !it.correct) {
      const t = tokenFor(rule, true);
      it.token = t; it.correct = rule.check(t); positives++;
    }
  }
  return { rule, items };
}
