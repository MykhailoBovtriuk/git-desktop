// @vitest-environment jsdom
import { fireEvent, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useShortcut } from '../../src/hooks/use-shortcut';

afterEach(() => vi.unstubAllGlobals());

const press = (platform: string, init: KeyboardEventInit) => {
  vi.stubGlobal('electronAPI', { platform });
  const handler = vi.fn();
  const { unmount } = renderHook(() => useShortcut({ key: 's', mod: 'cmd-or-ctrl' }, handler));
  fireEvent.keyDown(window, init);
  unmount();
  return handler.mock.calls.length;
};

it.each([
  ['Cmd+S on macOS', 'darwin', { key: 's', code: 'KeyS', metaKey: true }, 1],
  ['Ctrl+S on Windows', 'win32', { key: 's', code: 'KeyS', ctrlKey: true }, 1],
  ['Cmd+S on a Ukrainian layout', 'darwin', { key: 'і', code: 'KeyS', metaKey: true }, 1],
  ['Ctrl+S on a Ukrainian layout', 'win32', { key: 'і', code: 'KeyS', ctrlKey: true }, 1],
  ['S with Caps Lock', 'win32', { key: 'S', code: 'KeyS', ctrlKey: true }, 1],
  ['the S position on Dvorak, which is O', 'win32', { key: 'o', code: 'KeyS', ctrlKey: true }, 0],
  ['Ctrl+S on macOS', 'darwin', { key: 's', code: 'KeyS', ctrlKey: true }, 0],
  ['Cmd+Shift+S', 'darwin', { key: 's', code: 'KeyS', metaKey: true, shiftKey: true }, 0],
])('%s', (_name, platform, init, calls) => {
  expect(press(platform, init)).toBe(calls);
});
