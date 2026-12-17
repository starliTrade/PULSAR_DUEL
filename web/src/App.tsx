import React, { useCallback, useState } from 'react';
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
const App: React.FC = () => {
  const [path, setPath] = useState(() => {
    if (typeof window === 'undefined') return '/';
    const p = window.location.pathname.replace(/\/+$/, '');
    return p.endsWith('/pilot') ? '/pilot' : '/';
  });

  const onNavigate = useCallback((next: string) => {
    setPath(next);
    try {
      window.history.replaceState(null, '', next);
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
