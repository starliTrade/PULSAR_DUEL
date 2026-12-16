/**
 * Spark Duel — Home (skeleton).
 *
 * Design base ported from PULSAR: cosmic canvas background, strict-LTR
 * header, Linear-style cards. Copy is new and honest: this is a preview
 * shell until the arena page ships — and the arena ships only after its
 * audit card is approved (docs/audit-protocol.md, rule 1).
 */

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Scale, Server, Sparkles, Swords, Timer, Zap } from 'lucide-react';
import { AppHeader } from '../components/AppHeader';
import { PulsarCosmicBackground } from '../components/PulsarCosmicBackground';
import { sounds } from '../lib/sound';
import { useLanguage } from '../i18n/LanguageContext';

interface HomePageProps {
  onNavigate: (path: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate }) => {
  const { t } = useLanguage();
  const [note, setNote] = useState<string | null>(null);

  const formatChips: Array<{ icon: React.ReactNode; label: string }> = [
    { icon: <Timer className="w-3.5 h-3.5" />, label: t('formatSprints').replace('{count}', '3') },
    { icon: <Scale className="w-3.5 h-3.5" />, label: t('formatWinMargin') },
    { icon: <Zap className="w-3.5 h-3.5" />, label: t('formatGoldenRound') },
  ];

  const pillars = [
    { icon: <Server className="w-4 h-4 text-sky-300" />, text: t('pillarServer') },
    { icon: <Scale className="w-4 h-4 text-emerald-300" />, text: t('pillarScore') },
    { icon: <Swords className="w-4 h-4 text-violet-300" />, text: t('pillarFresh') },
  ];

  return (
    <div className="min-h-screen bg-black relative overflow-x-hidden text-zinc-100 selection:bg-white/20">
      <PulsarCosmicBackground className="opacity-90" />
      <div className="absolute inset-0 bg-grid opacity-30 pointer-events-none" />

      <AppHeader onNavigate={onNavigate} maxWidthClass="max-w-md" />

      <main className="relative z-10 px-4 pt-8 pb-24 max-w-md mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="text-center"
        >
          <div className="badge-pill mb-3 inline-flex">
            <Sparkles className="w-3 h-3 text-sky-400" />
            <span className="text-[11px] text-zinc-300 font-medium tracking-tight">{t('heroBadge')}</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold text-white leading-tight tracking-tight">
            <span className="block">{t('heroTitleLine1')}</span>
            <span className="block text-zinc-400 font-normal text-lg sm:text-xl mt-1">
              {t('heroTitleLine2')}
            </span>
          </h1>

          <p className="text-xs text-zinc-400 mt-3 max-w-xs mx-auto leading-relaxed">
            {t('heroSubtitle')}
          </p>
        </motion.div>

        {/* Provisional match format — every number is a hypothesis pending RD-001 calibration */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.12 }}
          className="flex items-center justify-center gap-2 mt-5 flex-wrap"
        >
          {formatChips.map((chip) => (
            <span key={chip.label} className="badge-pill text-zinc-300">
              <span className="text-sky-400">{chip.icon}</span>
              {chip.label}
            </span>
          ))}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="mt-6 flex flex-col items-center gap-2.5"
        >
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              // Honest placeholder: the arena ships after its audit card is
              // approved — no fake lobby behind this button.
              setNote('Arena lands after the first challenge family is approved (see docs/audits/).');
            }}
            className="btn-primary h-11 px-6 text-[13px] inline-flex items-center gap-2"
          >
            {t('ctaEnterArena')}
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>
          {note && (
            <p className="text-[11px] text-zinc-500 max-w-xs text-center leading-relaxed" role="status">
              {note}
            </p>
          )}
        </motion.div>

        {/* Pillars — the product promise, stated plainly */}
          <div className="mt-8 space-y-2.5">
          {pillars.map((p, i) => (
            <motion.div
              key={p.text}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.28 + i * 0.07 }}
              className="linear-card rounded-2xl p-3.5 flex items-start gap-3"
            >
              <div className="shrink-0 w-8 h-8 rounded-xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mt-0.5">
                {p.icon}
              </div>
              <p className="text-[13px] font-bold text-white leading-snug text-right">{p.text}</p>
            </motion.div>
          ))}
        </div>

        <p className="text-[11px] text-zinc-600 text-center mt-8">{t('footerBeta')}</p>
      </main>
    </div>
  );
};
