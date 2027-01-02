import { useEffect, useState } from 'react';
import PortalIcon from './PortalIcon.jsx';

const preferenceKey = 'zppsu-theme';
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
let savedTheme;

try {
  const stored = window.localStorage.getItem(preferenceKey);
  if (stored === 'light' || stored === 'dark') savedTheme = stored;
} catch {
  // Private or restricted browsers can still switch themes for this visit.
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#19171a' : '#f6f2ef');
}

applyTheme(savedTheme || (systemTheme.matches ? 'dark' : 'light'));

export default function ThemeToggle() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme);

  useEffect(() => {
    function followSystem(event) {
      if (savedTheme) return;
      const nextTheme = event.matches ? 'dark' : 'light';
      applyTheme(nextTheme);
      setTheme(nextTheme);
    }

    systemTheme.addEventListener('change', followSystem);
    return () => systemTheme.removeEventListener('change', followSystem);
  }, []);

  function toggleTheme() {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    savedTheme = nextTheme;
    applyTheme(nextTheme);
    setTheme(nextTheme);
    try {
      window.localStorage.setItem(preferenceKey, nextTheme);
    } catch {
      // The current selection still applies until the next visit.
    }
  }

  return <button type="button" className="theme-toggle" role="switch" aria-checked={theme === 'dark'} onClick={toggleTheme}>
    <PortalIcon name={theme === 'dark' ? 'moon' : 'sun'} />
    <span>Dark mode</span>
    <span className="theme-toggle-track" aria-hidden="true" />
  </button>;
}
