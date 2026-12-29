import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import type { GitStatus, FileStatus, AheadBehind } from '../../src/types';
import { GitContext } from './context';
import { readFile } from './files';
import { diffArgs } from './diff-args';

export async function getStatus(ctx: GitContext): Promise<GitStatus & AheadBehind> {
  const status = await ctx.ensureRepo().status();

  const staged: FileStatus[] = [];
  const unstaged: FileStatus[] = [];
  const conflicted = new Set(status.conflicted);

  for (const file of status.files) {
    if (conflicted.has(file.path)) {
      unstaged.push({ path: file.path, status: 'U', staged: false });
      continue;
    }

    const stagedCode = file.index;
    const unstagedCode = file.working_dir;

    if (stagedCode && stagedCode !== ' ' && stagedCode !== '?') {
      staged.push({ path: file.path, status: mapStatus(stagedCode), staged: true });
    }

    if (unstagedCode && unstagedCode !== ' ') {
      unstaged.push({
        path: file.path,
        status: unstagedCode === '?' ? 'N' : mapStatus(unstagedCode),
        staged: false,
      });
    }
  }

  return {
    staged,
    unstaged,
    ahead: status.ahead,
    behind: status.behind,
    upstream: status.tracking ?? null,
  };
}

function mapStatus(code: string): FileStatus['status'] {
  const map: Record<string, FileStatus['status']> = {
    A: 'A',
    M: 'M',
    D: 'D',
    R: 'R',
    C: 'C',
    U: 'U',
    '?': 'N',
  };
  return map[code] ?? 'M';
}

export async function stageFiles(ctx: GitContext, paths: string[]): Promise<void> {
  await ctx.ensureRepo().raw(['add', '--', ...paths]);
}

export async function unstageFiles(ctx: GitContext, paths: string[]): Promise<void> {
  const git = ctx.ensureRepo();
  try {
    await git.raw(['restore', '--staged', '--', ...paths]);
  } catch (err) {
    // An unborn HEAD has nothing to restore from, so the entries are dropped
    // from the index; working-tree files are kept.
    if (await ctx.hasHead()) throw err;
    await git.raw(['rm', '--cached', '--quiet', '--', ...paths]);
  }
}

export async function discardChanges(ctx: GitContext, paths: string[]): Promise<void> {
  const git = ctx.ensureRepo();
  const status = await git.status();
  const untracked = new Set(status.not_added);
  const trackedPaths = paths.filter(p => !untracked.has(p));
  const untrackedPaths = paths.filter(p => untracked.has(p));
  if (trackedPaths.length) {
    await git.checkout(['--', ...trackedPaths]);
  }
  if (untrackedPaths.length) {
    await git.raw(['clean', '-f', '-d', '--', ...untrackedPaths]);
  }
}

/** Undoes staged and unstaged changes alike; a file the last commit lacks is deleted. */
export async function restoreToCommit(ctx: GitContext, filePath: string): Promise<void> {
  const repo = ctx.ensureRepo();
  // Without this, "[id].ts" is a pattern that also matches "i.ts".
  const git = (...args: string[]) => repo.raw(['--literal-pathspecs', ...args]);
  const status = await repo.status();
  if (status.conflicted.includes(filePath)) throw new Error(`${filePath} has a merge conflict`);

  if ((await ctx.hasHead()) && (await git('ls-tree', 'HEAD', '--', filePath))) {
    await git('checkout', 'HEAD', '--', filePath);
    return;
  }

  const oldPath = status.renamed.find(r => r.to === filePath)?.from;
  if (oldPath) {
    const taken = await ctx
      .resolveRepoPath(oldPath)
      .then(p => fs.lstat(p))
      .catch(() => null);
    await git(
      'restore',
      '--source=HEAD',
      '--staged',
      ...(taken ? [] : ['--worktree']),
      '--',
      oldPath,
    );
  }
  if (status.not_added.includes(filePath)) await git('clean', '-f', '--', filePath);
  else await git('rm', '-f', '--quiet', '--', filePath);
}

export async function commit(ctx: GitContext, message: string): Promise<string> {
  const result = await ctx.ensureRepo().commit(message);
  return result.commit;
}

export async function applyPatch(
  ctx: GitContext,
  patch: string,
  opts: { cached?: boolean; reverse?: boolean } = {},
): Promise<void> {
  const git = ctx.ensureRepo();
  // A private directory: a predictable name in a shared tmp invites symlink races.
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'git-desktop-'));
  const tmpFile = path.join(dir, 'hunk.patch');
  await fs.writeFile(tmpFile, patch, { encoding: 'utf8', flag: 'wx' });
  try {
    const args = ['apply'];
    if (opts.cached !== false) args.push('--cached');
    if (opts.reverse) args.push('--reverse');
    args.push('--whitespace=nowarn', tmpFile);
    await git.raw(args);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function getWorkingDiff(
  ctx: GitContext,
  filePath: string,
  ignoreWhitespace = false,
  wholeFile = false,
): Promise<string> {
  const git = ctx.ensureRepo();
  const status = await git.status();
  if (status.not_added.includes(filePath)) {
    return synthesizeUntrackedDiff(ctx, filePath);
  }
  // An unmerged path is otherwise diffed against both sides at once, in a
  // combined format ("@@@") that the diff view cannot parse.
  const base = status.conflicted.includes(filePath) ? ['HEAD'] : [];
  return git.diff([...diffArgs(ignoreWhitespace, wholeFile), ...base, '--', filePath]);
}

async function synthesizeUntrackedDiff(ctx: GitContext, filePath: string): Promise<string> {
  try {
    const content = await readFile(ctx, filePath);
    if (content.includes('\0')) {
      return [
        `diff --git a/${filePath} b/${filePath}`,
        `new file mode 100644`,
        `Binary files /dev/null and b/${filePath} differ`,
      ].join('\n');
    }
    const hasTrailingNewline = content.endsWith('\n');
    const all = content.split('\n');
    const lines = hasTrailingNewline ? all.slice(0, -1) : all;
    const lineCount = lines.length;
    if (lineCount === 0) {
      return [
        `diff --git a/${filePath} b/${filePath}`,
        `new file mode 100644`,
        `--- /dev/null`,
        `+++ b/${filePath}`,
      ].join('\n');
    }
    const header = [
      `diff --git a/${filePath} b/${filePath}`,
      `new file mode 100644`,
      `index 0000000..0000000`,
      `--- /dev/null`,
      `+++ b/${filePath}`,
      `@@ -0,0 +1,${lineCount} @@`,
    ].join('\n');
    const body = lines.map(l => `+${l}`).join('\n');
    return `${header}\n${body}`;
  } catch (err) {
    // Gone between status and read: nothing to show. Anything else (no
    // permission, a folder) is an error, not an empty diff.
    if ((err as { code?: string }).code === 'ENOENT') return '';
    throw err;
  }
}

export async function getStagedDiff(
  ctx: GitContext,
  filePath: string,
  ignoreWhitespace = false,
  wholeFile = false,
): Promise<string> {
  return ctx
    .ensureRepo()
    .diff(['--cached', ...diffArgs(ignoreWhitespace, wholeFile), '--', filePath]);
}
