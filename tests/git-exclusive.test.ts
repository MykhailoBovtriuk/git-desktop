import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { execSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => Promise<unknown>>());

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => Promise<unknown>) =>
      handlers.set(channel, fn),
  },
}));

const { GitContext } = await import('../electron/git/context');
const statusGit = await import('../electron/git/status');
const stashGit = await import('../electron/git/stash');
const { registerStagingHandlers } = await import('../electron/ipc/staging');
const { registerMergeHandlers } = await import('../electron/ipc/merge');
const { registerRebaseHandlers } = await import('../electron/ipc/rebase');
const { registerRemoteHandlers } = await import('../electron/ipc/remote');
const { registerBranchHandlers } = await import('../electron/ipc/branches');
const { registerStashHandlers } = await import('../electron/ipc/stash');

const LOCK_ERROR = "fatal: Unable to create '/repo/.git/index.lock': File exists.";
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

let dirs: string[];
let repo: string;
let lock: string;
let ctx: InstanceType<typeof GitContext>;

const sh = (cmd: string, cwd = repo) => execSync(cmd, { cwd, stdio: 'pipe' }).toString().trim();
const write = (name: string, text: string, dir = repo) =>
  fs.writeFileSync(path.join(dir, name), text);

function createRepo(): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-desktop-exclusive-')));
  dirs.push(dir);
  sh('git init -b main', dir);
  sh('git config core.autocrlf false', dir);
  sh('git config user.email t@t', dir);
  sh('git config user.name T', dir);
  write('file.txt', 'base\n', dir);
  sh('git add .', dir);
  sh('git commit -m initial', dir);
  return dir;
}

beforeEach(async () => {
  handlers.clear();
  dirs = [];
  repo = createRepo();
  lock = path.join(repo, '.git', 'index.lock');
  ctx = new GitContext();
  await ctx.openRepo(repo);
});

