import { GitContext } from './context';

export async function rebase(ctx: GitContext, branch: string): Promise<void> {
  await ctx.ensureRepo().rebase([branch]);
}

export async function continueRebase(ctx: GitContext): Promise<void> {
  if (!ctx.repoPath) throw new Error('No repository opened');
  // Dedicated instance: core.editor=true accepts the message unchanged, and
  // strict error detection catches git's stdout-only conflict failure.
  const git = ctx.createGit(ctx.repoPath, {
    errors(error, result) {
      if (error) return error;
      if (result.exitCode === 0) return undefined;
      return Buffer.concat([...result.stdOut, ...result.stdErr]);
    },
  });
  await git.raw(['-c', 'core.editor=true', 'rebase', '--continue']);
}
