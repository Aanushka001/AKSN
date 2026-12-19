import { createContext, useContext, useEffect, useMemo, useState } from 'react';

// The user's choice ('light' | 'dark' | 'system') is kept in localStorage.
// index.html applies it before React starts, so the page never flashes the wrong theme.
const STORAGE_KEY = 'aksn-theme';
const ThemeContext = createContext(null);
const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

function readChoice() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

export function ThemeProvider({ children }) {
  const [choice, setChoice] = useState(readChoice);
  const [systemDark, setSystemDark] = useState(() => darkQuery().matches);

  // Follow the device setting live while the choice is 'system'.
  useEffect(() => {
    const query = darkQuery();
    const onChange = (event) => setSystemDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const theme = choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  const value = useMemo(
    () => ({
      theme, // what is shown: 'light' | 'dark'
      choice, // what the user picked: 'light' | 'dark' | 'system'
      setChoice(next) {
        setChoice(next);
        try {
          if (next === 'system') localStorage.removeItem(STORAGE_KEY);
          else localStorage.setItem(STORAGE_KEY, next);
        } catch {
          // Private mode: the choice lasts until the tab closes.
        }
      },
    }),
    [theme, choice],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
