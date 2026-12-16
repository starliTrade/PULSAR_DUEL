/**
 * Home / RTL smoke tests — the Persian-first contract.
 *
 * These pin the two things that break silently in an RTL product:
 * 1. document direction flips with the language (fa → rtl),
 * 2. the hero actually renders Persian copy, not an English fallback.
 */

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../App';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.lang = 'en';
  document.documentElement.dir = 'ltr';
  document.documentElement.classList.remove('rtl');
});

describe('App / HomePage', () => {
  it('renders in Persian with RTL direction when fa is stored', async () => {
    localStorage.setItem('spark_lang', 'fa');
    render(<App />);

    expect(document.documentElement.lang).toBe('fa');
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.classList.contains('rtl')).toBe(true);

    // Hero heading is genuinely Persian.
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('تصمیم');
    // Brand text stays Latin and LTR-protected even in RTL (brand-logo CSS).
    expect(await screen.findByText('SPARK DUEL')).toBeTruthy();
    // Provisional format chips come from RD-001, not hardcoded English.
    // Digits stay Latin in all languages (consistent with addresses/scores).
    expect(screen.getByText('3 اسپرینت')).toBeTruthy();
    expect(screen.getByText('برد با اختلاف ۲')).toBeTruthy();
    expect(screen.getByText('راند طلایی در مساوی')).toBeTruthy();
  });

  it('falls back to English cleanly for an en browser', async () => {
    render(<App />);

    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
      'Who decides better?',
    );
    expect(await screen.findByText('SPARK DUEL')).toBeTruthy();
  });

  it('the arena CTA is an honest placeholder — no fake lobby', async () => {
    localStorage.setItem('spark_lang', 'fa');
    render(<App />);

    const cta = screen.getByRole('button', { name: /ورود به میدان/ });
    cta.click();
    expect(await screen.findByRole('status')).toBeTruthy();
  });
});
