import { GitContext } from '../git/context';
import * as remoteGit from '../git/remote';
import { assertBranchName } from '../ipc-validators';
import { handle, wrapLogged, wrapWrite } from './wrap';
import { noteConflicts } from '../git/conflicts';
import type { PullMode } from '../../src/types';

function assertPullMode(value: unknown): asserts value is PullMode | null {
  if (value !== null && value !== 'merge' && value !== 'rebase') {
    throw new Error('Invalid pull mode');
  }
}

export function registerRemoteHandlers(ctx: GitContext) {
  handle('git:fetch', () => wrapLogged('fetch', ctx, undefined, () => remoteGit.fetch(ctx)));

  handle('git:pull', (_e, mode: unknown) =>
    wrapWrite(
      'pull',
      ctx,
      mode ?? undefined,
      async repo => {
        assertPullMode(mode);
        return noteConflicts(repo, () => remoteGit.pull(repo, mode));
      },
      { multiStep: true },
    ),
  );

  handle('git:set-pull-rebase', (_e, rebase: unknown) =>
    wrapLogged('pull', ctx, `set pull.rebase=${rebase}`, () => {
      if (typeof rebase !== 'boolean')
        throw new Error('Invalid argument: rebase must be a boolean');
      return remoteGit.setPullRebase(ctx, rebase);
    }),
  );

  handle('git:push', () => wrapLogged('push', ctx, undefined, () => remoteGit.push(ctx)));

  handle('git:switch-remote-protocol', (_e, to: unknown) =>
    wrapLogged('remote-protocol', ctx, to, () => {
      if (to !== 'ssh' && to !== 'https') throw new Error('Invalid protocol');
      return remoteGit.switchRemoteProtocol(ctx, to);
    }),
  );

  handle('git:push-set-upstream', (_e, remote: unknown, branch: unknown) =>
    wrapLogged('publish', ctx, branch, () => {
      assertBranchName(remote, 'remote');
      assertBranchName(branch, 'branch');
      return remoteGit.pushSetUpstream(ctx, remote, branch);
    }),
  );
}
