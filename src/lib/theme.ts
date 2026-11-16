/**
 * Light and dark themes. The choice is kept in this browser's localStorage under
 * THEME_KEY ('light' or 'dark'); with no stored choice the device setting decides.
 * It never leaves the device, so it is not a cookie and is not sent to the server.
 */
export type Theme = 'light' | 'dark';
export type ThemeChoice = Theme | 'system';

export const THEME_KEY = 'theme';

/**
 * Runs in <head> before the page paints, so there is no flash of the wrong theme.
 * Also follows the device setting live while no explicit choice is stored.
 */
export const THEME_SCRIPT = `(function(){var d=document.documentElement,m=window.matchMedia('(prefers-color-scheme: light)');function s(){try{return localStorage.getItem('${THEME_KEY}')}catch(e){return null}}function a(){var t=s();if(t!=='light'&&t!=='dark')t=m.matches?'light':'dark';d.setAttribute('data-theme',t)}a();m.addEventListener('change',function(){var t=s();if(t!=='light'&&t!=='dark')a()})})();`;

export function readThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function currentTheme(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

/** Applies and remembers a choice; 'system' forgets it and follows the device again. */
export function applyThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    // storage blocked (private mode, policy): the theme still changes for this page view
  }
  const theme: Theme = choice === 'system' ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : choice;
  document.documentElement.setAttribute('data-theme', theme);
  window.dispatchEvent(new Event('themechange'));
}
