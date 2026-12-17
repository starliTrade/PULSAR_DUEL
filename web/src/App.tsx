import React, { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { LanguageProvider } from './i18n/LanguageContext';
import { HomePage } from './pages/HomePage';
import { PilotPage } from './pilot/PilotPage';

/**
 * Spark Duel — app root.
 *
 * Routing is a single string state. Home is the product; /pilot is the
 * internal phase-4 research tool (docs/research/RD-005), no money.
 */
const routeFromLocation = (): string => {
  if (typeof window === 'undefined') return '/';
  // Hash route first: GitHub Pages has no rewrites, so the pilot lives at
  // …/PULSAR_DUEL/#/pilot in production and /pilot in dev.
  const hash = window.location.hash.replace(/^#/, '');
  if (hash.startsWith('/')) return hash;
  const p = window.location.pathname.replace(/\/+$/, '');
  return p.endsWith('/pilot') ? '/pilot' : '/';
};

const App: React.FC = () => {
  const [path, setPath] = useState(routeFromLocation);

  // Back/forward button support for the hash route.
  useEffect(() => {
    const onHash = () => setPath(routeFromLocation());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const onNavigate = useCallback((next: string) => {
    setPath(next);
    try {
      const base = window.location.pathname + window.location.search;
      window.history.replaceState(null, '', next === '/pilot' ? `${base}#/pilot` : base);
    } catch {
      /* file:// or sandboxed — ignore */
    }
  }, []);

  return (
    <LanguageProvider>
      {/* Honour the OS reduced-motion setting for motion/react animations
          (the CSS half lives in index.css). */}
      <MotionConfig reducedMotion="user">
        {path.endsWith('/pilot') ? (
          <PilotPage onNavigate={onNavigate} />
        ) : (
          <HomePage onNavigate={onNavigate} />
        )}
      </MotionConfig>
    </LanguageProvider>
  );
};

export default App;
