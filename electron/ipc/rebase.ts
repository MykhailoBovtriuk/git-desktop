import { GitContext } from '../git/context';
import * as rebase from '../git/rebase';
import { assertBranchName } from '../ipc-validators';
import { handle, wrapWrite } from './wrap';

export function registerRebaseHandlers(ctx: GitContext) {
  handle('git:rebase', (_e, branch: unknown) =>
    wrapWrite(
      'rebase',
      ctx,
      branch,
      async repo => {
        assertBranchName(branch, 'branch');
        return rebase.rebase(repo, branch);
      },
      { multiStep: true },
    ),
  );
}
