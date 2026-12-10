import { GitContext } from '../git/context';
import * as rebase from '../git/rebase';
import { assertBranchName } from '../ipc-validators';
import { handle, wrapLogged } from './wrap';

export function registerRebaseHandlers(ctx: GitContext) {
  handle('git:rebase', (_e, branch: unknown) =>
    wrapLogged('rebase', ctx, branch, () => {
      assertBranchName(branch, 'branch');
      return rebase.rebase(ctx, branch);
    }),
  );
}
