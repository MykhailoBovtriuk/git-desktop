import { ipcMain } from 'electron';
import { GitContext } from '../git/context';
import * as remoteGit from '../git/remote';
import { assertBranchName } from '../ipc-validators';
import { wrapLogged } from './wrap';
import { noteConflicts } from './merge';
import type { PullMode } from '../../src/types';

function assertPullMode(value: unknown): asserts value is PullMode | null {
  if (value !== null && value !== 'merge' && value !== 'rebase') {
    throw new Error('Invalid pull mode');
  }
}

export function registerRemoteHandlers(ctx: GitContext) {
  ipcMain.handle('git:fetch', () =>
    wrapLogged('fetch', ctx, undefined, () => remoteGit.fetch(ctx)),
  );

  ipcMain.handle('git:pull', (_e, mode: PullMode | null) =>
    wrapLogged('pull', ctx, mode ?? undefined, () => {
      assertPullMode(mode);
      return noteConflicts(ctx, () => remoteGit.pull(ctx, mode));
    }),
  );

  ipcMain.handle('git:set-pull-rebase', (_e, rebase: boolean) =>
    wrapLogged('pull', ctx, `set pull.rebase=${rebase}`, () => {
      if (typeof rebase !== 'boolean')
        throw new Error('Invalid argument: rebase must be a boolean');
      return remoteGit.setPullRebase(ctx, rebase);
    }),
  );

  ipcMain.handle('git:push', () => wrapLogged('push', ctx, undefined, () => remoteGit.push(ctx)));

  ipcMain.handle('git:switch-remote-protocol', (_e, to: unknown) =>
    wrapLogged('remote-protocol', ctx, to, () => {
      if (to !== 'ssh' && to !== 'https') throw new Error('Invalid protocol');
      return remoteGit.switchRemoteProtocol(ctx, to);
    }),
  );

  ipcMain.handle('git:push-set-upstream', (_e, remote: string, branch: string) =>
    wrapLogged('publish', ctx, branch, () => {
      assertBranchName(remote, 'remote');
      assertBranchName(branch, 'branch');
      return remoteGit.pushSetUpstream(ctx, remote, branch);
    }),
  );
}
