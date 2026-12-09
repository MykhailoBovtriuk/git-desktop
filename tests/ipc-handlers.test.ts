import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { registerIpcHandlers } from '../electron/ipc-handlers';
import { wrap } from '../electron/ipc/wrap';
import { ipcMain } from 'electron';

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() },
  dialog: { showOpenDialog: vi.fn() },
}));

describe('wrap', () => {
  it('resolves to a data envelope on success', async () => {
    const result = await wrap(() => Promise.resolve(42));
    expect(result).toEqual({ data: 42 });
  });

  it('converts promise rejections into the error envelope', async () => {
    const result = await wrap(() => Promise.reject(new Error('boom')));
    expect(result).toEqual({ error: 'boom' });
  });

  it('converts synchronous throws into the error envelope', async () => {
    const result = await wrap(() => {
      throw new Error('Invalid argument: hash must be a commit hash');
    });
    expect(result).toEqual({ error: 'Invalid argument: hash must be a commit hash' });
  });

  it('stringifies non-Error throws instead of returning undefined error', async () => {
    const result = await wrap(() => Promise.reject('raw string failure'));
    expect(result).toEqual({ error: 'raw string failure' });
  });
});

describe('registered IPC channels', () => {
  const registered = () => {
    registerIpcHandlers();
    const handle = ipcMain.handle as unknown as ReturnType<typeof vi.fn>;
    return [...new Set(handle.mock.calls.map(c => c[0] as string))].sort();
  };

  const PUSH_EVENTS = new Set([
    'account:changed',
    'app:update-progress',
    'log:entry',
    'term:data',
    'term:exit',
    'repo:changed',
  ]);

  const channelsInFiles = (...relPaths: string[]) => {
    const found = relPaths.flatMap(relPath => {
      const src = fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf-8');
      return [...src.matchAll(/'((?:git|app|shell|window|account|log|term|repo):[a-z-]+)'/g)].map(
        m => m[1],
      );
    });
    return [...new Set(found)].filter(c => !PUSH_EVENTS.has(c)).sort();
  };

  it('lets the banner conclude an operation with no files left', async () => {
    registerIpcHandlers();
    const handle = ipcMain.handle as unknown as ReturnType<typeof vi.fn>;
    const conclude = handle.mock.calls.find(c => c[0] === 'git:conclude-conflict')![1];
    const result = await conclude({}, 'cherry-pick', [], null);
    expect(String(result?.error ?? '')).not.toMatch(/Invalid argument/);
  });

  it('registers the rebase lifecycle channels', () => {
    const channels = registered();
    expect(channels).toContain('git:is-rebasing');
    expect(channels).toContain('git:abort-rebase');
    expect(channels).toContain('git:continue-rebase');
  });

  it('main-process handlers, preload allowlist and renderer api stay in sync', () => {
    const channels = registered();
    expect(channels.length).toBeGreaterThan(0);
    expect(channelsInFiles('electron/preload.ts')).toEqual(channels);
    expect(
      channelsInFiles(
        'src/api/git-api.ts',
        'src/api/app-api.ts',
        'src/api/account-api.ts',
        'src/api/update-api.ts',
        'src/api/log-api.ts',
        'src/api/terminal-api.ts',
      ),
    ).toEqual(channels);
  });
});
