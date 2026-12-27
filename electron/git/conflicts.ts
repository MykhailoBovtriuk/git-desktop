import fs from 'fs/promises';
import type {
  ConcludeResult,
  ConflictFile,
  ConflictKind,
  ConflictSide,
  ConflictState,
} from '../../src/types';
import { GitContext } from './context';
import { continueRebase } from './rebase';
import { stashDropByHash } from './stash';
import { markCurrent } from '../log/git-logger';

// Past this size a file is offered as a whole-file choice, not loaded into the editor.
const MAX_EDITABLE_BYTES = 5 * 1024 * 1024;

export const CONFLICT_KINDS: readonly ConflictKind[] = [
  'merge',
  'rebase',
  'cherry-pick',
  'revert',
  'am',
  'stash',
];

async function readGitFile(ctx: GitContext, name: string): Promise<string | null> {
  try {
    return (await fs.readFile(await ctx.gitPath(name), 'utf-8')).trim() || null;
  } catch {
    return null;
  }
}

async function gitPathExists(ctx: GitContext, name: string): Promise<boolean> {
  try {
    await fs.access(await ctx.gitPath(name));
    return true;
  } catch {
    return false;
  }
}

async function rebaseDir(ctx: GitContext): Promise<string | null> {
  for (const dir of ['rebase-merge', 'rebase-apply']) {
    if (await gitPathExists(ctx, dir)) return dir;
  }
  return null;
}

async function refName(ctx: GitContext, rev: string): Promise<string> {
  try {
    const name = (
      await ctx
        .ensureRepo()
        // Newer git keeps origin/HEAD up to date on fetch; name-rev would pick it over origin/main.
        .raw([
          'name-rev',
          '--name-only',
          '--no-undefined',
          '--exclude=refs/tags/*',
          '--exclude=refs/remotes/*/HEAD',
          rev,
        ])
    ).trim();
    if (name) return name.replace(/^remotes\//, '');
  } catch {}
  return (await ctx.resolveRef(rev, '--short')) ?? rev;
}

const MAX_SUBJECT = 40;

async function commitName(ctx: GitContext, rev: string): Promise<string> {
  try {
    const out = await ctx
      .ensureRepo()
      .raw(['log', '-1', '--no-show-signature', '--format=%h%x00%s', rev]);
    const [hash, subject = ''] = out.trim().split('\0');
    const chars = [...subject];
    const short =
      chars.length > MAX_SUBJECT ? `${chars.slice(0, MAX_SUBJECT).join('').trimEnd()}…` : subject;
    if (hash) return short ? `${short} · ${hash}` : hash;
  } catch {}
  return rev;
}

async function currentName(ctx: GitContext): Promise<string> {
  try {
    const branch = (await ctx.ensureRepo().raw(['symbolic-ref', '--short', '-q', 'HEAD'])).trim();
    if (branch) return branch;
  } catch {}
  return (await ctx.resolveRef('HEAD', '--short')) ?? 'HEAD';
}

// Rebase is checked first: a rebase that replays a merge also leaves MERGE_HEAD.
// git am keeps its state in rebase-apply too; `applying` tells it apart.
async function detectKind(ctx: GitContext): Promise<ConflictKind | null> {
  if (await gitPathExists(ctx, 'rebase-apply/applying')) return 'am';
  if (await rebaseDir(ctx)) return 'rebase';
  if (await ctx.resolveRef('MERGE_HEAD')) return 'merge';
  if (await ctx.resolveRef('CHERRY_PICK_HEAD')) return 'cherry-pick';
  if (await ctx.resolveRef('REVERT_HEAD')) return 'revert';
  return null;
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
      return { ours: await currentName(ctx), theirs: await commitName(ctx, 'CHERRY_PICK_HEAD') };
    case 'revert':
      return { ours: await currentName(ctx), theirs: await commitName(ctx, 'REVERT_HEAD') };
    case 'am':
      return { ours: await currentName(ctx), theirs: 'patch' };
    case 'stash':
      return { ours: await currentName(ctx), theirs: 'stash' };
  }
}

async function currentStep(ctx: GitContext, kind: ConflictKind): Promise<string | null> {
  switch (kind) {
    case 'rebase':
      return ctx.resolveRef('REBASE_HEAD');
    case 'cherry-pick':
      return ctx.resolveRef('CHERRY_PICK_HEAD');
    case 'revert':
      return ctx.resolveRef('REVERT_HEAD');
    case 'am':
      return readGitFile(ctx, 'rebase-apply/next');
    default:
      return null;
  }
}

async function describe(ctx: GitContext, kind: ConflictKind) {
  const step = await currentStep(ctx, kind);
  return { ...(await sides(ctx, kind)), ...(step && { step }) };
}

/** Stage 2 is our side, 3 theirs; a side missing from the index deleted the file. */
async function unmergedStages(ctx: GitContext): Promise<Map<string, Set<string>>> {
  const out = await ctx.ensureRepo().raw(['ls-files', '-u', '-z']);
  const stages = new Map<string, Set<string>>();
  for (const entry of out.split('\0')) {
    const tab = entry.indexOf('\t');
    if (tab === -1) continue;
    const stage = entry.slice(0, tab).split(' ')[2];
    const file = entry.slice(tab + 1);
    stages.set(file, (stages.get(file) ?? new Set()).add(stage));
  }
  return stages;
}

