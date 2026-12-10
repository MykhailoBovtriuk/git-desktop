import { app, shell } from 'electron';
import { handle, wrap, wrapLoggedFor, type WindowOptions, QUIET } from './wrap';
import { assertString } from '../ipc-validators';

/**
 * Everything the app may open. Compared by `URL.origin`, so lookalike hosts
 * never match.
 */
const EXTERNAL_PREFIXES = [
  'https://github.com/MykhailoBovtriuk/git-desktop',
  'https://github.com/sponsors/MykhailoBovtriuk',
];

const ALLOWED_ORIGINS = new Set(EXTERNAL_PREFIXES.map(p => new URL(p).origin));

export function isAllowedExternalUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (!ALLOWED_ORIGINS.has(url.origin)) return false;
  // Prefix match on the full URL would let "…/git-desktop.evil" through, so the
  // next character has to end the path segment.
  return EXTERNAL_PREFIXES.some(
    prefix =>
      url.href === prefix || url.href.startsWith(prefix + '/') || url.href.startsWith(prefix + '?'),
  );
}

export function registerAppHandlers(options: WindowOptions = {}) {
  handle('app:get-version', () => ({ data: app.getVersion() }));

  handle('shell:open-external', (_e, url: unknown) =>
    wrapLoggedFor(
      'ui-action',
      null,
      url,
      async () => {
        assertString(url, 'url');
        if (!isAllowedExternalUrl(url)) {
          throw new Error(`Blocked external URL: ${url}`);
        }
        await shell.openExternal(url);
      },
      QUIET,
    ),
  );

  // Windows/Linux draw the window controls with colours fixed at creation, so a
  // theme switch pushes new ones to the overlay.
  handle('window:set-titlebar-overlay', (_e, color: unknown, symbolColor: unknown) =>
    wrap(async () => {
      if (process.platform === 'darwin') return;
      assertString(color, 'color');
      assertString(symbolColor, 'symbolColor');
      const hex = /^#[0-9a-f]{6}$/i;
      if (!hex.test(color) || !hex.test(symbolColor)) {
        throw new Error('Invalid argument: colors must be #rrggbb');
      }
      const win = options.getWindow?.() ?? null;
      win?.setTitleBarOverlay?.({ color, symbolColor, height: 40 });
    }),
  );
}
