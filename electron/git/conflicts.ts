import fs from 'fs/promises';
import type { ConflictKind, ConflictState } from '../../src/types';
import { GitContext } from './context';
import { continueRebase } from './rebase';

export const CONFLICT_KINDS: readonly ConflictKind[] = [
  'merge',
  'rebase',
  'cherry-pick',
  'revert',
  'stash',
];

async function readGitFile(ctx: GitContext, name: string): Promise<string | null> {
  try {
    return (await fs.readFile(await ctx.gitPath(name), 'utf-8')).trim() || null;
  } catch {
    return null;
  }
}

async function rebaseDir(ctx: GitContext): Promise<string | null> {
  for (const dir of ['rebase-merge', 'rebase-apply']) {
    try {
      await fs.access(await ctx.gitPath(dir));
      return dir;
    } catch {}
  }
  return null;
}

async function refName(ctx: GitContext, rev: string): Promise<string> {
  try {
    const name = (
      await ctx
        .ensureRepo()
        .raw(['name-rev', '--name-only', '--no-undefined', '--exclude=refs/tags/*', rev])
    ).trim();
    if (name) return name.replace(/^remotes\//, '');
  } catch {}
  return (await ctx.resolveRef(rev, '--short')) ?? rev;
}

async function currentName(ctx: GitContext): Promise<string> {
  try {
    const branch = (await ctx.ensureRepo().raw(['symbolic-ref', '--short', '-q', 'HEAD'])).trim();
    if (branch) return branch;
  } catch {}
  return (await ctx.resolveRef('HEAD', '--short')) ?? 'HEAD';
}

// Rebase is checked first: a rebase that replays a merge also leaves MERGE_HEAD.
async function detectKind(ctx: GitContext): Promise<ConflictKind> {
  if (await rebaseDir(ctx)) return 'rebase';
  if (await ctx.resolveRef('MERGE_HEAD')) return 'merge';
  if (await ctx.resolveRef('CHERRY_PICK_HEAD')) return 'cherry-pick';
  if (await ctx.resolveRef('REVERT_HEAD')) return 'revert';
  return 'stash';
}

async function sides(
  ctx: GitContext,
  kind: ConflictKind,
): Promise<{ ours: string; theirs: string }> {
  switch (kind) {
    case 'rebase': {
      const dir = (await rebaseDir(ctx)) ?? 'rebase-merge';
      const onto = await readGitFile(ctx, `${dir}/onto`);
      const head = await readGitFile(ctx, `${dir}/head-name`);
      return {
        ours: onto ? await refName(ctx, onto) : 'HEAD',
        theirs: head?.replace(/^refs\/heads\//, '') ?? 'HEAD',
      };
    }
    case 'merge':
      return { ours: await currentName(ctx), theirs: await refName(ctx, 'MERGE_HEAD') };
    case 'cherry-pick':
      return { ours: await currentName(ctx), theirs: await refName(ctx, 'CHERRY_PICK_HEAD') };
    case 'revert':
      return { ours: await currentName(ctx), theirs: await refName(ctx, 'REVERT_HEAD') };
    case 'stash':
      return { ours: await currentName(ctx), theirs: 'stash' };
  }
}

export async function getConflictState(ctx: GitContext): Promise<ConflictState | null> {
  const files = (await ctx.ensureRepo().status()).conflicted;
  if (!files.length) return null;
  const kind = await detectKind(ctx);
  return { kind, files, ...(await sides(ctx, kind)) };
}

export async function abortConflict(ctx: GitContext, kind: ConflictKind): Promise<void> {
  const git = ctx.ensureRepo();
  if (kind === 'stash') {
    // The stash entry is still there after a conflicted apply or pop, so
    // undoing the half-applied changes loses nothing; unrelated local edits
    // survive --merge.
    await git.raw(['reset', '--merge']);
    return;
  }
  await git.raw([kind, '--abort']);
}

export async function concludeConflict(
  ctx: GitContext,
  kind: ConflictKind,
  files: string[],
): Promise<void> {
  if (kind === 'rebase') return continueRebase(ctx);
  const git = ctx.ensureRepo();
  if (kind === 'merge') {
    await git.raw(['commit', '--no-edit']);
  } else if (kind === 'stash') {
    // A clean apply leaves changes unstaged; resolving must not stage them either.
    if (files.length) await git.raw(['reset', '-q', '--', ...files]);
  } else {
    await git.raw(['-c', 'core.editor=true', kind, '--continue']);
  }
}