// Written back as UTF-8 by the editor, so anything that does not survive
// that round trip unchanged must not be edited as text.
async function isEditableText(ctx: GitContext, file: string): Promise<boolean> {
  try {
    const abs = await ctx.resolveRepoPath(file);
    if ((await fs.stat(abs)).size > MAX_EDITABLE_BYTES) return false;
    const bytes = await fs.readFile(abs);
    if (bytes.subarray(0, 8000).includes(0)) return false;
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

async function indexMatchesHead(ctx: GitContext): Promise<boolean> {
  return !(await ctx.ensureRepo().raw(['diff', '--cached', '--name-only', 'HEAD'])).trim();
}

export async function getConflictState(ctx: GitContext): Promise<ConflictState | null> {
  const stages = await unmergedStages(ctx);
  if (!stages.size) {
    const pending = await detectKind(ctx);
    if (!pending) return null;
    const state: ConflictState = { kind: pending, files: [], ...(await describe(ctx, pending)) };
    // A rebase also waits with nothing staged at an edit or break stop, where
    // nothing is to be skipped.
    if (pending !== 'merge' && pending !== 'rebase' && (await indexMatchesHead(ctx))) {
      state.empty = true;
    }
    return state;
  }
  const files: ConflictFile[] = await Promise.all(
    [...stages].map(async ([file, has]) => ({
      path: file,
      hasOurs: has.has('2'),
      hasTheirs: has.has('3'),
      binary: !(await isEditableText(ctx, file)),
    })),
  );
  const kind = (await detectKind(ctx)) ?? 'stash';
  return { kind, files, ...(await describe(ctx, kind)) };
}

// git reports a stopped stash apply or pull on stdout with no stderr, which
// simple-git takes for success: the log entry would otherwise say so too.
export async function noteConflicts<T>(ctx: GitContext, run: () => Promise<T>): Promise<T> {
  const result = await run();
  const state = await getConflictState(ctx).catch(() => null);
  if (state?.files.length) {
    markCurrent({
      status: 'warning',
      error: `Stopped on conflicts in ${state.files.length} file(s): ${state.files.map(f => f.path).join(', ')}`,
    });
  }
  return result;
}

const START_MARKER = /^<{7}(?: |\r?$)/m;
const END_MARKER = /^>{7}(?: |\r?$)/m;

/** Unmerged files among `paths` whose text still holds conflict markers. */
export async function filesWithConflictMarkers(
  ctx: GitContext,
  paths: string[],
): Promise<string[]> {
  const unmerged = await unmergedStages(ctx);
  const marked: string[] = [];
  for (const file of paths) {
    if (!unmerged.has(file) || !(await isEditableText(ctx, file))) continue;
    const text = await fs.readFile(await ctx.resolveRepoPath(file), 'utf-8');
    if (START_MARKER.test(text) && END_MARKER.test(text)) marked.push(file);
  }
  return marked;
}

export async function resolveWith(
  ctx: GitContext,
  file: string,
  side: ConflictSide,
): Promise<void> {
  const git = ctx.ensureRepo();
  const kept = (await unmergedStages(ctx)).get(file)?.has(side === 'ours' ? '2' : '3');
  if (kept) {
    await git.raw(['checkout', `--${side}`, '--', file]);
    await git.raw(['add', '--', file]);
  } else {
    await git.raw(['rm', '-q', '--', file]);
  }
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
  dropStash: string | null = null,
): Promise<ConcludeResult> {
  const git = ctx.ensureRepo();
  if (kind === 'stash') {
    // A clean apply leaves changes unstaged; resolving must not stage them either.
    if (files.length) await git.raw(['reset', '-q', '--', ...files]);
    const stashDropped = dropStash ? await stashDropByHash(ctx, dropStash) : false;
    return { stashDropped, skipped: false };
  }
  if (kind === 'merge') {
    await git.raw(['commit', '--no-edit']);
    return { stashDropped: false, skipped: false };
  }
  // An edit or break stop also has nothing staged, yet git drops nothing there;
  // only a step stopped on a conflict (REBASE_HEAD, no amend) can be dropped.
  const skipped =
    (await indexMatchesHead(ctx)) &&
    (kind !== 'rebase' ||
      ((await ctx.resolveRef('REBASE_HEAD')) !== null &&
        !(await gitPathExists(ctx, 'rebase-merge/amend'))));
  if (kind === 'rebase') {
    // git drops a step that became empty on its own.
    await continueRebase(ctx);
  } else {
    // --continue refuses an empty cherry-pick and an empty revert leaves
    // REVERT_HEAD behind; --skip ends both cleanly.
    await git.raw(['-c', 'core.editor=true', kind, skipped ? '--skip' : '--continue']);
  }
  return { stashDropped: false, skipped };
}
