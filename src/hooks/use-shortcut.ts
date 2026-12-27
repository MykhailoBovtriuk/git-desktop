import { useEffect, useRef } from 'react';
import { fromTerminal, isMac } from '../lib/keyboard';

interface Shortcut {
  key?: string;
  /** For keys whose `key` varies by layout (Backquote). */
  code?: string;
  /**
   * 'cmd-or-ctrl': Cmd on macOS, Ctrl elsewhere; on Windows/Linux it stands
   * aside inside a terminal, where Ctrl-letters belong to the shell.
   * 'ctrl': Ctrl on every platform (Ctrl+`, as in VS Code), terminal included.
   */
  mod: 'cmd-or-ctrl' | 'ctrl';
}

// On a Cyrillic layout the S key gives "і"; there the key's position decides. A
// Latin layout keeps its own letters: on AZERTY the A key has the code "KeyQ".
const isLetter = (e: KeyboardEvent, letter: string) =>
  /^[a-z]$/i.test(e.key)
    ? e.key.toLowerCase() === letter.toLowerCase()
    : e.code === `Key${letter.toUpperCase()}`;

export function useShortcut(shortcut: Shortcut, handler: () => void) {
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });
  const { key, code, mod } = shortcut;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.shiftKey || e.altKey) return;
      if (key !== undefined && !isLetter(e, key)) return;
      if (code !== undefined && e.code !== code) return;
      const pressed =
        mod === 'ctrl'
          ? e.ctrlKey && !e.metaKey
          : isMac()
            ? e.metaKey
            : e.ctrlKey && !fromTerminal(e);
      if (!pressed) return;
      e.preventDefault();
      handlerRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [key, code, mod]);
}