afterEach(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe('exclusive', () => {
  it('runs one operation at a time, in the order they were asked for', async () => {
    const events: string[] = [];
    const op = (name: string, ms: number) =>
      ctx.exclusive(async () => {
        events.push(`${name} start`);
        await pause(ms);
        events.push(`${name} end`);
      });
    await Promise.all([op('a', 40), op('b', 0)]);
    expect(events).toEqual(['a start', 'a end', 'b start', 'b end']);
  });

  it('lets a commit asked for during a stage include the staged files', async () => {
    write('one.txt', '1');
    write('two.txt', '2');
    await Promise.all([
      ctx.exclusive(r => statusGit.stageFiles(r, ['one.txt'])),
      ctx.exclusive(r => statusGit.stageFiles(r, ['two.txt'])),
      ctx.exclusive(r => statusGit.commit(r, 'both')),
    ]);
    expect(sh('git show --name-only --format=%s')).toBe('both\n\none.txt\ntwo.txt');
  });

  it('goes on after an operation that failed', async () => {
    const failed = ctx.exclusive(() => Promise.reject(new Error('boom')));
    const next = ctx.exclusive(async () => 'done');
    await expect(failed).rejects.toThrow('boom');
    await expect(next).resolves.toBe('done');
  });

  it('keeps a waiting operation on the repository it was asked for', async () => {
    const other = createRepo();
    write('file.txt', 'changed here\n');
    write('file.txt', 'changed there\n', other);

    const first = ctx.exclusive(() => pause(100));
    const discard = ctx.exclusive(r => statusGit.discardChanges(r, ['file.txt']));
    await ctx.openRepo(other);
    await Promise.all([first, discard]);

    expect(fs.readFileSync(path.join(repo, 'file.txt'), 'utf-8')).toBe('base\n');
    expect(fs.readFileSync(path.join(other, 'file.txt'), 'utf-8')).toBe('changed there\n');
  });
});

describe('index.lock held by another process', () => {
  it('commits once the lock is released', async () => {
    write('file.txt', 'next\n');
    sh('git add .');
    fs.writeFileSync(lock, '');
    setTimeout(() => fs.rmSync(lock), 300);
    await ctx.exclusive(r => statusGit.commit(r, 'after the lock'));
    expect(sh('git log -1 --format=%s')).toBe('after the lock');
  });

  it('finds the lock of a linked worktree', async () => {
    const tree = `${repo}-tree`;
    dirs.push(tree);
    sh(`git worktree add -b side "${tree}"`);
    await ctx.openRepo(tree);
    const treeLock = path.resolve(tree, sh('git rev-parse --git-path index.lock', tree));
    fs.writeFileSync(treeLock, '');
    setTimeout(() => fs.rmSync(treeLock), 300);
    const run = vi.fn(async () => fs.existsSync(treeLock));
    await expect(ctx.exclusive(run, { multiStep: true })).resolves.toBe(false);
  });

  it("gives up with git's error when the lock stays", async () => {
    write('file.txt', 'next\n');
    sh('git add .');
    fs.writeFileSync(lock, '');
    await expect(ctx.exclusive(r => statusGit.commit(r, 'never'))).rejects.toThrow(
      /Unable to create '.*index\.lock': File exists/,
    );
    expect(sh('git log -1 --format=%s')).toBe('initial');
  });

  it('retries a command that lost the race for the lock', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error(LOCK_ERROR)).mockResolvedValueOnce('ok');
    await expect(ctx.exclusive(run)).resolves.toBe('ok');
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('does not retry other errors', async () => {
    const run = vi.fn().mockRejectedValue(new Error('nothing to commit'));
    await expect(ctx.exclusive(run)).rejects.toThrow('nothing to commit');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('does not repeat a multi-step operation that may be half done', async () => {
    const run = vi.fn().mockRejectedValue(new Error(LOCK_ERROR));
    await expect(ctx.exclusive(run, { multiStep: true })).rejects.toThrow(LOCK_ERROR);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('reports the lock for a stash, which git itself skips silently', async () => {
    write('file.txt', 'next\n');
    fs.writeFileSync(lock, '');
    await expect(
      ctx.exclusive(r => stashGit.stashSave(r, 'wip'), { multiStep: true }),
    ).rejects.toThrow(/Unable to create '.*index\.lock': File exists/);
  });
});

it('every handler that writes the index waits for its turn', async () => {
  registerStagingHandlers(ctx);
  registerMergeHandlers(ctx);
  registerRebaseHandlers(ctx);
  registerRemoteHandlers(ctx);
  registerBranchHandlers(ctx);
  registerStashHandlers(ctx);
  const sha = sh('git rev-parse HEAD');
  const writes: [string, ...unknown[]][] = [
    ['git:stage-files', ['file.txt']],
    ['git:unstage-files', ['file.txt']],
    ['git:discard-changes', ['file.txt']],
    ['git:restore-to-commit', 'file.txt'],
    ['git:commit', 'message'],
    ['git:apply-patch', 'patch', { cached: true }],
    ['git:merge', 'main'],
    ['git:abort-conflict', 'merge'],
    ['git:conclude-conflict', 'merge', [], null],
    ['git:resolve-with', 'file.txt', 'ours'],
    ['git:mark-resolved', 'file.txt'],
    ['git:rebase', 'main'],
    ['git:pull', null],
    ['git:create-branch', 'topic'],
    ['git:checkout', 'main'],
    ['git:checkout-force', 'main'],
    ['git:stash-save', 'wip', false, false],
    ['git:stash-apply', 0],
    ['git:stash-pop', 0],
    ['git:stash-pop-hash', sha],
    ['git:stash-drop', 0],
  ];

  let release = () => {};
  const held = ctx.exclusive(() => new Promise<void>(resolve => (release = resolve)));
  const settled: string[] = [];
  const calls = writes.map(([channel, ...args]) =>
    handlers.get(channel)!({}, ...args).then(() => settled.push(channel)),
  );
  await pause(1000);
  expect(settled).toEqual([]);
  release();
  await Promise.all([held, ...calls]);
  expect(settled).toEqual(writes.map(([channel]) => channel));
}, 20_000);
