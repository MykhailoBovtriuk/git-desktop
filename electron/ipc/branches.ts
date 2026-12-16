import { GitContext } from '../git/context';
import * as branches from '../git/branches';
import { assertBranchName, optionalBoolean } from '../ipc-validators';
import { handle, wrapLogged, wrapRead, wrapWrite } from './wrap';

export function registerBranchHandlers(ctx: GitContext) {
  handle('git:get-branches', () => wrapRead(ctx, 'branches', () => branches.getBranches(ctx)));

  handle('git:create-branch', (_e, name: unknown) =>
    wrapWrite('branch-create', ctx, name, async repo => {
      assertBranchName(name, 'name');
      return branches.createBranch(repo, name);
    }),
  );

  handle('git:checkout', (_e, branch: unknown) =>
    wrapWrite('checkout', ctx, branch, async repo => {
      assertBranchName(branch, 'branch');
      return branches.checkout(repo, branch);
    }),
  );

  handle('git:checkout-force', (_e, branch: unknown) =>
    wrapWrite('checkout', ctx, branch, async repo => {
      assertBranchName(branch, 'branch');
      return branches.checkoutForce(repo, branch);
    }),
  );

  handle('git:delete-branch', (_e, branch: unknown, force: unknown) =>
    wrapLogged('branch-delete', ctx, branch, () => {
      assertBranchName(branch, 'branch');
      return branches.deleteBranch(ctx, branch, optionalBoolean(force, 'force'));
    }),
  );

  handle('git:delete-remote-branch', (_e, remote: unknown, branch: unknown) =>
    wrapLogged('remote-branch-delete', ctx, branch, () => {
      assertBranchName(remote, 'remote');
      assertBranchName(branch, 'branch');
      return branches.deleteRemoteBranch(ctx, remote, branch);
    }),
  );
}
