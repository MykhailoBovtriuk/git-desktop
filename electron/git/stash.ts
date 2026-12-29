import type { StashEntry } from '../../src/types';
import { GitContext } from './context';
import { diffArgs } from './diff-args';

export async function getStashList(ctx: GitContext): Promise<StashEntry[]> {
  const result = await ctx.ensureRepo().raw(['stash', 'list', '--format=%gd%x00%s%x00%ai']);
  if (!result.trim()) return [];
  return result
    .trim()
    .split('\n')
    .map(line => {
      const [ref, message, date] = line.split('\0');
      const index = parseInt(ref.match(/\{(\d+)\}/)?.[1] ?? '0', 10);
      const wipMatch = message.match(/^WIP on ([^:]+):/);
      const branch = wipMatch ? wipMatch[1] : null;
      return { index, message, branch, date: (date ?? '').trim() };
    });
}

// Exclusive with `staged`: git rejects `--staged -u`.
export async function stashSave(
  ctx: GitContext,
  message?: string,
  staged = false,
  includeUntracked = false,
): Promise<void> {
  if (staged && includeUntracked) {
    throw new Error('stashSave: staged and includeUntracked are mutually exclusive');
  }
  const args = ['stash', 'push'];
  if (staged) args.push('--staged');
  if (includeUntracked) args.push('-u');
  if (message?.trim()) args.push('-m', message.trim());
  await ctx.ensureRepo().raw(args);
}

export function getStashTop(ctx: GitContext): Promise<string | null> {
  return ctx.resolveRef('refs/stash');
}

export async function stashApply(ctx: GitContext, index: number): Promise<void> {
  await ctx.ensureRepo().raw(['stash', 'apply', `stash@{${index}}`]);
}

async function stashIndexOf(ctx: GitContext, sha: string): Promise<number | null> {
  const out = await ctx.ensureRepo().raw(['stash', 'list', '--format=%H']);
  const index = out.split('\n').indexOf(sha);
  return index === -1 ? null : index;
}

/** The popped entry's hash when git kept it, which it does when the pop stops on conflicts. */
export async function stashPop(ctx: GitContext, index: number): Promise<string | null> {
  const sha = await ctx.resolveRef(`stash@{${index}}`);
  await ctx.ensureRepo().raw(['stash', 'pop', `stash@{${index}}`]);
  return sha && (await stashIndexOf(ctx, sha)) !== null ? sha : null;
}

// By hash, not index: entries shift as others are pushed or dropped.
export async function stashPopByHash(ctx: GitContext, sha: string): Promise<string | null> {
  const index = await stashIndexOf(ctx, sha);
  return index === null ? null : stashPop(ctx, index);
}

export async function stashDropByHash(ctx: GitContext, sha: string): Promise<boolean> {
  const index = await stashIndexOf(ctx, sha);
  if (index === null) return false;
  await stashDrop(ctx, index);
  return true;
}

export async function stashDrop(ctx: GitContext, index: number): Promise<void> {
  await ctx.ensureRepo().raw(['stash', 'drop', `stash@{${index}}`]);
}

export async function getStashDiff(
  ctx: GitContext,
  index: number,
  wholeFile = false,
): Promise<string> {
  const context = wholeFile ? diffArgs(false, true) : ['--unified=3'];
  return ctx.ensureRepo().raw(['stash', 'show', '-p', ...context, `stash@{${index}}`]);
}
