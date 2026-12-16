import React, { useCallback, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { LanguageProvider } from './i18n/LanguageContext';
import { HomePage } from './pages/HomePage';

/**
 * Spark Duel — app root.
 *
 * Routing is a single string state for now: the skeleton ships Home only.
 * Pages arrive one by one, each behind an approved audit card.
 */
const App: React.FC = () => {
  const [path, setPath] = useState('/');

  const onNavigate = useCallback((next: string) => {
    setPath(next);
  }, []);

  // path is reserved for upcoming pages; Home renders until the arena ships.
  void path;

  return (
    <LanguageProvider>
      {/* Honour the OS reduced-motion setting for motion/react animations
          (the CSS half lives in index.css). */}
      <MotionConfig reducedMotion="user">
        <HomePage onNavigate={onNavigate} />
      </MotionConfig>
    </LanguageProvider>
  );
};

export default App;
