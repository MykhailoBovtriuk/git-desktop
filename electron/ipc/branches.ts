import { GitContext } from '../git/context';
import * as branches from '../git/branches';
import { assertBranchName, optionalBoolean } from '../ipc-validators';
import { handle, wrapLogged, wrapRead } from './wrap';

export function registerBranchHandlers(ctx: GitContext) {
  handle('git:get-branches', () => wrapRead(ctx, 'branches', () => branches.getBranches(ctx)));

  handle('git:create-branch', (_e, name: unknown) =>
    wrapLogged('branch-create', ctx, name, () => {
      assertBranchName(name, 'name');
      return branches.createBranch(ctx, name);
    }),
  );

  handle('git:checkout', (_e, branch: unknown) =>
    wrapLogged('checkout', ctx, branch, () => {
      assertBranchName(branch, 'branch');
      return branches.checkout(ctx, branch);
    }),
  );

  handle('git:checkout-force', (_e, branch: unknown) =>
    wrapLogged('checkout', ctx, branch, () => {
      assertBranchName(branch, 'branch');
      return branches.checkoutForce(ctx, branch);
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
