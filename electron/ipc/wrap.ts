import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import type { IpcResult, LogOp } from '../../src/types';
import type { IpcChannel, IpcContract } from '../../src/ipc-contract';
import { logged, logIdOf, type LoggedOptions } from '../log/git-logger';
import { isRepoPath } from '../ipc-validators';
import type { ExclusiveOptions, GitContext } from '../git/context';

export const QUIET: LoggedOptions = { quiet: true };

/** What reaches the renderer: a handler that returns nothing answers null. */
export type Settled<T> = [T] extends [void] ? null : T;

/**
 * Arguments come from the renderer, so they are unknown until a validator says otherwise;
 * the result must be what the contract promises the renderer.
 */
export function handle<C extends IpcChannel>(
  channel: C,
  listener: (
    event: IpcMainInvokeEvent,
    ...args: unknown[]
  ) => IpcResult<IpcContract[C]> | Promise<IpcResult<IpcContract[C]>>,
): void {
  ipcMain.handle(channel, listener);
}

export function wrap<T>(fn: () => T | Promise<T>): Promise<IpcResult<Settled<T>>> {
  return Promise.resolve()
    .then(fn)
    .then(data => ({ data: (data ?? null) as Settled<T> }))
    .catch((err: unknown) => {
      const logId = logIdOf(err);
      return {
        error: err instanceof Error ? err.message : String(err),
        ...(logId ? { logId } : {}),
      };
    });
}

export function detailOf(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const line = value.split('\n', 1)[0].trim();
  return line ? line.slice(0, 200) : undefined;
}

export function wrapLogged<T>(
  op: LogOp,
  repo: { getRepoPath(): string | null },
  detail: unknown,
  fn: () => Promise<T>,
  options?: LoggedOptions,
): Promise<IpcResult<Settled<T>>> {
  return wrap(() => logged(op, repo.getRepoPath(), detailOf(detail), fn, options));
}

/** For operations that write the index; `fn` must use the context it is given. */
export function wrapWrite<T>(
  op: LogOp,
  ctx: GitContext,
  detail: unknown,
  fn: (repo: GitContext) => Promise<T>,
  options?: ExclusiveOptions,
): Promise<IpcResult<Settled<T>>> {
  return wrapLogged(op, ctx, detail, () => ctx.exclusive(fn, options));
}

export function wrapRead<T>(
  repo: { getRepoPath(): string | null },
  detail: unknown,
  fn: () => Promise<T>,
): Promise<IpcResult<Settled<T>>> {
  return wrapLogged('refresh', repo, detail, fn, QUIET);
}

export function wrapLoggedFor<T>(
  op: LogOp,
  repoPath: unknown,
  detail: unknown,
  fn: () => Promise<T>,
  options?: LoggedOptions,
): Promise<IpcResult<Settled<T>>> {
  // Not yet validated here: anything but a plain absolute path goes to the app log.
  const owner = isRepoPath(repoPath) ? repoPath : null;
  return wrap(() => logged(op, owner, detailOf(detail), fn, options));
}

export interface WindowOptions {
  getWindow?: () => BrowserWindow | null;
}

export function sendToRenderer(options: WindowOptions, channel: string, ...args: unknown[]): void {
  const win = options.getWindow?.();
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}
