import fs from 'fs/promises';
import { GitContext } from './context';

/** A merge that stops on conflicts resolves: the repository, not git's exit code, says it stopped. */
export async function merge(ctx: GitContext, branch: string): Promise<void> {
  try {
    await ctx.ensureRepo().merge([branch]);
  } catch (err) {
    if (!(await ctx.ensureRepo().status()).conflicted.length) throw err;
  }
}

export async function getMergeMessage(ctx: GitContext): Promise<string> {
  if (!ctx.repoPath) return '';
  try {
    const msg = await fs.readFile(await ctx.gitPath('MERGE_MSG'), 'utf-8');
    return msg.split('\n').find(l => l.trim() && !l.startsWith('#')) ?? '';
  } catch {
    return '';
  }
}

export async function markResolved(ctx: GitContext, filePath: string): Promise<void> {
  await ctx.ensureRepo().raw(['add', '--', filePath]);
}
